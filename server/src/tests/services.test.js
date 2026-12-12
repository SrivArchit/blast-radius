const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../app');
const User = require('../models/User');
const Service = require('../models/Service');
const serviceService = require('../services/serviceService');
const db = require('./helpers/db');
const expectError = require('./helpers/expectError');

beforeAll(() => db.connect([User, Service]));
afterEach(() => db.clear());
afterAll(() => db.close());

// A client for one registered user: every call carries that user's token.
async function newUser(email) {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ email, password: 'password123' });
  const auth = (req) => req.set('Authorization', `Bearer ${res.body.token}`);
  return {
    userId: res.body.user.id,
    list: () => auth(request(app).get('/api/services')),
    create: (body) => auth(request(app).post('/api/services')).send(body),
    update: (id, body) => auth(request(app).put(`/api/services/${id}`)).send(body),
    move: (id, body) => auth(request(app).patch(`/api/services/${id}/position`)).send(body),
    remove: (id) => auth(request(app).delete(`/api/services/${id}`)),
    addDep: (id, dependsOnId) =>
      auth(request(app).post(`/api/services/${id}/dependencies`)).send({ dependsOnId }),
    removeDep: (id, depId) => auth(request(app).delete(`/api/services/${id}/dependencies/${depId}`)),
    blast: (id) => auth(request(app).get(`/api/services/${id}/blast-radius`)),
  };
}

let alice;
let bob;

beforeEach(async () => {
  alice = await newUser('alice@example.com');
  bob = await newUser('bob@example.com');
});

// Creates a service through the API and returns its id.
async function make(user, name, criticality = 'low') {
  const res = await user.create({ name, criticality });
  expect(res.status).toBe(201);
  return res.body.service.id;
}

async function link(user, id, dependsOnId) {
  const res = await user.addDep(id, dependsOnId);
  expect(res.status).toBe(200);
}

async function storedDependsOn(id) {
  const doc = await Service.findById(id).lean();
  return doc.dependsOn.map(String);
}

function newId() {
  return new mongoose.Types.ObjectId().toString();
}

function detailFields(res) {
  return res.body.error.details.map((d) => d.field).sort();
}

// §7 demo architecture, built through the API so every edge passes the rules.
async function buildDemo(user) {
  const ids = {
    web: await make(user, 'Web App', 'low'),
    gateway: await make(user, 'API Gateway', 'medium'),
    auth: await make(user, 'Auth Service', 'critical'),
    payments: await make(user, 'Payments', 'critical'),
    db: await make(user, 'Database', 'critical'),
    stripe: await make(user, 'Stripe API', 'medium'),
  };
  await link(user, ids.web, ids.gateway);
  await link(user, ids.gateway, ids.auth);
  await link(user, ids.gateway, ids.payments);
  await link(user, ids.auth, ids.db);
  await link(user, ids.payments, ids.db);
  await link(user, ids.payments, ids.stripe);
  return ids;
}

describe('service CRUD', () => {
  test('S1. POST -> 201 with the service; name trimmed, position defaults, no dependencies', async () => {
    const res = await alice.create({ name: '  Web App  ', criticality: 'low' });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      service: {
        id: expect.any(String),
        name: 'Web App',
        criticality: 'low',
        position: { x: 0, y: 0 },
        dependsOn: [],
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      },
    });
  });

  test('S2. POST with a position stores it', async () => {
    const res = await alice.create({ name: 'API', criticality: 'medium', position: { x: 10, y: 20 } });

    expect(res.status).toBe(201);
    expect(res.body.service.position).toEqual({ x: 10, y: 20 });
    const saved = await Service.findById(res.body.service.id).lean();
    expect(saved.position).toEqual({ x: 10, y: 20 });
  });

  test('S3. POST ignores owner, dependsOn and _id in the body', async () => {
    const other = await make(alice, 'Other');
    const forcedId = newId();
    const res = await alice.create({
      name: 'API',
      criticality: 'low',
      owner: bob.userId,
      dependsOn: [other],
      _id: forcedId,
    });

    expect(res.status).toBe(201);
    expect(res.body.service.id).not.toBe(forcedId);
    expect(res.body.service.dependsOn).toEqual([]);
    const saved = await Service.findById(res.body.service.id).lean();
    expect(saved.owner.toString()).toBe(alice.userId);
  });

  test('S4. POST with blank name and bad criticality -> 400 with both fields; missing name -> 400', async () => {
    const res = await alice.create({ name: '   ', criticality: 'urgent' });
    expectError(res, 400, 'VALIDATION_ERROR');
    expect(detailFields(res)).toEqual(['criticality', 'name']);

    const missing = await alice.create({ criticality: 'low' });
    expectError(missing, 400, 'VALIDATION_ERROR');
    expect(detailFields(missing)).toEqual(['name']);
    expect(await Service.countDocuments()).toBe(0);
  });

  test('S5. POST a duplicate name for the same owner -> 409 CONFLICT', async () => {
    await make(alice, 'API');
    expectError(await alice.create({ name: 'API', criticality: 'low' }), 409, 'CONFLICT');
  });

  test('S6. the same name for a different owner -> 201', async () => {
    await make(alice, 'API');
    const res = await bob.create({ name: 'API', criticality: 'low' });
    expect(res.status).toBe(201);
  });

  test("S7. GET lists only the caller's services, sorted by name", async () => {
    await make(alice, 'Zeta');
    await make(alice, 'Alpha');
    await make(bob, 'Bob only');

    const res = await alice.list();
    expect(res.status).toBe(200);
    expect(res.body.services.map((s) => s.name)).toEqual(['Alpha', 'Zeta']);
  });

  test('S8. PUT updates name and criticality; ignores position, dependsOn and owner', async () => {
    const id = await make(alice, 'Old');
    const other = await make(alice, 'Other');
    const res = await alice.update(id, {
      name: '  New  ',
      criticality: 'critical',
      position: { x: 5, y: 5 },
      dependsOn: [other],
      owner: bob.userId,
    });

    expect(res.status).toBe(200);
    expect(res.body.service).toMatchObject({
      id,
      name: 'New',
      criticality: 'critical',
      position: { x: 0, y: 0 },
      dependsOn: [],
    });
    const saved = await Service.findById(id).lean();
    expect(saved.owner.toString()).toBe(alice.userId);
  });

  test('S9. PUT with a bad criticality or an empty body -> 400; one field alone is fine', async () => {
    const id = await make(alice, 'API');

    const bad = await alice.update(id, { criticality: 'urgent' });
    expectError(bad, 400, 'VALIDATION_ERROR');
    expect(detailFields(bad)).toEqual(['criticality']);

    expectError(await alice.update(id, {}), 400, 'VALIDATION_ERROR');

    const partial = await alice.update(id, { criticality: 'medium' });
    expect(partial.status).toBe(200);
    expect(partial.body.service).toMatchObject({ name: 'API', criticality: 'medium' });
  });

  test('S10. PUT renaming onto an existing name -> 409 CONFLICT', async () => {
    await make(alice, 'A');
    const b = await make(alice, 'B');
    expectError(await alice.update(b, { name: 'A' }), 409, 'CONFLICT');
  });

  test('S11. PATCH position -> 200 with the new x, y; other fields ignored', async () => {
    const id = await make(alice, 'API');
    const res = await alice.move(id, { x: 12.5, y: -3, name: 'Hacked' });

    expect(res.status).toBe(200);
    expect(res.body.service.position).toEqual({ x: 12.5, y: -3 });
    expect(res.body.service.name).toBe('API');
  });

  test('S12. PATCH position with non-numeric or missing x, y -> 400 with both fields', async () => {
    const id = await make(alice, 'API');
    const res = await alice.move(id, { x: 'abc' });
    expectError(res, 400, 'VALIDATION_ERROR');
    expect(detailFields(res)).toEqual(['x', 'y']);
  });

  test('S13. DELETE -> 204 with no body; the service is gone', async () => {
    const id = await make(alice, 'API');
    const res = await alice.remove(id);

    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expect((await alice.list()).body.services).toEqual([]);
  });
});

describe('auth, ownership and ids', () => {
  test('S14. no token -> 401 UNAUTHORIZED', async () => {
    expectError(await request(app).get('/api/services'), 401, 'UNAUTHORIZED');
  });

  test("S15. another user's service -> 404 on every route; their document is unchanged", async () => {
    const bobs = await make(bob, 'Bob API');
    const bobsDep = await make(bob, 'Bob DB');
    await link(bob, bobs, bobsDep);
    const alices = await make(alice, 'Alice API');
    const before = await Service.findById(bobs).lean();

    const attempts = [
      alice.update(bobs, { name: 'Stolen' }),
      alice.move(bobs, { x: 1, y: 1 }),
      alice.addDep(bobs, alices),
      alice.removeDep(bobs, bobsDep),
      alice.blast(bobs),
      alice.remove(bobs),
    ];
    for (const res of await Promise.all(attempts)) expectError(res, 404, 'NOT_FOUND');

    expect(await Service.findById(bobs).lean()).toEqual(before);
  });

  test('S16. invalid :id on every route and invalid :depId -> 400 VALIDATION_ERROR', async () => {
    const valid = await make(alice, 'API');
    const bad = 'not-an-id';

    const attempts = [
      alice.update(bad, { name: 'x' }),
      alice.move(bad, { x: 1, y: 1 }),
      alice.remove(bad),
      alice.addDep(bad, valid),
      alice.removeDep(bad, valid),
      alice.blast(bad),
    ];
    for (const res of await Promise.all(attempts)) {
      expectError(res, 400, 'VALIDATION_ERROR');
      expect(detailFields(res)).toContain('id');
    }

    const badDep = await alice.removeDep(valid, bad);
    expectError(badDep, 400, 'VALIDATION_ERROR');
    expect(detailFields(badDep)).toEqual(['depId']);
  });

  test('S17. a valid but unknown id -> 404 NOT_FOUND', async () => {
    const valid = await make(alice, 'API');
    const unknown = newId();

    const attempts = [
      alice.update(unknown, { name: 'x' }),
      alice.move(unknown, { x: 1, y: 1 }),
      alice.remove(unknown),
      alice.addDep(unknown, valid),
      alice.removeDep(unknown, valid),
      alice.blast(unknown),
    ];
    for (const res of await Promise.all(attempts)) expectError(res, 404, 'NOT_FOUND');
  });
});

describe('dependencies', () => {
  test('S18. add -> 200, dependsOn contains the target', async () => {
    const a = await make(alice, 'A');
    const b = await make(alice, 'B');
    const res = await alice.addDep(a, b);

    expect(res.status).toBe(200);
    expect(res.body.service.id).toBe(a);
    expect(res.body.service.dependsOn).toEqual([b]);
    expect(await storedDependsOn(a)).toEqual([b]);
  });

  test('S19. self-dependency -> 400 SELF_DEPENDENCY', async () => {
    const a = await make(alice, 'A');
    expectError(await alice.addDep(a, a), 400, 'SELF_DEPENDENCY');
    expect(await storedDependsOn(a)).toEqual([]);
  });

  test('S20. duplicate -> 400 DUPLICATE_DEPENDENCY; still stored once', async () => {
    const a = await make(alice, 'A');
    const b = await make(alice, 'B');
    await link(alice, a, b);

    expectError(await alice.addDep(a, b), 400, 'DUPLICATE_DEPENDENCY');
    expect(await storedDependsOn(a)).toEqual([b]);
  });

  test('S21. 2-node cycle (A->B, then B->A) -> 400 CYCLE_DETECTED; B unchanged', async () => {
    const a = await make(alice, 'A');
    const b = await make(alice, 'B');
    await link(alice, a, b);

    expectError(await alice.addDep(b, a), 400, 'CYCLE_DETECTED');
    expect(await storedDependsOn(b)).toEqual([]);
  });

  test('S22. 3-node cycle (A->B, B->C, then C->A) -> 400 CYCLE_DETECTED', async () => {
    const a = await make(alice, 'A');
    const b = await make(alice, 'B');
    const c = await make(alice, 'C');
    await link(alice, a, b);
    await link(alice, b, c);

    expectError(await alice.addDep(c, a), 400, 'CYCLE_DETECTED');
    expect(await storedDependsOn(c)).toEqual([]);
  });

  test('S23. a diamond (A->B, A->C, B->D, C->D) is allowed', async () => {
    const a = await make(alice, 'A');
    const b = await make(alice, 'B');
    const c = await make(alice, 'C');
    const d = await make(alice, 'D');
    await link(alice, a, b);
    await link(alice, a, c);
    await link(alice, b, d);
    await link(alice, c, d); // closes the diamond: two paths, no cycle

    expect(await storedDependsOn(a)).toEqual([b, c]);
    expect(await storedDependsOn(c)).toEqual([d]);
  });

  test("S24. dependsOnId owned by another user -> 404; nothing stored", async () => {
    const a = await make(alice, 'A');
    const bobs = await make(bob, 'Bob DB');

    expectError(await alice.addDep(a, bobs), 404, 'NOT_FOUND');
    expect(await storedDependsOn(a)).toEqual([]);
  });

  test('S25. dependsOnId invalid or missing -> 400 VALIDATION_ERROR', async () => {
    const a = await make(alice, 'A');

    const invalid = await alice.addDep(a, 'nope');
    expectError(invalid, 400, 'VALIDATION_ERROR');
    expect(detailFields(invalid)).toEqual(['dependsOnId']);

    const missing = await alice.addDep(a, undefined);
    expectError(missing, 400, 'VALIDATION_ERROR');
    expect(detailFields(missing)).toEqual(['dependsOnId']);
  });

  test('S26. dependsOnId valid but unknown -> 404 NOT_FOUND', async () => {
    const a = await make(alice, 'A');
    expectError(await alice.addDep(a, newId()), 404, 'NOT_FOUND');
  });

  test('S27. remove -> 200; the target leaves dependsOn but still exists', async () => {
    const a = await make(alice, 'A');
    const b = await make(alice, 'B');
    await link(alice, a, b);

    const res = await alice.removeDep(a, b);
    expect(res.status).toBe(200);
    expect(res.body.service.dependsOn).toEqual([]);
    expect(await storedDependsOn(a)).toEqual([]);
    expect(await Service.findById(b)).not.toBeNull();
  });

  test('S28. removing a dependency that is not there -> 404 NOT_FOUND', async () => {
    const a = await make(alice, 'A');
    const b = await make(alice, 'B');
    expectError(await alice.removeDep(a, b), 404, 'NOT_FOUND');
  });
});

describe('delete cascade', () => {
  test("S29. deleting B removes B's id from every other service's dependsOn", async () => {
    const a = await make(alice, 'A');
    const b = await make(alice, 'B');
    const c = await make(alice, 'C');
    const d = await make(alice, 'D');
    await link(alice, a, b);
    await link(alice, c, b);
    await link(alice, c, d);

    expect((await alice.remove(b)).status).toBe(204);

    expect(await storedDependsOn(a)).toEqual([]);
    expect(await storedDependsOn(c)).toEqual([d]);
  });
});

describe('GET /api/services/:id/blast-radius', () => {
  test('S30. §7 Database fails -> 4 impacted, total 5, critical 3, SEV1', async () => {
    const ids = await buildDemo(alice);
    const res = await alice.blast(ids.db);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      failed: { id: ids.db, name: 'Database', criticality: 'critical' },
      impacted: [
        { id: ids.auth, name: 'Auth Service', criticality: 'critical', depth: 1 },
        { id: ids.payments, name: 'Payments', criticality: 'critical', depth: 1 },
        { id: ids.gateway, name: 'API Gateway', criticality: 'medium', depth: 2 },
        { id: ids.web, name: 'Web App', criticality: 'low', depth: 3 },
      ],
      counts: { total: 5, critical: 3 },
      severity: 'SEV1',
    });
  });

  test('S31. §7 Stripe API fails -> 3 impacted, total 4, critical 1, SEV2', async () => {
    const ids = await buildDemo(alice);
    const res = await alice.blast(ids.stripe);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      failed: { id: ids.stripe, name: 'Stripe API', criticality: 'medium' },
      impacted: [
        { id: ids.payments, name: 'Payments', criticality: 'critical', depth: 1 },
        { id: ids.gateway, name: 'API Gateway', criticality: 'medium', depth: 2 },
        { id: ids.web, name: 'Web App', criticality: 'low', depth: 3 },
      ],
      counts: { total: 4, critical: 1 },
      severity: 'SEV2',
    });
  });

  test('S32. §7 Web App fails -> nothing impacted, total 1, critical 0, SEV3', async () => {
    const ids = await buildDemo(alice);
    const res = await alice.blast(ids.web);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      failed: { id: ids.web, name: 'Web App', criticality: 'low' },
      impacted: [],
      counts: { total: 1, critical: 0 },
      severity: 'SEV3',
    });
  });

  test('S33. computed on demand: after deleting Payments, Stripe API impacts nothing', async () => {
    const ids = await buildDemo(alice);
    expect((await alice.remove(ids.payments)).status).toBe(204);

    const res = await alice.blast(ids.stripe);
    expect(res.status).toBe(200);
    expect(res.body.impacted).toEqual([]);
    expect(res.body.counts).toEqual({ total: 1, critical: 0 });
    expect(res.body.severity).toBe('SEV3');
  });

  test("S34. another user's service -> 404 NOT_FOUND", async () => {
    const ids = await buildDemo(bob);
    expectError(await alice.blast(ids.db), 404, 'NOT_FOUND');
  });
});

describe('service name length (max 60, counted after trim)', () => {
  const sixty = 'n'.repeat(60);
  const sixtyOne = 'n'.repeat(61);

  test('S35. POST: 60 chars -> 201; 61 chars -> 400 on name; padded 60 chars -> 201', async () => {
    expect((await alice.create({ name: sixty, criticality: 'low' })).status).toBe(201);

    const tooLong = await alice.create({ name: sixtyOne, criticality: 'low' });
    expectError(tooLong, 400, 'VALIDATION_ERROR');
    expect(detailFields(tooLong)).toEqual(['name']);
    expect(await Service.countDocuments({ name: sixtyOne })).toBe(0);

    const padded = await alice.create({ name: `  ${'p'.repeat(60)}  `, criticality: 'low' });
    expect(padded.status).toBe(201);
    expect(padded.body.service.name).toBe('p'.repeat(60));
  });

  test('S36. PUT: 61 chars -> 400 on name, stored name unchanged; 60 chars -> 200', async () => {
    const id = await make(alice, 'API');

    const tooLong = await alice.update(id, { name: sixtyOne });
    expectError(tooLong, 400, 'VALIDATION_ERROR');
    expect(detailFields(tooLong)).toEqual(['name']);
    expect((await Service.findById(id).lean()).name).toBe('API');

    const ok = await alice.update(id, { name: sixty });
    expect(ok.status).toBe(200);
    expect(ok.body.service.name).toBe(sixty);
  });

  test('S37. the schema also rejects 61 chars (service layer, no route)', async () => {
    const err = await serviceService
      .createService(alice.userId, { name: sixtyOne, criticality: 'low' })
      .catch((e) => e);

    expect(err).toBeInstanceOf(mongoose.Error.ValidationError);
    expect(Object.keys(err.errors)).toEqual(['name']);
    expect(await Service.countDocuments()).toBe(0);
  });
});

describe("a deleted user's token (requireAuth checks the user still exists)", () => {
  test('S38. GET /api/services -> 401 UNAUTHORIZED, not 200 with an empty list', async () => {
    await make(alice, 'API');
    await User.deleteOne({ _id: alice.userId });

    expectError(await alice.list(), 401, 'UNAUTHORIZED');
  });

  test('S39. POST /api/services -> 401 UNAUTHORIZED and nothing is stored', async () => {
    await User.deleteOne({ _id: alice.userId });

    const res = await alice.create({ name: 'Orphan', criticality: 'low' });
    expectError(res, 401, 'UNAUTHORIZED');
    expect(await Service.countDocuments({ name: 'Orphan' })).toBe(0);
  });
});
