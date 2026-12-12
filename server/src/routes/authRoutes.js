const express = require('express');
const { body } = require('express-validator');
const validate = require('../middleware/validate');
const requireAuth = require('../middleware/requireAuth');
const authController = require('../controllers/authController');

const router = express.Router();

// trim + lowercase only; normalizeEmail() would also rewrite Gmail addresses,
// which the spec does not ask for.
const emailRule = body('email')
  .trim()
  .toLowerCase()
  .isEmail()
  .withMessage('Must be a valid email address');

router.post(
  '/register',
  emailRule,
  body('password')
    .isString()
    .withMessage('Password is required')
    .bail()
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters'),
  validate,
  authController.register
);

router.post(
  '/login',
  emailRule,
  body('password')
    .isString()
    .withMessage('Password is required')
    .bail()
    .notEmpty()
    .withMessage('Password is required'),
  validate,
  authController.login
);

router.get('/me', requireAuth, authController.me);

module.exports = router;
