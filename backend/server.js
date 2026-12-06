const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const mongoose = require('mongoose');
const cors = require('cors');
const cron = require('node-cron');
const rateLimit = require('express-rate-limit');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
const mongoSanitize = require('express-mongo-sanitize');
require('dotenv').config();

const { corsOptions } = require('./utils/corsConfig');
const { initSocket, emitToUser } = require('./utils/socket');
const { seedDemoIfEmpty, ensureOwnerAdmin } = require('./utils/seedDemo');

const app = express();
const server = http.createServer(app);
initSocket(server);

let localMongod = null;

// Ensure uploads & local persistent DB directories exist
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
const localDbDir = path.join(__dirname, 'data', 'mongodb');
if (!fs.existsSync(localDbDir)) {
  fs.mkdirSync(localDbDir, { recursive: true });
}

console.log('TaskPrio Server initializing...');

// Security middleware - permit cross-origin resources & built React runtime bundles
app.use(helmet({ crossOriginResourcePolicy: false, contentSecurityPolicy: false }));
app.use(mongoSanitize());
app.use(compression());
app.use(morgan('dev'));

// Deliverables are served exclusively via authenticated /api/tasks/:id/attachments/:attachmentId/download

// Dynamic CORS
app.use(cors(corsOptions));
app.set('trust proxy', 1);
app.use(express.json({ limit: '10mb' }));

// Rate Limiting (generous for classroom NAT sharing, auth limited strictly on login/register)
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 500,
  message: { message: 'Too many requests, please try again later' }
});
app.use('/api/', limiter);

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  message: { message: 'Too many authentication attempts, please wait a few minutes' }
});
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
app.use('/api/auth/send-register-otp', authLimiter);
app.use('/api/auth/forgot-password', authLimiter);
app.use('/api/auth/reset-password', authLimiter);

const adminLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
  message: { message: 'Too many admin operations, please pause briefly.' }
});
app.use('/api/admin', adminLimiter);

// Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/tasks', require('./routes/tasks'));
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/team', require('./routes/team'));
app.use('/api/admin', require('./routes/admin'));

const clientBuildDir = path.resolve(__dirname, '../task3/build');
const hasBuiltClient = fs.existsSync(path.join(clientBuildDir, 'index.html'));

if (hasBuiltClient) {
  app.use(express.static(clientBuildDir));
}

// Health check endpoints
app.get('/api/health', (req, res) => res.json({ status: 'ok', message: 'TaskPrio API running' }));
if (!hasBuiltClient) {
  app.get('/', (req, res) => res.json({ status: 'ok', message: 'TaskPrio API running' }));
}

// MongoDB connect with persistent disk-backed embedded fallback
const startServer = async () => {
  let mongoUri = process.env.MONGO_URI;

  if (mongoUri) {
    try {
      await mongoose.connect(mongoUri);
      console.log('MongoDB connected to remote URI');
    } catch (err) {
      console.warn('Could not connect to MONGO_URI, falling back to local persistent database:', err.message);
      mongoUri = null;
    }
  }

  if (!mongoUri) {
    try {
      const { MongoMemoryServer } = require('mongodb-memory-server');
      console.log('Starting persistent local MongoDB at:', localDbDir);
      const localMongodOpts = {
        instance: {
          dbPath: localDbDir,
          storageEngine: 'wiredTiger',
          dbName: 'taskprio',
          args: ['--syncdelay', '1']
        },
        dispose: {
          enabled: false,
          cleanup: { doCleanup: false, force: false }
        }
      };
      try {
        localMongod = await MongoMemoryServer.create(localMongodOpts);
      } catch (diskErr) {
        // Recover cleanly if a leftover lock file remained from a hard process kill
        const lockFile = path.join(localDbDir, 'mongod.lock');
        if (fs.existsSync(lockFile)) {
          console.warn('Clearing stale lock file and retrying local persistent MongoDB...');
          try { fs.unlinkSync(lockFile); } catch (_) {}
          localMongod = await MongoMemoryServer.create(localMongodOpts);
        } else {
          throw diskErr;
        }
      }
      mongoUri = localMongod.getUri();
      await mongoose.connect(mongoUri);
      console.log('Persistent local MongoDB started cleanly at:', mongoUri);
    } catch (memErr) {
      console.error('Failed to initialize embedded MongoDB:', memErr.message);
      process.exit(1);
    }
  }

  // Fail fast in production if JWT_SECRET is omitted; keep convenient local fallback in dev/demo
  if (!process.env.JWT_SECRET) {
    if (process.env.NODE_ENV === 'production') {
      console.error('FATAL: JWT_SECRET environment variable must be configured in production.');
      process.exit(1);
    }
    process.env.JWT_SECRET = 'taskprio_default_dev_secret_change_in_prod';
  }

  // Seed starter demo accounts if database is brand new & enforce exclusive Owner Admin
  await seedDemoIfEmpty();
  await ensureOwnerAdmin();

  const port = process.env.PORT || 5000;
  server.listen(port, '0.0.0.0', () => console.log(`Server running on port ${port} (HTTP & WebSockets ready)`));
};

startServer();

// Graceful shutdown so wiredTiger flushes cleanly to disk
const shutdown = async () => {
  console.log('\nShutting down gracefully and saving database state...');
  try {
    if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
      await mongoose.connection.db.admin().command({ fsync: 1 }).catch(() => {});
      await mongoose.connection.db.admin().command({ shutdown: 1 }).catch(() => {});
    }
    await mongoose.disconnect();
    if (localMongod) {
      await localMongod.stop({ doCleanup: false, force: false });
    }
  } catch (err) {
    console.error('Shutdown error:', err.message);
  }
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

if (process.env.ENABLE_CRON !== 'false') {
  // Cron: Check overdue tasks every hour
  cron.schedule('0 * * * *', async () => {
  try {
    const Task = require('./models/Task');
    const Alert = require('./models/Alert');
    const now = new Date();
    const overdue = await Task.find({
      deadline: { $lt: now },
      status: { $ne: 'done' }
    });
    for (const task of overdue) {
      const targetIds = new Set();
      if (task.assignedTo) targetIds.add(task.assignedTo.toString());
      for (const aid of (task.assignees || [])) {
        if (aid) targetIds.add(aid.toString());
      }
      for (const uid of targetIds) {
        const exists = await Alert.findOne({
          task: task._id,
          user: uid,
          type: 'overdue'
        });
        if (!exists) {
          const alert = await Alert.create({
            task: task._id,
            user: uid,
            type: 'overdue',
            message: `Task "${task.title}" is overdue!`
          });
          emitToUser(uid, 'alert:new', alert);
        }
      }
    }
  } catch (err) {
    console.error('Hourly cron error:', err.message);
  }
});

// Deadline reminder - daily at 9 AM
cron.schedule('0 9 * * *', async () => {
  try {
    const { sendDeadlineReminderEmail } = require('./utils/emailService');
    const Task = require('./models/Task');

    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const start = new Date(new Date(tomorrow).setHours(0, 0, 0, 0));
    const end = new Date(new Date(tomorrow).setHours(23, 59, 59, 999));

    const tasks = await Task.find({
      deadline: { $gte: start, $lte: end },
      status: { $ne: 'done' }
    })
      .populate('assignedTo', 'name email')
      .populate('assignees', 'name email');

    for (const task of tasks) {
      const notified = new Set();
      for (const member of [task.assignedTo, ...(task.assignees || [])]) {
        if (member?.email && !notified.has(String(member._id))) {
          notified.add(String(member._id));
          await sendDeadlineReminderEmail(
            member.email,
            member.name,
            task.title,
            task.deadline
          );
        }
      }
    }
    console.log(`Deadline reminders processed for ${tasks.length} tasks`);
  } catch (err) {
    console.error('Daily reminder cron error:', err.message);
  }
});
}

// Global error handler
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({
    message: 'Something went wrong!',
    error: process.env.NODE_ENV === 'development' ? err.message : undefined
  });
});

// Serve React SPA routes in single-service production builds (e.g. Railway)
if (hasBuiltClient) {
  app.get(/^\/(?!api\/|socket\.io\/).*/, (req, res) => {
    res.sendFile(path.join(clientBuildDir, 'index.html'));
  });
}

// 404 handler
app.use((req, res) => {
  res.status(404).json({ message: 'Route not found' });
});
