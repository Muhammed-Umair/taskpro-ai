const User = require('../models/User');

/**
 * Restricts route access to elevated mentor/educator roles
 */
const requireMentor = (req, res, next) => {
  if (!['faculty_mentor', 'subject_teacher'].includes(req.user?.role)) {
    return res.status(403).json({
      message: 'Access denied. Faculty Mentor or Subject Teacher privileges required.'
    });
  }
  next();
};

/**
 * Strictly restricts route access to the live .env configured Owner Admin account.
 */
const requireOwnerAdmin = async (req, res, next) => {
  try {
    const adminEmail = process.env.ADMIN_EMAIL?.toLowerCase().trim();
    if (!adminEmail || req.user?.role !== 'admin') {
      return res.status(403).json({ message: 'Access denied. Owner Admin privileges required.' });
    }
    const dbUser = await User.findById(req.user.id, 'email role');
    if (!dbUser || dbUser.role !== 'admin' || dbUser.email.toLowerCase().trim() !== adminEmail) {
      return res.status(403).json({ message: 'Access denied. Owner Admin privileges required.' });
    }
    req.ownerAdmin = dbUser;
    next();
  } catch (err) {
    res.status(500).json({ message: 'Admin authorization check failed' });
  }
};

module.exports = { requireMentor, requireOwnerAdmin };
