const { validationResult } = require('express-validator');
const AppError = require('../utils/AppError');

// Runs after express-validator chains. Turns their errors into one
// 400 VALIDATION_ERROR with details [{ field, message }], one per field.
function validate(req, res, next) {
  const errors = validationResult(req).array({ onlyFirstError: true });
  if (errors.length === 0) return next();

  const details = errors.map((e) => ({ field: e.path, message: e.msg }));
  throw new AppError(400, 'VALIDATION_ERROR', 'Invalid request', details);
}

module.exports = validate;
