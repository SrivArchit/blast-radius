const express = require('express');
const { body, param } = require('express-validator');
const validate = require('../middleware/validate');
const requireAuth = require('../middleware/requireAuth');
const { TITLE_MAX_LENGTH } = require('../models/Incident');
const { ACTION_ITEM_TEXT_MAX_LENGTH } = require('../models/Postmortem');
const AppError = require('../utils/AppError');
const incidentController = require('../controllers/incidentController');
const postmortemController = require('../controllers/postmortemController');

const router = express.Router();

const UPDATE_MESSAGE_MAX_LENGTH = 1000;
const POSTMORTEM_TEXT_MAX_LENGTH = 5000;
const MAX_ACTION_ITEMS = 50;
// PATCH status sets only these; resolving has its own endpoint.
const SETTABLE_STATUSES = ['open', 'investigating'];

// Every incident route needs a valid JWT.
router.use(requireAuth);

// Every :id must be a valid ObjectId -> otherwise 400 VALIDATION_ERROR (C2).
// Validation runs before any state check, so a bad request is 400 even on a resolved incident.
const idParam = () => param('id').isMongoId().withMessage('Must be a valid id');

// A required, trimmed, non-empty string of at most `max` characters.
const textRule = (field, label, max) =>
  body(field)
    .isString()
    .withMessage(`${label} is required`)
    .bail()
    .trim()
    .notEmpty()
    .withMessage(`${label} is required`)
    .bail()
    .isLength({ max })
    .withMessage(`${label} must be at most ${max} characters`);

router.get('/', incidentController.list);

router.post(
  '/',
  body('rootServiceId').isMongoId().withMessage('rootServiceId must be a valid id'),
  textRule('title', 'Title', TITLE_MAX_LENGTH),
  validate,
  incidentController.create
);

router.get('/:id', idParam(), validate, incidentController.get);

router.post(
  '/:id/updates',
  idParam(),
  textRule('message', 'Message', UPDATE_MESSAGE_MAX_LENGTH),
  validate,
  incidentController.addUpdate
);

router.patch(
  '/:id/status',
  idParam(),
  body('status')
    .isIn(SETTABLE_STATUSES)
    .withMessage(`Status must be one of: ${SETTABLE_STATUSES.join(', ')}`),
  validate,
  incidentController.setStatus
);

router.patch('/:id/resolve', idParam(), validate, incidentController.resolve);

// --- Postmortem (C6): GET creates it on first call; PUT does the same, then edits. ---

// An optional free-text field: a string of at most POSTMORTEM_TEXT_MAX_LENGTH characters.
const optionalTextRule = (field) =>
  body(field)
    .optional()
    .isString()
    .withMessage(`${field} must be a string`)
    .bail()
    .trim()
    .isLength({ max: POSTMORTEM_TEXT_MAX_LENGTH })
    .withMessage(`${field} must be at most ${POSTMORTEM_TEXT_MAX_LENGTH} characters`);

// PUT accepts summary, rootCause and/or actionItems; an update with none of them is rejected.
function requirePostmortemField(req, res, next) {
  const { summary, rootCause, actionItems } = req.body || {};
  if (summary === undefined && rootCause === undefined && actionItems === undefined) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid request', [
      { field: 'body', message: 'Provide summary, rootCause and/or actionItems' },
    ]);
  }
  next();
}

router.get('/:id/postmortem', idParam(), validate, postmortemController.get);

router.put(
  '/:id/postmortem',
  idParam(),
  optionalTextRule('summary'),
  optionalTextRule('rootCause'),
  body('actionItems')
    .optional()
    .isArray({ max: MAX_ACTION_ITEMS })
    .withMessage(`actionItems must be an array of at most ${MAX_ACTION_ITEMS} items`),
  textRule('actionItems.*.text', 'Action item text', ACTION_ITEM_TEXT_MAX_LENGTH),
  body('actionItems.*.done')
    .optional()
    .custom((value) => typeof value === 'boolean')
    .withMessage('done must be true or false'),
  validate,
  requirePostmortemField,
  postmortemController.update
);

module.exports = router;
