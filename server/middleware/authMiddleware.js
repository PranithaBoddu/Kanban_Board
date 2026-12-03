const jwt = require('jsonwebtoken');
const User = require('../models/User');
const env = require('../config/env');
const { AppError } = require('./errorMiddleware');

/**
 * Verifies the Bearer JWT token and attaches the authenticated user to req.user.
 */
async function protect(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new AppError('Authentication required: missing Bearer token', 401));
  }

  const token = authHeader.split(' ')[1];
  const secret = process.env.JWT_SECRET || env.jwtSecret;

  const decoded = jwt.verify(token, secret);
  const user = await User.findById(decoded.userId);

  if (!user) {
    return next(new AppError('User belonging to this token no longer exists', 401));
  }

  req.user = user;
  return next();
}

module.exports = {
  protect,
};
