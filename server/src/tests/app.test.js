// App-level errors that need no database: no DB setup in this file.
const request = require('supertest');
const app = require('../app');
const expectError = require('./helpers/expectError');

describe('app-level errors', () => {
  test('18. unknown route -> 404 NOT_FOUND', async () => {
    const res = await request(app).get('/api/nope');
    expectError(res, 404, 'NOT_FOUND');
  });

  test('19. malformed JSON body -> 400 VALIDATION_ERROR', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .set('Content-Type', 'application/json')
      .send('{"email":');
    expectError(res, 400, 'VALIDATION_ERROR');
  });

  test('21. JSON body over the 100 KB limit (200 KB) -> 413 VALIDATION_ERROR', async () => {
    const body = JSON.stringify({ email: 'a@example.com', password: 'x'.repeat(200 * 1024) });
    const res = await request(app)
      .post('/api/auth/register')
      .set('Content-Type', 'application/json')
      .send(body);
    expectError(res, 413, 'VALIDATION_ERROR');
  });

  test('22. unsupported charset -> 415 VALIDATION_ERROR (any body-parser 4xx keeps its status)', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .set('Content-Type', 'application/json; charset=latin1')
      .send('{}');
    expectError(res, 415, 'VALIDATION_ERROR');
  });
});
