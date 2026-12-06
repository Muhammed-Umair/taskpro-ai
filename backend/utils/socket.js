const jwt = require('jsonwebtoken');
const { corsOptions } = require('./corsConfig');

let io = null;

const initSocket = (server) => {
  const { Server } = require('socket.io');
  io = new Server(server, {
    cors: {
      origin: corsOptions.origin,
      methods: ['GET', 'POST', 'PUT', 'DELETE'],
      credentials: true
    }
  });

  // Authenticate WebSocket connections cleanly using Bearer JWT
  io.use((socket, next) => {
    try {
      const authToken =
        socket.handshake.auth?.token ||
        (socket.handshake.headers?.authorization?.startsWith('Bearer ')
          ? socket.handshake.headers.authorization.split(' ')[1]
          : null);

      if (!authToken) {
        return next(new Error('Authentication required'));
      }
      const decoded = jwt.verify(authToken, process.env.JWT_SECRET);
      socket.user = { id: String(decoded.id), role: decoded.role };
      return next();
    } catch (err) {
      return next(new Error('Invalid authentication token'));
    }
  });

  io.on('connection', (socket) => {
    // Automatically assign authenticated personal and mentor rooms from verified JWT
    if (socket.user?.id) {
      socket.join(`user_${socket.user.id}`);
      if (['faculty_mentor', 'subject_teacher'].includes(socket.user.role)) {
        socket.join('mentors');
      }
    }

    // Legacy join:user listener safely validates against verified socket.user
    socket.on('join:user', () => {
      if (socket.user?.id) {
        socket.join(`user_${socket.user.id}`);
        if (['faculty_mentor', 'subject_teacher'].includes(socket.user.role)) {
          socket.join('mentors');
        }
      }
    });

    socket.on('join:team', (teamId) => {
      if (teamId && socket.user?.id) {
        socket.join(`team_${teamId}`);
      }
    });

    socket.on('leave:user', () => {
      if (socket.user?.id) socket.leave(`user_${socket.user.id}`);
    });

    socket.on('leave:team', (teamId) => {
      if (teamId) socket.leave(`team_${teamId}`);
    });
  });

  return io;
};

const getIO = () => io;

const emitToUser = (userId, event, payload) => {
  if (io && userId) {
    io.to(`user_${userId}`).emit(event, payload);
  }
};

const emitToMentors = (event, payload) => {
  if (io) {
    io.to('mentors').emit(event, payload);
  }
};

const emitToTeam = (teamId, event, payload) => {
  if (io && teamId) {
    io.to(`team_${teamId}`).emit(event, payload);
  }
};

const emitGlobal = (event, payload) => {
  if (io) {
    io.emit(event, payload);
  }
};

module.exports = {
  initSocket,
  getIO,
  emitToUser,
  emitToMentors,
  emitToTeam,
  emitGlobal
};
