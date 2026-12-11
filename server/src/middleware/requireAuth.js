const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');

// Requires "Authorization: Bearer <token>". On success sets req.userId.
// jwt.verify throws JsonWebTokenError / TokenExpiredError for a bad token;
// the error handler maps those to 401 UNAUTHORIZED.
function requireAuth(req, res, next) {
  const header = req.get('Authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }

  const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  if (!mongoose.isValidObjectId(payload.sub)) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid or expired token');
  }

  req.userId = payload.sub;
  next();
}

module.exports = requireAuth;
