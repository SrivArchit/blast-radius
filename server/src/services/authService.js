const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const AppError = require('../utils/AppError');

const BCRYPT_ROUNDS = 10;
const INVALID_CREDENTIALS_MESSAGE = 'Invalid email or password';

// Compared against when the email is unknown, so an unknown email costs the
// same bcrypt work as a wrong password and the two can't be told apart by timing.
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', BCRYPT_ROUNDS);

// The only user fields ever sent to a client. Never includes passwordHash.
function toPublicUser(user) {
  return { id: user._id.toString(), email: user.email };
}

function signToken(userId) {
  return jwt.sign({ sub: userId.toString() }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '1d',
  });
}

// A duplicate email is rejected by the unique index (error 11000), which the
// error handler maps to 409 CONFLICT.
async function register(email, password) {
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const user = await User.create({ email, passwordHash });
  return { token: signToken(user._id), user: toPublicUser(user) };
}

async function login(email, password) {
  const user = await User.findOne({ email });
  const passwordOk = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);
  if (!user || !passwordOk) {
    throw new AppError(401, 'INVALID_CREDENTIALS', INVALID_CREDENTIALS_MESSAGE);
  }
  return { token: signToken(user._id), user: toPublicUser(user) };
}

// A valid token for a user that no longer exists is not authenticated.
async function getCurrentUser(userId) {
  const user = await User.findById(userId);
  if (!user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid or expired token');
  }
  return toPublicUser(user);
}

module.exports = { register, login, getCurrentUser, signToken, toPublicUser };
