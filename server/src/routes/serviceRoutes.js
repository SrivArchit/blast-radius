const express = require('express');
const { body, param } = require('express-validator');
const validate = require('../middleware/validate');
const requireAuth = require('../middleware/requireAuth');
const { CRITICALITIES, NAME_MAX_LENGTH } = require('../models/Service');
const AppError = require('../utils/AppError');
const serviceController = require('../controllers/serviceController');

const router = express.Router();

// Every service route needs a valid JWT.
router.use(requireAuth);

// Every :id and :depId must be a valid ObjectId -> otherwise 400 VALIDATION_ERROR (C2).
const idParam = () => param('id').isMongoId().withMessage('Must be a valid id');
const depIdParam = () => param('depId').isMongoId().withMessage('Must be a valid id');

const nameRule = () =>
  body('name')
    .isString()
    .withMessage('Name is required')
    .bail()
    .trim()
    .notEmpty()
    .withMessage('Name is required')
    .bail()
    // Counted after trim; shared by POST and PUT.
    .isLength({ max: NAME_MAX_LENGTH })
    .withMessage(`Name must be at most ${NAME_MAX_LENGTH} characters`);

const criticalityRule = () =>
  body('criticality')
    .isIn(CRITICALITIES)
    .withMessage(`Criticality must be one of: ${CRITICALITIES.join(', ')}`);

const numberRule = (field) =>
  body(field).isFloat().withMessage(`${field} must be a number`).bail().toFloat();

// PUT accepts name and/or criticality; an update with neither is rejected.
function requireNameOrCriticality(req, res, next) {
  const { name, criticality } = req.body || {};
  if (name === undefined && criticality === undefined) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid request', [
      { field: 'body', message: 'Provide name and/or criticality' },
    ]);
  }
  next();
}

router.get('/', serviceController.list);

router.post(
  '/',
  nameRule(),
  criticalityRule(),
  numberRule('position.x').optional(),
  numberRule('position.y').optional(),
  validate,
  serviceController.create
);

router.put(
  '/:id',
  idParam(),
  nameRule().optional(),
  criticalityRule().optional(),
  validate,
  requireNameOrCriticality,
  serviceController.update
);

router.patch(
  '/:id/position',
  idParam(),
  numberRule('x'),
  numberRule('y'),
  validate,
  serviceController.updatePosition
);

router.delete('/:id', idParam(), validate, serviceController.remove);

router.post(
  '/:id/dependencies',
  idParam(),
  body('dependsOnId').isMongoId().withMessage('dependsOnId must be a valid id'),
  validate,
  serviceController.addDependency
);

router.delete(
  '/:id/dependencies/:depId',
  idParam(),
  depIdParam(),
  validate,
  serviceController.removeDependency
);

router.get('/:id/blast-radius', idParam(), validate, serviceController.blastRadius);

module.exports = router;
