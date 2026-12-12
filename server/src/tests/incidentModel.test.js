// Model-level tests for Incident and Postmortem, straight against the in-memory DB
// (no API). They pin down what Mongoose's `immutable: true` actually enforces.
const mongoose = require('mongoose');
const Incident = require('../models/Incident');
const Postmortem = require('../models/Postmortem');
const db = require('./helpers/db');

beforeAll(() => db.connect([Incident, Postmortem]));
afterEach(() => db.clear());
afterAll(() => db.close());

const oid = () => new mongoose.Types.ObjectId();
const T0 = new Date('2026-03-02T09:00:00.000Z');

function validIncident(overrides = {}) {
  return {
    owner: oid(),
    title: 'Checkout down',
    rootService: oid(),
    rootServiceName: 'Database',
    rootServiceCriticality: 'critical',
    impactSnapshot: [
      { serviceId: oid(), name: 'Auth Service', criticality: 'critical', depth: 1 },
      { serviceId: oid(), name: 'Web App', criticality: 'low', depth: 3 },
    ],
    severity: 'SEV1',
    startedAt: T0,
    timeline: [{ type: 'created', message: 'Declared', at: T0 }],
    ...overrides,
  };
}

// The six fields C6 (+ rootServiceCriticality) makes immutable.
const IMMUTABLE = [
  'owner',
  'rootServiceName',
  'rootServiceCriticality',
  'impactSnapshot',
  'severity',
  'startedAt',
];

function pickImmutable(doc) {
  return Object.fromEntries(IMMUTABLE.map((k) => [k, doc[k]]));
}

const CHANGES = {
  owner: oid(),
  rootServiceName: 'Renamed',
  rootServiceCriticality: 'low',
  impactSnapshot: [],
  severity: 'SEV3',
  startedAt: new Date('2020-01-01T00:00:00.000Z'),
};

test('M1. a valid incident saves; status open, resolvedAt null, rootService may be null', async () => {
  const saved = await Incident.create(validIncident({ rootService: null }));
  const stored = await Incident.findById(saved._id).lean();

  expect(stored.status).toBe('open');
  expect(stored.resolvedAt).toBeNull();
  expect(stored.rootService).toBeNull();
  expect(stored.rootServiceCriticality).toBe('critical');
  expect(stored.impactSnapshot).toHaveLength(2);
});

test('M2. assigning the six immutable fields on a saved incident, then save() -> unchanged', async () => {
  const created = await Incident.create(validIncident());
  const before = pickImmutable(await Incident.findById(created._id).lean());

  const doc = await Incident.findById(created._id);
  for (const [key, value] of Object.entries(CHANGES)) doc[key] = value;
  doc.title = 'Still editable'; // a mutable field in the same save goes through
  await doc.save();

  const after = await Incident.findById(created._id).lean();
  expect(pickImmutable(after)).toEqual(before);
  expect(after.title).toBe('Still editable');
});

test('M3. editing an element of impactSnapshot, then save() -> unchanged', async () => {
  const created = await Incident.create(validIncident());
  const before = (await Incident.findById(created._id).lean()).impactSnapshot;

  const doc = await Incident.findById(created._id);
  doc.impactSnapshot[0].name = 'X';
  doc.impactSnapshot[0].depth = 9;
  await doc.save();

  expect((await Incident.findById(created._id).lean()).impactSnapshot).toEqual(before);
});

test('M4. findOneAndUpdate with $set on the six immutable fields -> unchanged', async () => {
  const created = await Incident.create(validIncident());
  const before = pickImmutable(await Incident.findById(created._id).lean());

  await Incident.findOneAndUpdate({ _id: created._id }, { $set: { ...CHANGES, title: 'Edited' } });

  const after = await Incident.findById(created._id).lean();
  expect(pickImmutable(after)).toEqual(before);
  expect(after.title).toBe('Edited');
});

test('M5. a second postmortem for the same incident -> duplicate key 11000', async () => {
  const incident = oid();
  const fields = { incident, summary: 's', generatedAt: T0, updatedAt: T0 };
  await Postmortem.create(fields);

  const err = await Postmortem.create(fields).catch((e) => e);
  expect(err.code).toBe(11000);
  expect(await Postmortem.countDocuments()).toBe(1);
});

test('M6. bad enums (severity, status, timeline type) -> ValidationError on those paths', async () => {
  const err = await Incident.create(
    validIncident({
      severity: 'SEV4',
      status: 'closed',
      timeline: [{ type: 'other', message: 'x', at: T0 }],
    })
  ).catch((e) => e);

  expect(err).toBeInstanceOf(mongoose.Error.ValidationError);
  expect(Object.keys(err.errors).sort()).toEqual(['severity', 'status', 'timeline.0.type']);
  expect(await Incident.countDocuments()).toBe(0);
});
