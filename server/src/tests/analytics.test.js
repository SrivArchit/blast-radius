const request = require('supertest');
const app = require('../app');
const User = require('../models/User');
const Service = require('../models/Service');
const Incident = require('../models/Incident');
const incidentService = require('../services/incidentService');
const { weekStartUTC, summarize } = require('../services/analyticsService');
const db = require('./helpers/db');
const expectError = require('./helpers/expectError');
const { registerUser, buildDemoServices } = require('./helpers/demo');

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;

const EMPTY = {
  mttrMinutes: null,
  mostFragileService: null,
  incidentsPerWeek: [],
  totals: { open: 0, investigating: 0, resolved: 0 },
};

// A plain incident record, as summarize() receives it from the database.
function rec(rootServiceName, status, startedAt, durationMin) {
  const start = new Date(startedAt);
  return {
    rootServiceName,
    status,
    startedAt: start,
    resolvedAt: status === 'resolved' ? new Date(start.getTime() + durationMin * MIN) : null,
  };
}

describe('pure rules (no database, fixed now)', () => {
  test('A1. weekStartUTC: Monday start, Sunday end, mid-week, across a year boundary', () => {
    expect(weekStartUTC(new Date('2026-03-02T00:00:00.000Z'))).toBe('2026-03-02'); // Monday 00:00
    expect(weekStartUTC(new Date('2026-03-08T23:59:59.999Z'))).toBe('2026-03-02'); // Sunday, last ms
    expect(weekStartUTC(new Date('2026-03-09T00:00:00.000Z'))).toBe('2026-03-09'); // next Monday
    expect(weekStartUTC(new Date('2026-03-04T15:30:00.000Z'))).toBe('2026-03-02'); // Wednesday
    expect(weekStartUTC(new Date('2026-01-01T12:00:00.000Z'))).toBe('2025-12-29'); // Thursday
  });

  test('A2. no incidents -> nulls, no weeks, zero totals', () => {
    expect(summarize([], new Date('2026-03-25T12:00:00.000Z'))).toEqual(EMPTY);
  });

  test('A3. MTTR, most fragile, zero-filled weeks through now, totals', () => {
    const incidents = [
      rec('Database', 'resolved', '2026-03-03T09:00:00.000Z', 30), // week of 03-02
      // week of 03-09: none
      rec('Database', 'resolved', '2026-03-16T09:00:00.000Z', 60), // week of 03-16
      rec('Stripe API', 'resolved', '2026-03-22T23:00:00.000Z', 90), // Sunday -> week of 03-16
      rec('Database', 'open', '2026-03-23T00:00:00.000Z'), // Monday -> week of 03-23
      rec('Payments', 'investigating', '2026-03-25T10:00:00.000Z'), // week of 03-23
    ];
    const now = new Date('2026-03-31T08:00:00.000Z'); // Tuesday, week of 03-30

    expect(summarize(incidents, now)).toEqual({
      mttrMinutes: 60, // (30 + 60 + 90) / 3
      mostFragileService: { name: 'Database', count: 3 }, // open incidents count too
      incidentsPerWeek: [
        { weekStart: '2026-03-02', count: 1 },
        { weekStart: '2026-03-09', count: 0 }, // empty week kept
        { weekStart: '2026-03-16', count: 2 },
        { weekStart: '2026-03-23', count: 2 },
        { weekStart: '2026-03-30', count: 0 }, // runs to now's week
      ],
      totals: { open: 1, investigating: 1, resolved: 3 },
    });
  });

  test('A4. MTTR rounds to whole minutes; ties go A->Z; only open -> MTTR null', () => {
    const now = new Date('2026-03-10T00:00:00.000Z');
    const tied = [
      rec('Zeta', 'resolved', '2026-03-03T09:00:00.000Z', 10),
      rec('Zeta', 'resolved', '2026-03-03T10:00:00.000Z', 15),
      rec('Alpha', 'open', '2026-03-03T11:00:00.000Z'),
      rec('Alpha', 'open', '2026-03-03T12:00:00.000Z'),
    ];
    const result = summarize(tied, now);
    expect(result.mttrMinutes).toBe(13); // 12.5 -> 13
    expect(result.mostFragileService).toEqual({ name: 'Alpha', count: 2 });

    const onlyOpen = summarize([rec('Database', 'open', '2026-03-03T09:00:00.000Z')], now);
    expect(onlyOpen.mttrMinutes).toBeNull();
    expect(onlyOpen.mostFragileService).toEqual({ name: 'Database', count: 1 });
  });
});

describe('GET /api/analytics/summary', () => {
  beforeAll(() => db.connect([User, Service, Incident]));
  afterEach(() => db.clear());
  afterAll(() => db.close());

  let alice;
  let bob;
  const get = (user) => user.auth(request(app).get('/api/analytics/summary'));

  beforeEach(async () => {
    alice = await registerUser(app, 'alice@example.com');
    alice.ids = await buildDemoServices(alice.userId);
    bob = await registerUser(app, 'bob@example.com');
  });

  // Declares an incident `startedAgoMin` minutes ago; resolves it `durationMin` later
  // (or leaves it open / sets investigating). Uses `now`, as the seed does.
  async function incident(rootKey, startedAgoMin, { durationMin, investigating } = {}) {
    const start = new Date(Date.now() - startedAgoMin * MIN);
    const { id } = await incidentService.createIncident(
      alice.userId,
      { rootServiceId: alice.ids[rootKey], title: rootKey },
      start
    );
    if (investigating) {
      await incidentService.setStatus(alice.userId, id, { status: 'investigating' }, start);
    }
    if (durationMin !== undefined) {
      await incidentService.resolveIncident(alice.userId, id, new Date(start.getTime() + durationMin * MIN));
    }
  }

  test('A5. no incidents -> 200 with mttrMinutes null and mostFragileService null', async () => {
    const res = await get(alice);
    expect(res.status).toBe(200);
    expect(res.body).toEqual(EMPTY);
  });

  test('A6. incidents -> MTTR, most fragile, totals; weeks are ascending Mondays ending this week', async () => {
    await incident('db', 3 * DAY / MIN, { durationMin: 60 });
    await incident('db', 10 * DAY / MIN, { durationMin: 120 });
    await incident('stripe', 17 * DAY / MIN, { durationMin: 30 });
    await incident('payments', 60);
    await incident('web', 120, { investigating: true });

    const res = await get(alice);
    expect(res.status).toBe(200);
    const { mttrMinutes, mostFragileService, incidentsPerWeek, totals } = res.body;

    expect(mttrMinutes).toBe(70); // (60 + 120 + 30) / 3
    expect(mostFragileService).toEqual({ name: 'Database', count: 2 });
    expect(totals).toEqual({ open: 1, investigating: 1, resolved: 3 });

    const starts = incidentsPerWeek.map((w) => w.weekStart);
    expect(starts).toEqual([...starts].sort());
    for (const s of starts) expect(new Date(`${s}T00:00:00.000Z`).getUTCDay()).toBe(1); // Monday
    expect(incidentsPerWeek.reduce((sum, w) => sum + w.count, 0)).toBe(5);
    expect(starts.at(-1)).toBe(weekStartUTC(new Date()));
  });

  test("A7. only the caller's incidents count", async () => {
    await incident('db', 60, { durationMin: 30 });

    expect((await get(alice)).body.totals.resolved).toBe(1);
    expect((await get(bob)).body).toEqual(EMPTY);
  });

  test('A8. no token -> 401 UNAUTHORIZED', async () => {
    expectError(await request(app).get('/api/analytics/summary'), 401, 'UNAUTHORIZED');
  });
});
