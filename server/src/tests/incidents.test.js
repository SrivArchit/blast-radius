const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../app');
const User = require('../models/User');
const Service = require('../models/Service');
const Incident = require('../models/Incident');
const incidentService = require('../services/incidentService');
const db = require('./helpers/db');
const expectError = require('./helpers/expectError');
const { registerUser, buildDemoServices } = require('./helpers/demo');

beforeAll(() => db.connect([User, Service, Incident]));
afterEach(() => db.clear());
afterAll(() => db.close());

// A client for one registered user, with the §7 services already built for them.
async function newUser(email) {
  const user = await registerUser(app, email);
  const { auth } = user;
  return {
    ...user,
    ids: await buildDemoServices(user.userId),
    list: () => auth(request(app).get('/api/incidents')),
    create: (body) => auth(request(app).post('/api/incidents')).send(body),
    get: (id) => auth(request(app).get(`/api/incidents/${id}`)),
    addUpdate: (id, body) => auth(request(app).post(`/api/incidents/${id}/updates`)).send(body),
    setStatus: (id, body) => auth(request(app).patch(`/api/incidents/${id}/status`)).send(body),
    resolve: (id) => auth(request(app).patch(`/api/incidents/${id}/resolve`)),
    // service-side edits, for the history test
    renameService: (id, body) => auth(request(app).put(`/api/services/${id}`)).send(body),
    removeDep: (id, depId) => auth(request(app).delete(`/api/services/${id}/dependencies/${depId}`)),
    addDep: (id, dependsOnId) =>
      auth(request(app).post(`/api/services/${id}/dependencies`)).send({ dependsOnId }),
    deleteService: (id) => auth(request(app).delete(`/api/services/${id}`)),
    blast: (id) => auth(request(app).get(`/api/services/${id}/blast-radius`)),
  };
}

let alice;
let bob;

beforeEach(async () => {
  alice = await newUser('alice@example.com');
  bob = await newUser('bob@example.com');
});

// Declares an incident through the API and returns it.
async function declare(user, rootKey, title = 'Outage') {
  const res = await user.create({ rootServiceId: user.ids[rootKey], title });
  expect(res.status).toBe(201);
  return res.body.incident;
}

function detailFields(res) {
  return res.body.error.details.map((d) => d.field).sort();
}

function newId() {
  return new mongoose.Types.ObjectId().toString();
}

const minutes = (n) => n * 60 * 1000;

describe('declare an incident', () => {
  test('I1. Database -> 201, SEV1, 4 impacted frozen in the snapshot, one created entry', async () => {
    const res = await alice.create({ rootServiceId: alice.ids.db, title: '  Checkout down  ' });
    expect(res.status).toBe(201);
    const { incident } = res.body;

    expect(incident).toEqual({
      id: expect.any(String),
      title: 'Checkout down',
      rootService: alice.ids.db,
      rootServiceName: 'Database',
      rootServiceCriticality: 'critical',
      impactSnapshot: [
        { serviceId: alice.ids.auth, name: 'Auth Service', criticality: 'critical', depth: 1 },
        { serviceId: alice.ids.payments, name: 'Payments', criticality: 'critical', depth: 1 },
        { serviceId: alice.ids.gateway, name: 'API Gateway', criticality: 'medium', depth: 2 },
        { serviceId: alice.ids.web, name: 'Web App', criticality: 'low', depth: 3 },
      ],
      severity: 'SEV1',
      status: 'open',
      startedAt: expect.any(String),
      resolvedAt: null,
      timeline: [
        { type: 'created', message: 'Declared on Database: SEV1, 4 impacted', at: incident.startedAt },
      ],
    });

    const stored = await Incident.findById(incident.id).lean();
    expect(stored.owner.toString()).toBe(alice.userId);
    expect(stored.rootServiceCriticality).toBe('critical');
    expect(stored.severity).toBe('SEV1');
    expect(stored.impactSnapshot).toHaveLength(4);
  });

  test('I2. Stripe API -> SEV2 with 3 in the snapshot; Web App -> SEV3 with none', async () => {
    const stripe = await declare(alice, 'stripe');
    expect(stripe.severity).toBe('SEV2');
    expect(stripe.rootServiceCriticality).toBe('medium');
    expect(stripe.impactSnapshot.map((s) => [s.name, s.depth])).toEqual([
      ['Payments', 1],
      ['API Gateway', 2],
      ['Web App', 3],
    ]);

    const web = await declare(alice, 'web');
    expect(web.severity).toBe('SEV3');
    expect(web.rootServiceCriticality).toBe('low');
    expect(web.impactSnapshot).toEqual([]);
    expect(web.timeline[0].message).toBe('Declared on Web App: SEV3, 0 impacted');
  });

  test('I3. body fields outside the whitelist are ignored', async () => {
    const res = await alice.create({
      rootServiceId: alice.ids.web,
      title: 'Outage',
      severity: 'SEV1',
      status: 'resolved',
      impactSnapshot: [{ serviceId: newId(), name: 'Fake', criticality: 'critical', depth: 1 }],
      rootServiceName: 'Fake',
      rootServiceCriticality: 'critical',
      owner: bob.userId,
      startedAt: '2000-01-01T00:00:00.000Z',
      timeline: [],
    });

    expect(res.status).toBe(201);
    expect(res.body.incident).toMatchObject({
      rootServiceName: 'Web App',
      rootServiceCriticality: 'low',
      severity: 'SEV3',
      status: 'open',
      impactSnapshot: [],
    });
    expect(res.body.incident.startedAt).not.toBe('2000-01-01T00:00:00.000Z');
    expect(res.body.incident.timeline).toHaveLength(1);
    const stored = await Incident.findById(res.body.incident.id).lean();
    expect(stored.owner.toString()).toBe(alice.userId);
  });

  test('I4. invalid body -> 400 VALIDATION_ERROR; nothing stored', async () => {
    const blank = await alice.create({ rootServiceId: 'nope', title: '   ' });
    expectError(blank, 400, 'VALIDATION_ERROR');
    expect(detailFields(blank)).toEqual(['rootServiceId', 'title']);

    const missing = await alice.create({});
    expectError(missing, 400, 'VALIDATION_ERROR');
    expect(detailFields(missing)).toEqual(['rootServiceId', 'title']);

    const long = await alice.create({ rootServiceId: alice.ids.db, title: 't'.repeat(121) });
    expectError(long, 400, 'VALIDATION_ERROR');
    expect(detailFields(long)).toEqual(['title']);

    expect(await Incident.countDocuments()).toBe(0);
  });

  test("I5. another user's service or an unknown service -> 404; nothing stored", async () => {
    expectError(await alice.create({ rootServiceId: bob.ids.db, title: 'x' }), 404, 'NOT_FOUND');
    expectError(await alice.create({ rootServiceId: newId(), title: 'x' }), 404, 'NOT_FOUND');
    expect(await Incident.countDocuments()).toBe(0);
  });

  test("I6. GET lists only the caller's incidents, newest first; GET :id returns one", async () => {
    const t0 = new Date('2026-03-01T09:00:00.000Z');
    const older = await incidentService.createIncident(alice.userId, { rootServiceId: alice.ids.db, title: 'Older' }, t0);
    const newer = await incidentService.createIncident(
      alice.userId,
      { rootServiceId: alice.ids.stripe, title: 'Newer' },
      new Date(t0.getTime() + minutes(60))
    );
    await declare(bob, 'db', 'Bob only');

    const list = await alice.list();
    expect(list.status).toBe(200);
    expect(list.body.incidents.map((i) => i.title)).toEqual(['Newer', 'Older']);

    const one = await alice.get(older.id);
    expect(one.status).toBe(200);
    // The service returns Dates; the API sends them as ISO strings.
    expect(one.body).toEqual({ incident: JSON.parse(JSON.stringify(older)) });
    expect(newer.id).not.toBe(older.id);
  });
});

describe('history', () => {
  test('I7. renaming, re-rating, re-wiring and deleting services leaves the incident unchanged', async () => {
    const incident = await declare(alice, 'db', 'Checkout down');
    const storedBefore = await Incident.findById(incident.id).lean();
    const { ids } = alice;

    expect((await alice.renameService(ids.db, { name: 'Primary DB' })).status).toBe(200);
    expect((await alice.renameService(ids.auth, { criticality: 'low' })).status).toBe(200);
    expect((await alice.removeDep(ids.payments, ids.db)).status).toBe(200);
    expect((await alice.addDep(ids.web, ids.stripe)).status).toBe(200);
    expect((await alice.deleteService(ids.auth)).status).toBe(204);
    expect((await alice.deleteService(ids.db)).status).toBe(204);

    const after = await alice.get(incident.id);
    expect(after.status).toBe(200);
    expect(after.body.incident).toEqual(incident);
    expect(await Incident.findById(incident.id).lean()).toEqual(storedBefore);

    // Sanity: the live graph did change. Web App now depends on Stripe API directly.
    const live = await alice.blast(ids.stripe);
    expect(live.body.impacted.find((s) => s.name === 'Web App').depth).toBe(1);
  });
});

describe('lifecycle', () => {
  test('I8. create -> investigating -> update -> open -> resolve, through the API', async () => {
    const { id } = await declare(alice, 'db');

    const s1 = await alice.setStatus(id, { status: 'investigating' });
    expect(s1.status).toBe(200);
    expect(s1.body.incident.status).toBe('investigating');

    const u = await alice.addUpdate(id, { message: '  Rolled back the deploy  ' });
    expect(u.status).toBe(201);

    expect((await alice.setStatus(id, { status: 'open' })).status).toBe(200);

    const r = await alice.resolve(id);
    expect(r.status).toBe(200);
    const { incident } = r.body;
    expect(incident.status).toBe('resolved');
    expect(incident.resolvedAt).toEqual(expect.any(String));
    expect(incident.timeline.map((t) => [t.type, t.message])).toEqual([
      ['created', 'Declared on Database: SEV1, 4 impacted'],
      ['status_change', 'Status changed from open to investigating'],
      ['update', 'Rolled back the deploy'],
      ['status_change', 'Status changed from investigating to open'],
      ['resolved', 'Incident resolved'],
    ]);
    expect(incident.timeline.at(-1).at).toBe(incident.resolvedAt);
  });

  test('I9. `now` through the service sets startedAt, resolvedAt and every timeline time', async () => {
    const t0 = new Date('2026-03-02T09:00:00.000Z');
    const at = (m) => new Date(t0.getTime() + minutes(m));
    const created = await incidentService.createIncident(
      alice.userId,
      { rootServiceId: alice.ids.db, title: 'Backdated' },
      t0
    );
    await incidentService.setStatus(alice.userId, created.id, { status: 'investigating' }, at(5));
    await incidentService.addUpdate(alice.userId, created.id, { message: 'Found it' }, at(10));
    const resolved = await incidentService.resolveIncident(alice.userId, created.id, at(60));

    expect(resolved.startedAt).toEqual(t0);
    expect(resolved.resolvedAt).toEqual(at(60));
    expect(resolved.timeline.map((t) => [t.type, t.at])).toEqual([
      ['created', t0],
      ['status_change', at(5)],
      ['update', at(10)],
      ['resolved', at(60)],
    ]);
  });

  test('I10. PATCH status: resolved, closed or missing -> 400; same status -> 200, no new entry', async () => {
    const { id } = await declare(alice, 'db');

    for (const body of [{ status: 'resolved' }, { status: 'closed' }, {}]) {
      const res = await alice.setStatus(id, body);
      expectError(res, 400, 'VALIDATION_ERROR');
      expect(detailFields(res)).toEqual(['status']);
    }

    const same = await alice.setStatus(id, { status: 'open' });
    expect(same.status).toBe(200);
    expect(same.body.incident.status).toBe('open');
    expect(same.body.incident.timeline).toHaveLength(1);
    expect((await Incident.findById(id).lean()).timeline).toHaveLength(1);
  });

  test('I11. POST update: blank, missing or too long -> 400; type and at in the body ignored', async () => {
    const { id } = await declare(alice, 'db');

    for (const body of [{ message: '   ' }, {}, { message: 'm'.repeat(1001) }]) {
      const res = await alice.addUpdate(id, body);
      expectError(res, 400, 'VALIDATION_ERROR');
      expect(detailFields(res)).toEqual(['message']);
    }

    const res = await alice.addUpdate(id, {
      message: 'Hello',
      type: 'resolved',
      at: '2000-01-01T00:00:00.000Z',
    });
    expect(res.status).toBe(201);
    const entry = res.body.incident.timeline.at(-1);
    expect(entry.type).toBe('update');
    expect(entry.at).not.toBe('2000-01-01T00:00:00.000Z');
    expect(res.body.incident.status).toBe('open');
  });

  test('I12. every change to a resolved incident -> 409 INVALID_STATE; nothing changes', async () => {
    const { id } = await declare(alice, 'db');
    expect((await alice.resolve(id)).status).toBe(200);
    const before = await Incident.findById(id).lean();

    const attempts = [
      alice.setStatus(id, { status: 'open' }),
      alice.setStatus(id, { status: 'investigating' }),
      alice.resolve(id),
      alice.addUpdate(id, { message: 'Too late' }),
    ];
    for (const res of await Promise.all(attempts)) expectError(res, 409, 'INVALID_STATE');

    expect(await Incident.findById(id).lean()).toEqual(before);
  });
});

describe('auth, ownership and ids', () => {
  test("I13. another user's incident -> 404 on every route; their document is unchanged", async () => {
    const { id } = await declare(bob, 'db');
    const before = await Incident.findById(id).lean();

    const attempts = [
      alice.get(id),
      alice.addUpdate(id, { message: 'x' }),
      alice.setStatus(id, { status: 'investigating' }),
      alice.resolve(id),
    ];
    for (const res of await Promise.all(attempts)) expectError(res, 404, 'NOT_FOUND');

    expect(await Incident.findById(id).lean()).toEqual(before);
  });

  test('I14. invalid :id -> 400 on every :id route; valid but unknown id -> 404', async () => {
    const calls = (id) => [
      alice.get(id),
      alice.addUpdate(id, { message: 'x' }),
      alice.setStatus(id, { status: 'investigating' }),
      alice.resolve(id),
    ];

    for (const res of await Promise.all(calls('not-an-id'))) {
      expectError(res, 400, 'VALIDATION_ERROR');
      expect(detailFields(res)).toEqual(['id']);
    }
    for (const res of await Promise.all(calls(newId()))) expectError(res, 404, 'NOT_FOUND');
  });

  test('I15. no token -> 401 UNAUTHORIZED', async () => {
    expectError(await request(app).get('/api/incidents'), 401, 'UNAUTHORIZED');
  });
});
