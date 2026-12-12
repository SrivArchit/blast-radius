// Mongoose error mappings in the error handler. No database: the errors are built
// directly and thrown from a throwaway route in front of the real errorHandler.
const express = require('express');
const mongoose = require('mongoose');
const request = require('supertest');
const errorHandler = require('../middleware/errorHandler');
const Service = require('../models/Service');
const expectError = require('./helpers/expectError');

function appThrowing(err) {
  const app = express();
  app.get('/boom', () => {
    throw err;
  });
  app.use(errorHandler);
  return app;
}

describe('Mongoose error mappings', () => {
  test('24. CastError -> 400 VALIDATION_ERROR with the path in details', async () => {
    const err = new mongoose.Error.CastError('ObjectId', 'not-an-id', '_id');
    const res = await request(appThrowing(err)).get('/boom');

    expectError(res, 400, 'VALIDATION_ERROR');
    expect(res.body.error.details).toEqual([{ field: '_id', message: 'Invalid ObjectId' }]);
  });

  test('25. ValidationError -> 400 VALIDATION_ERROR with one detail per failed path', async () => {
    // validate() runs schema validation in memory; no connection needed.
    const err = await new Service({}).validate().catch((e) => e);
    expect(err).toBeInstanceOf(mongoose.Error.ValidationError);

    const res = await request(appThrowing(err)).get('/boom');

    expectError(res, 400, 'VALIDATION_ERROR');
    const fields = res.body.error.details.map((d) => d.field).sort();
    expect(fields).toEqual(['criticality', 'name', 'owner']);
    for (const d of res.body.error.details) expect(typeof d.message).toBe('string');
  });
});
