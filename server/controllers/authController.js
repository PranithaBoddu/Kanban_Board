const jwt = require('jsonwebtoken');
const User = require('../models/User');
const env = require('../config/env');
const { AppError } = require('../middleware/errorMiddleware');

function signToken(userId) {
  const secret = process.env.JWT_SECRET || env.jwtSecret;
  return jwt.sign({ userId }, secret, { expiresIn: env.jwtExpiresIn });
}

/**
 * Registers a new user account with a bcrypt-hashed password.
 */
async function register(req, res, next) {
  const { name, email, password } = req.body;

  const existingUser = await User.findOne({ email: email.toLowerCase() });
  if (existingUser) {
    return next(new AppError('An account with this email already exists', 409));
  }

  const passwordHash = await User.hashPassword(password);
  const user = await User.create({
    name,
    email: email.toLowerCase(),
    passwordHash,
  });

  const token = signToken(user._id);

  return res.status(201).json({
    status: 'ok',
    token,
    user: user.toSafeObject(),
  });
}

/**
 * Authenticates an existing user and issues a JWT token.
 */
async function login(req, res, next) {
  const { email, password } = req.body;

  const user = await User.findOne({ email: email.toLowerCase() }).select('+passwordHash');
  if (!user) {
    return next(new AppError('Invalid email or password', 401));
  }

  const isMatch = await user.comparePassword(password);
  if (!isMatch) {
    return next(new AppError('Invalid email or password', 401));
  }

  const token = signToken(user._id);

  return res.status(200).json({
    status: 'ok',
    token,
    user: user.toSafeObject(),
  });
}

/**
 * Returns the currently authenticated user's profile.
 */
async function getCurrentUser(req, res) {
  return res.status(200).json({
    status: 'ok',
    user: req.user.toSafeObject(),
  });
}

module.exports = {
  register,
  login,
  getCurrentUser,
};
