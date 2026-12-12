const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../app');
const User = require('../models/User');
const db = require('./helpers/db');
const expectError = require('./helpers/expectError');

beforeAll(() => db.connect([User]));
afterEach(() => db.clear());
afterAll(() => db.close());

const EMAIL = 'alice@example.com';
const PASSWORD = 'password123';

function register(body = { email: EMAIL, password: PASSWORD }) {
  return request(app).post('/api/auth/register').send(body);
}

function login(body) {
  return request(app).post('/api/auth/login').send(body);
}

function detailFields(res) {
  return res.body.error.details.map((d) => d.field).sort();
}

describe('POST /api/auth/register', () => {
  test('1. valid input -> 201 with token and user, never the password hash', async () => {
    const res = await register();

    expect(res.status).toBe(201);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.user).toEqual({ id: expect.any(String), email: EMAIL });
    const raw = JSON.stringify(res.body);
    expect(raw).not.toMatch(/passwordHash/);
    expect(raw).not.toMatch(/"password"/);
    expect(raw).not.toContain(PASSWORD);

    const saved = await User.findById(res.body.user.id);
    expect(saved.passwordHash).toBeDefined();
    expect(saved.passwordHash).not.toBe(PASSWORD);
  });

  test('2. email is trimmed and lowercased', async () => {
    const res = await register({ email: '  Alice@Example.COM ', password: PASSWORD });

    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe(EMAIL);
    const saved = await User.findById(res.body.user.id);
    expect(saved.email).toBe(EMAIL);
  });

  test('3. duplicate email (different case) -> 409 CONFLICT', async () => {
    await register();
    const res = await register({ email: 'ALICE@example.com', password: 'another-password' });
    expectError(res, 409, 'CONFLICT');
  });

  test('4. invalid email -> 400 VALIDATION_ERROR with email detail', async () => {
    const res = await register({ email: 'not-an-email', password: PASSWORD });
    expectError(res, 400, 'VALIDATION_ERROR');
    expect(res.body.error.details).toEqual([
      { field: 'email', message: expect.any(String) },
    ]);
  });

  test('5. password shorter than 8 -> 400 VALIDATION_ERROR with password detail', async () => {
    const res = await register({ email: EMAIL, password: '1234567' });
    expectError(res, 400, 'VALIDATION_ERROR');
    expect(res.body.error.details).toEqual([
      { field: 'password', message: expect.any(String) },
    ]);
  });

  test('6. both invalid -> 400 with a detail for each field', async () => {
    const res = await register({ email: 'nope', password: 'short' });
    expectError(res, 400, 'VALIDATION_ERROR');
    expect(detailFields(res)).toEqual(['email', 'password']);
  });
});

describe('POST /api/auth/login', () => {
  let registeredId;

  beforeEach(async () => {
    const res = await register();
    registeredId = res.body.user.id;
  });

  test('7. correct credentials -> 200 with token and user', async () => {
    const res = await login({ email: EMAIL, password: PASSWORD });

    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.user).toEqual({ id: registeredId, email: EMAIL });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash/);
  });

  test('8. wrong password -> 401 INVALID_CREDENTIALS', async () => {
    const res = await login({ email: EMAIL, password: 'wrong-password' });
    expectError(res, 401, 'INVALID_CREDENTIALS');
  });

  test('9. unknown email -> 401 INVALID_CREDENTIALS', async () => {
    const res = await login({ email: 'nobody@example.com', password: PASSWORD });
    expectError(res, 401, 'INVALID_CREDENTIALS');
  });

  test('10. wrong password and unknown email give identical errors', async () => {
    const wrongPassword = await login({ email: EMAIL, password: 'wrong-password' });
    const unknownEmail = await login({ email: 'nobody@example.com', password: PASSWORD });
    expect(wrongPassword.body).toEqual(unknownEmail.body);
  });

  test('11. invalid email format -> 400 VALIDATION_ERROR', async () => {
    const res = await login({ email: 'not-an-email', password: PASSWORD });
    expectError(res, 400, 'VALIDATION_ERROR');
    expect(detailFields(res)).toEqual(['email']);
  });
});

describe('GET /api/auth/me', () => {
  function me(authorization) {
    const req = request(app).get('/api/auth/me');
    return authorization ? req.set('Authorization', authorization) : req;
  }

  test('12. no Authorization header -> 401 UNAUTHORIZED', async () => {
    expectError(await me(), 401, 'UNAUTHORIZED');
  });

  test('13. malformed token -> 401 UNAUTHORIZED', async () => {
    expectError(await me('Bearer not.a.jwt'), 401, 'UNAUTHORIZED');
  });

  test('14. wrong scheme -> 401 UNAUTHORIZED', async () => {
    expectError(await me('Basic abc'), 401, 'UNAUTHORIZED');
  });

  test('15. token signed with a different secret -> 401 UNAUTHORIZED', async () => {
    const { body } = await register();
    const forged = jwt.sign({ sub: body.user.id }, 'some-other-secret', { expiresIn: '1h' });
    expectError(await me(`Bearer ${forged}`), 401, 'UNAUTHORIZED');
  });

  test('16. valid token -> 200 with the user, never the password hash', async () => {
    const { body } = await register();
    const res = await me(`Bearer ${body.token}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ user: { id: body.user.id, email: EMAIL } });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash/);
  });

  test('17. valid token for a deleted user -> 401 UNAUTHORIZED', async () => {
    const { body } = await register();
    await User.deleteOne({ _id: body.user.id });
    expectError(await me(`Bearer ${body.token}`), 401, 'UNAUTHORIZED');
  });

  test('23. expired token (right secret, exp 60 s ago) -> 401 UNAUTHORIZED', async () => {
    const { body } = await register();
    const expired = jwt.sign(
      { sub: body.user.id, exp: Math.floor(Date.now() / 1000) - 60 },
      process.env.JWT_SECRET
    );
    expectError(await me(`Bearer ${expired}`), 401, 'UNAUTHORIZED');
  });
});

describe('unexpected errors', () => {
  test('20. database failure -> 500 INTERNAL_ERROR with a generic message', async () => {
    const findOne = vi.spyOn(User, 'findOne').mockRejectedValue(new Error('db is down'));
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const res = await login({ email: EMAIL, password: PASSWORD });

      expectError(res, 500, 'INTERNAL_ERROR');
      expect(res.body.error.message).toBe('Internal server error');
      expect(JSON.stringify(res.body)).not.toContain('db is down');
      expect(consoleError).toHaveBeenCalled(); // logged server-side only
    } finally {
      findOne.mockRestore();
      consoleError.mockRestore();
    }
  });
});
