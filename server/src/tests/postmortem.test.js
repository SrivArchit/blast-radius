const request = require('supertest');
const app = require('../app');
const User = require('../models/User');
const Service = require('../models/Service');
const Incident = require('../models/Incident');
const Postmortem = require('../models/Postmortem');
const incidentService = require('../services/incidentService');
const postmortemService = require('../services/postmortemService');
const db = require('./helpers/db');
const expectError = require('./helpers/expectError');
const { registerUser, buildDemoServices } = require('./helpers/demo');

beforeAll(() => db.connect([User, Service, Incident, Postmortem]));
afterEach(() => db.clear());
afterAll(() => db.close());

const T0 = new Date('2026-03-02T09:00:00.000Z');
const at = (m) => new Date(T0.getTime() + m * 60 * 1000);

async function newUser(email) {
  const user = await registerUser(app, email);
  const { auth } = user;
  return {
    ...user,
    ids: await buildDemoServices(user.userId),
    getPm: (id) => auth(request(app).get(`/api/incidents/${id}/postmortem`)),
    putPm: (id, body) => auth(request(app).put(`/api/incidents/${id}/postmortem`)).send(body),
  };
}

let alice;
let bob;

beforeEach(async () => {
  alice = await newUser('alice@example.com');
  bob = await newUser('bob@example.com');
});

// A resolved Database incident: declared at T0, one update at +10m, resolved at +85m.
async function resolvedDatabaseIncident(user) {
  const { id } = await incidentService.createIncident(
    user.userId,
    { rootServiceId: user.ids.db, title: 'Checkout down' },
    T0
  );
  await incidentService.addUpdate(user.userId, id, { message: 'Failing over' }, at(10));
  await incidentService.resolveIncident(user.userId, id, at(85));
  return id;
}

function detailFields(res) {
  return res.body.error.details.map((d) => d.field).sort();
}

describe('GET /api/incidents/:id/postmortem', () => {
  test('P1. resolved incident -> 200, summary built from stored data, empty rootCause and actionItems', async () => {
    const id = await resolvedDatabaseIncident(alice);
    const res = await alice.getPm(id);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      postmortem: {
        id: expect.any(String),
        incident: id,
        summary:
          'Checkout down (SEV1). Root service: Database (critical). Duration: 1h 25m ' +
          '(2 Mar 2026, 09:00 to 10:25 UTC). Impacted services: 4 ' +
          '(2 critical): Auth Service, Payments, API Gateway, Web App. Timeline: 3 entries.',
        rootCause: '',
        actionItems: [],
        generatedAt: expect.any(String),
        updatedAt: expect.any(String),
      },
    });
    expect(res.body.postmortem.updatedAt).toBe(res.body.postmortem.generatedAt);
  });

  test('P2. two GETs return the same postmortem; one document stored', async () => {
    const id = await resolvedDatabaseIncident(alice);
    const first = await alice.getPm(id);
    const second = await alice.getPm(id);

    expect(second.status).toBe(200);
    expect(second.body.postmortem.id).toBe(first.body.postmortem.id);
    expect(second.body).toEqual(first.body); // same generatedAt, summary, everything
    expect(await Postmortem.countDocuments()).toBe(1);
  });

  test('P3. open or investigating incident -> 409 INVALID_STATE; nothing stored', async () => {
    const open = await incidentService.createIncident(alice.userId, { rootServiceId: alice.ids.db, title: 'Open' });
    const inv = await incidentService.createIncident(alice.userId, { rootServiceId: alice.ids.web, title: 'Inv' });
    await incidentService.setStatus(alice.userId, inv.id, { status: 'investigating' });

    expectError(await alice.getPm(open.id), 409, 'INVALID_STATE');
    expectError(await alice.getPm(inv.id), 409, 'INVALID_STATE');
    expect(await Postmortem.countDocuments()).toBe(0);
  });
});

describe('PUT /api/incidents/:id/postmortem', () => {
  test('P4. unresolved incident -> 409 INVALID_STATE; nothing stored', async () => {
    const open = await incidentService.createIncident(alice.userId, { rootServiceId: alice.ids.db, title: 'Open' });
    expectError(await alice.putPm(open.id, { rootCause: 'x' }), 409, 'INVALID_STATE');
    expect(await Postmortem.countDocuments()).toBe(0);
  });

  test('P5. PUT before any GET creates the postmortem and applies the edit', async () => {
    const id = await resolvedDatabaseIncident(alice);
    const res = await alice.putPm(id, { rootCause: 'Disk full' });

    expect(res.status).toBe(200);
    expect(res.body.postmortem.rootCause).toBe('Disk full');
    expect(res.body.postmortem.summary).toMatch(/^Checkout down \(SEV1\)\./);
    expect(await Postmortem.countDocuments()).toBe(1);
  });

  test('P6. PUT edits the whitelisted fields only; generatedAt kept, updatedAt advances; GET returns the edit', async () => {
    const id = await resolvedDatabaseIncident(alice);
    const generated = await postmortemService.getOrCreatePostmortem(alice.userId, id, at(90));

    const res = await alice.putPm(id, {
      summary: 'Edited summary',
      rootCause: '  Connection pool too small  ',
      actionItems: [
        { text: '  Raise pool size  ', done: true, owner: 'ops', _id: 'x' },
        { text: 'Add an alert' },
      ],
      incident: bob.userId,
      generatedAt: '2000-01-01T00:00:00.000Z',
      _id: 'nope',
    });

    expect(res.status).toBe(200);
    const pm = res.body.postmortem;
    expect(pm).toMatchObject({
      id: generated.id,
      incident: id,
      summary: 'Edited summary',
      rootCause: 'Connection pool too small',
      actionItems: [
        { text: 'Raise pool size', done: true },
        { text: 'Add an alert', done: false },
      ],
      generatedAt: generated.generatedAt.toISOString(),
    });
    expect(new Date(pm.updatedAt).getTime()).toBeGreaterThan(generated.generatedAt.getTime());

    const stored = await Postmortem.findById(generated.id).lean();
    expect(stored.actionItems).toEqual([
      { text: 'Raise pool size', done: true },
      { text: 'Add an alert', done: false },
    ]);

    const again = await alice.getPm(id);
    expect(again.body).toEqual(res.body); // not regenerated
  });

  test('P7. invalid bodies -> 400 VALIDATION_ERROR; stored postmortem unchanged', async () => {
    const id = await resolvedDatabaseIncident(alice);
    await alice.getPm(id);
    const before = await Postmortem.findOne().lean();

    const empty = await alice.putPm(id, {});
    expectError(empty, 400, 'VALIDATION_ERROR');
    expect(detailFields(empty)).toEqual(['body']);

    const cases = [
      [{ actionItems: 'not an array' }, 'actionItems'],
      [{ actionItems: [{ done: true }] }, 'actionItems[0].text'],
      [{ actionItems: [{ text: 'ok', done: 'yes' }] }, 'actionItems[0].done'],
      [{ rootCause: 42 }, 'rootCause'],
    ];
    for (const [body, field] of cases) {
      const res = await alice.putPm(id, body);
      expectError(res, 400, 'VALIDATION_ERROR');
      expect(detailFields(res)).toContain(field);
    }

    expect(await Postmortem.findOne().lean()).toEqual(before);
  });
});

describe('summary, ownership and ids', () => {
  test('P8. nothing impacted, 45 minutes -> "Duration: 45m" and "Impacted services: none."', async () => {
    const { id } = await incidentService.createIncident(
      alice.userId,
      { rootServiceId: alice.ids.web, title: 'Bad deploy' },
      T0
    );
    await incidentService.resolveIncident(alice.userId, id, at(45));

    const res = await alice.getPm(id);
    expect(res.status).toBe(200);
    expect(res.body.postmortem.summary).toBe(
      'Bad deploy (SEV3). Root service: Web App (low). Duration: 45m ' +
        '(2 Mar 2026, 09:00 to 09:45 UTC). Impacted services: none. ' +
        'Timeline: 2 entries.'
    );
  });

  test('P11. incident across midnight (UTC) -> both dates in the summary', () => {
    const summary = postmortemService.buildSummary({
      title: 'Late failover',
      severity: 'SEV3',
      rootServiceName: 'Web App',
      rootServiceCriticality: 'low',
      impactSnapshot: [],
      timeline: [{}, {}],
      startedAt: new Date('2026-12-31T23:50:00.000Z'),
      resolvedAt: new Date('2027-01-01T00:20:00.000Z'),
    });
    expect(summary).toBe(
      'Late failover (SEV3). Root service: Web App (low). Duration: 30m ' +
        '(31 Dec 2026, 23:50 UTC to 1 Jan 2027, 00:20 UTC). Impacted services: none. ' +
        'Timeline: 2 entries.'
    );
  });

  test("P9. another user's resolved incident -> 404 on GET and PUT; nothing created", async () => {
    const id = await resolvedDatabaseIncident(bob);

    expectError(await alice.getPm(id), 404, 'NOT_FOUND');
    expectError(await alice.putPm(id, { rootCause: 'x' }), 404, 'NOT_FOUND');
    expect(await Postmortem.countDocuments()).toBe(0);
  });

  test('P10. invalid :id -> 400 on GET and PUT', async () => {
    for (const res of [await alice.getPm('not-an-id'), await alice.putPm('not-an-id', { rootCause: 'x' })]) {
      expectError(res, 400, 'VALIDATION_ERROR');
      expect(detailFields(res)).toEqual(['id']);
    }
  });
});
