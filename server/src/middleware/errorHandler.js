const mongoose = require('mongoose');
const AppError = require('../utils/AppError');

const JWT_ERRORS = ['JsonWebTokenError', 'TokenExpiredError', 'NotBeforeError'];

// Client-facing messages for body-parser (express.json) error types.
const BODY_ERROR_MESSAGES = {
  'entity.parse.failed': 'Malformed JSON body',
  'entity.too.large': 'Request body too large',
};

// Maps any thrown error to { status, code, message, details }.
function toErrorResponse(err) {
  if (err instanceof AppError) {
    return { status: err.status, code: err.code, message: err.message, details: err.details };
  }

  // express.json() rejected the request body: malformed JSON (400), too large (413),
  // unsupported charset or encoding (415), ... body-parser errors carry a string `type`
  // and an HTTP status. Any 4xx keeps its status; a 5xx falls through to 500.
  if (typeof err.type === 'string' && err.status >= 400 && err.status < 500) {
    return {
      status: err.status,
      code: 'VALIDATION_ERROR',
      message: BODY_ERROR_MESSAGES[err.type] || 'Invalid request body',
      details: [],
    };
  }

  // A value that cannot be cast, e.g. a bad ObjectId.
  if (err instanceof mongoose.Error.CastError) {
    return {
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Invalid value',
      details: [{ field: err.path, message: `Invalid ${err.kind}` }],
    };
  }

  // A schema rule failed when saving.
  if (err instanceof mongoose.Error.ValidationError) {
    return {
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Validation failed',
      details: Object.values(err.errors).map((e) => ({ field: e.path, message: e.message })),
    };
  }

  // MongoDB unique index violation.
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || err.keyPattern || {})[0];
    return {
      status: 409,
      code: 'CONFLICT',
      message: field ? `${field} already exists` : 'Resource already exists',
      details: field ? [{ field, message: 'Already exists' }] : [],
    };
  }

  if (JWT_ERRORS.includes(err.name)) {
    return { status: 401, code: 'UNAUTHORIZED', message: 'Invalid or expired token', details: [] };
  }

  return null;
}

// Express recognises error middleware by its four arguments, so `next` stays.
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const known = toErrorResponse(err);
  if (known) {
    const { status, code, message, details } = known;
    return res.status(status).json({ error: { code, message, details } });
  }

  // Unexpected: log the stack here, never send it to the client.
  console.error(err);
  return res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'Internal server error', details: [] },
  });
}

module.exports = errorHandler;
