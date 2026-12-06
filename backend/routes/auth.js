const router = require('express').Router();
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Task = require('../models/Task');
const EmailOtp = require('../models/EmailOtp');
const auth = require('../middleware/auth');
const { sendPasswordResetEmail, sendRegisterOtpEmail } = require('../utils/emailService');

// Public registration configuration (exposes only boolean flags, never actual secrets)
router.get('/register-config', (req, res) => {
  res.json({
    requiresFacultyCode: Boolean(process.env.FACULTY_ACCESS_CODE),
    requiresEmailOtp: process.env.REQUIRE_EMAIL_OTP === 'true',
  });
});

// Send 6-digit verification OTP before registration
router.post('/send-register-otp', async (req, res) => {
  try {
    const email = req.body.email?.toLowerCase().trim();
    const name = (req.body.name || '').trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ message: 'Valid email address is required' });
    }

    const exists = await User.findOne({ email }).select('_id');
    if (exists) {
      return res.status(400).json({ message: 'Email already registered' });
    }

    const otpCode = String(crypto.randomInt(100000, 999999));
    const codeHash = crypto.createHash('sha256').update(otpCode).digest('hex');

    await EmailOtp.deleteMany({ email });
    await EmailOtp.create({
      email,
      codeHash,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });

    const mailRes = await sendRegisterOtpEmail(email, name || 'Workspace User', otpCode);
    if (!mailRes?.delivered) {
      if (process.env.NODE_ENV !== 'production') {
        return res.json({
          message: 'Verification code generated (local dev fallback).',
          devOtp: otpCode,
        });
      }
      await EmailOtp.deleteMany({ email });
      return res.status(503).json({
        message: 'Email delivery unavailable (free cloud plans block Gmail SMTP ports). Add BREVO_API_KEY / RESEND_API_KEY or set REQUIRE_EMAIL_OTP=false.'
      });
    }
    res.json({ message: 'Verification code sent to your email address.' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Register
router.post('/register', async (req, res) => {
  try {
    const { name, role, facultyCode, otpCode } = req.body;
    const email = req.body.email?.toLowerCase().trim();
    const password = req.body.password;

    if (!name || !email || !password) {
      return res.status(400).json({ message: 'All fields are required' });
    }
    if (password.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters' });
    }

    const safeRole = ['team_member', 'faculty_mentor', 'subject_teacher'].includes(role) ? role : 'team_member';
    const isElevatedRole = ['faculty_mentor', 'subject_teacher'].includes(safeRole);
    if (isElevatedRole && process.env.FACULTY_ACCESS_CODE) {
      if (!facultyCode || facultyCode.trim() !== process.env.FACULTY_ACCESS_CODE) {
        return res.status(403).json({
          message: 'Valid Faculty Access Code is required to register as a Faculty Mentor or Subject Teacher.'
        });
      }
    }

    const exists = await User.findOne({ email });
    if (exists) return res.status(400).json({ message: 'Email already registered' });

    if (process.env.REQUIRE_EMAIL_OTP === 'true') {
      const cleanOtp = (otpCode || '').trim();
      if (!cleanOtp) {
        return res.status(400).json({ message: 'Email verification code is required' });
      }
      const otpHash = crypto.createHash('sha256').update(cleanOtp).digest('hex');
      const otpDoc = await EmailOtp.findOne({
        email,
        codeHash: otpHash,
        expiresAt: { $gt: new Date() },
      });
      if (!otpDoc) {
        return res.status(400).json({ message: 'Invalid or expired email verification code' });
      }
      await EmailOtp.deleteMany({ email });
    }

    const hashed = await bcrypt.hash(password, 10);
    const user = await User.create({ name: name.trim(), email, password: hashed, role: safeRole });

    const token = jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, user: { id: user._id, _id: user._id, name: user.name, email: user.email, role: user.role } });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Login
router.post('/login', async (req, res) => {
  try {
    const email = req.body.email?.toLowerCase().trim();
    const { password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: 'All fields are required' });
    }

    const user = await User.findOne({ email });
    if (!user) return res.status(400).json({ message: 'Invalid credentials' });

    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.status(400).json({ message: 'Invalid credentials' });

    const token = jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, user: { id: user._id, _id: user._id, name: user.name, email: user.email, role: user.role } });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Request Password Reset Code (15 minute TTL, SHA-256 stored token hash)
router.post('/forgot-password', async (req, res) => {
  try {
    const email = req.body.email?.toLowerCase().trim();
    if (!email) {
      return res.status(400).json({ message: 'Registered email address is required' });
    }

    const user = await User.findOne({ email });
    const genericMsg = 'If an account matches that email, a 6-character recovery code has been sent.';
    if (!user || user.role === 'admin') {
      return res.json({ message: genericMsg });
    }

    const resetCode = crypto.randomBytes(3).toString('hex').toUpperCase();
    const tokenHash = crypto.createHash('sha256').update(resetCode).digest('hex');

    user.resetPasswordTokenHash = tokenHash;
    user.resetPasswordExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
    await user.save();

    const mailRes = await sendPasswordResetEmail(user.email, user.name, resetCode);
    const payload = { message: genericMsg };
    if (!mailRes?.delivered && process.env.NODE_ENV !== 'production') {
      payload.devResetCode = resetCode;
    }
    res.json(payload);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Complete Password Reset using emailed or dev recovery code
router.post('/reset-password', async (req, res) => {
  try {
    const email = req.body.email?.toLowerCase().trim();
    const resetCode = req.body.resetCode?.trim().toUpperCase();
    const newPassword = req.body.newPassword;

    if (!email || !resetCode || !newPassword) {
      return res.status(400).json({ message: 'Email, recovery code, and new password are required' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ message: 'New password must be at least 6 characters' });
    }

    const tokenHash = crypto.createHash('sha256').update(resetCode).digest('hex');
    const user = await User.findOne({
      email,
      resetPasswordTokenHash: tokenHash,
      resetPasswordExpiresAt: { $gt: new Date() }
    });

    if (!user) {
      return res.status(400).json({ message: 'Invalid or expired password recovery code' });
    }

    user.password = await bcrypt.hash(newPassword, 10);
    user.resetPasswordTokenHash = null;
    user.resetPasswordExpiresAt = null;
    await user.save();

    res.json({ message: 'Password updated cleanly. You can now sign in with your new password.' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Get current user profile & stats
router.get('/me', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id, 'name email role createdAt');
    if (!user) return res.status(404).json({ message: 'User not found' });

    const tasks = await Task.find({ assignedTo: req.user.id });
    const total = tasks.length;
    const completed = tasks.filter(t => t.status === 'done').length;
    const active = tasks.filter(t => t.status !== 'done').length;

    res.json({
      user: {
        id: user._id,
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        createdAt: user.createdAt
      },
      stats: {
        total,
        completed,
        active,
        completionRate: total > 0 ? Math.round((completed / total) * 100) : 0
      }
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Update Profile Details (Name)
router.put('/profile', auth, async (req, res) => {
  try {
    const { name } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ message: 'Name cannot be empty' });
    }

    const updated = await User.findByIdAndUpdate(
      req.user.id,
      { name: name.trim() },
      { new: true, select: 'name email role createdAt' }
    );

    res.json({
      message: 'Profile updated successfully',
      user: {
        id: updated._id,
        _id: updated._id,
        name: updated.name,
        email: updated.email,
        role: updated.role,
        createdAt: updated.createdAt
      }
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Change Password
router.put('/change-password', auth, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ message: 'Current password and new password are required' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ message: 'New password must be at least 6 characters' });
    }

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: 'User not found' });

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: 'Current password does not match' });
    }

    const hashed = await bcrypt.hash(newPassword, 10);
    user.password = hashed;
    await user.save();

    res.json({ message: 'Password changed successfully' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
