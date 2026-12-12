const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const AppError = require('../utils/AppError');

// Requires "Authorization: Bearer <token>". On success sets req.userId.
// jwt.verify throws JsonWebTokenError / TokenExpiredError for a bad token;
// the error handler maps those to 401 UNAUTHORIZED.
// A valid token whose user no longer exists (e.g. the demo user after a reseed)
// is also rejected, so it can neither read nor create data owned by nobody.
// Express 5 passes a rejected promise from this async middleware to the error handler.
async function requireAuth(req, res, next) {
  const header = req.get('Authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }

  const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  if (!mongoose.isValidObjectId(payload.sub)) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid or expired token');
  }

  if (!(await User.exists({ _id: payload.sub }))) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid or expired token');
  }

  req.userId = payload.sub;
  next();
}

module.exports = requireAuth;
