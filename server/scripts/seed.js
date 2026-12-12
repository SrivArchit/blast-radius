// npm run seed — recreates the demo user and the §7 demo architecture (C7).
// Idempotent: deletes the demo user and that user's postmortems, incidents and services
// first, then rebuilds them. Touches nothing that belongs to any other user.
const path = require('path');

// Load server/.env by absolute path, as server.js does.
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const mongoose = require('mongoose');
const { loadConfig } = require('../src/utils/config');
const User = require('../src/models/User');
const Service = require('../src/models/Service');
const Incident = require('../src/models/Incident');
const Postmortem = require('../src/models/Postmortem');
const authService = require('../src/services/authService');
const serviceService = require('../src/services/serviceService');
const incidentService = require('../src/services/incidentService');

const DEMO_EMAIL = 'demo@blastradius.dev';
const DEMO_PASSWORD = 'demo12345';

// §7, laid out top-down (y grows downward, as in React Flow): each service sits
// above the services it depends on. Web App at the top; Database and Stripe API at the bottom.
const SERVICES = [
  { name: 'Web App', criticality: 'low', position: { x: 250, y: 0 } },
  { name: 'API Gateway', criticality: 'medium', position: { x: 250, y: 150 } },
  { name: 'Auth Service', criticality: 'critical', position: { x: 100, y: 300 } },
  { name: 'Payments', criticality: 'critical', position: { x: 400, y: 300 } },
  { name: 'Database', criticality: 'critical', position: { x: 100, y: 450 } },
  { name: 'Stripe API', criticality: 'medium', position: { x: 400, y: 450 } },
];

// [service, dependsOn]: "Web App dependsOn API Gateway", ...
const DEPENDENCIES = [
  ['Web App', 'API Gateway'],
  ['API Gateway', 'Auth Service'],
  ['API Gateway', 'Payments'],
  ['Auth Service', 'Database'],
  ['Payments', 'Database'],
  ['Payments', 'Stripe API'],
];

// Incidents over the last three weeks, so the analytics have something to show:
// 4 resolved + 1 open; Database is the root twice (most fragile service).
// `start(now)` gives the start time; each step is [kind, minutes after start, text].
// Severity and impact are computed from the graph above, never written here.
const daysAgoAt = (days, hourUTC) => (now) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - days, hourUTC));
const hoursAgo = (hours) => (now) => new Date(now.getTime() - hours * 60 * 60 * 1000);

const INCIDENTS = [
  {
    title: 'Database primary down',
    root: 'Database',
    start: daysAgoAt(19, 9),
    steps: [
      ['status', 5, 'investigating'],
      ['update', 20, 'Primary unreachable; failing over to the replica'],
      ['resolve', 95],
    ],
  },
  {
    title: 'Stripe API timeouts',
    root: 'Stripe API',
    start: daysAgoAt(12, 14),
    steps: [
      ['update', 10, 'Stripe status page reports degraded API; retries enabled'],
      ['resolve', 40],
    ],
  },
  {
    title: 'Database connection pool exhausted',
    root: 'Database',
    start: daysAgoAt(7, 11),
    steps: [
      ['status', 5, 'investigating'],
      ['resolve', 60],
    ],
  },
  {
    title: 'Web App bad deploy',
    root: 'Web App',
    start: daysAgoAt(3, 16),
    steps: [['resolve', 25]],
  },
  {
    title: 'Payments latency spike',
    root: 'Payments',
    start: hoursAgo(2),
    steps: [['update', 15, 'p99 latency at 4 s; checking the Stripe client']],
  },
];

// Created through incidentService with `now`, so the backdated incidents go through the
// same code (and the same immutability rules) as the API.
async function seedIncidents(owner, idByName, runAt) {
  for (const spec of INCIDENTS) {
    const startedAt = spec.start(runAt);
    const at = (minutes) => new Date(startedAt.getTime() + minutes * 60 * 1000);
    const { id } = await incidentService.createIncident(
      owner,
      { rootServiceId: idByName[spec.root], title: spec.title },
      startedAt
    );
    for (const [kind, minutes, text] of spec.steps) {
      if (kind === 'status') await incidentService.setStatus(owner, id, { status: text }, at(minutes));
      if (kind === 'update') await incidentService.addUpdate(owner, id, { message: text }, at(minutes));
      if (kind === 'resolve') await incidentService.resolveIncident(owner, id, at(minutes));
    }
  }
  const resolved = INCIDENTS.filter((s) => s.steps.some(([kind]) => kind === 'resolve')).length;
  console.log(
    `[seed] Created ${INCIDENTS.length} incidents (${resolved} resolved, ${INCIDENTS.length - resolved} open)`
  );
}

async function seed() {
  const config = loadConfig();
  await mongoose.connect(config.mongodbUri);
  console.log(`[seed] Connected (host: ${mongoose.connection.host})`);
  // Make sure the unique indexes exist.
  await Promise.all([User.init(), Service.init(), Incident.init(), Postmortem.init()]);

  const existing = await User.findOne({ email: DEMO_EMAIL });
  if (existing) {
    // Postmortems have no owner field, so they are found through the user's incidents.
    // Order: postmortems -> incidents -> services -> user, so nothing is left pointing at
    // a deleted parent if the run stops half-way.
    const incidentIds = await Incident.find({ owner: existing._id }).distinct('_id');
    const postmortems = await Postmortem.deleteMany({ incident: { $in: incidentIds } });
    const incidents = await Incident.deleteMany({ owner: existing._id });
    const services = await Service.deleteMany({ owner: existing._id });
    await User.deleteOne({ _id: existing._id });
    console.log(
      `[seed] Removed the previous demo user, ${services.deletedCount} service(s), ` +
        `${incidents.deletedCount} incident(s) and ${postmortems.deletedCount} postmortem(s)`
    );
  }

  const { user } = await authService.register(DEMO_EMAIL, DEMO_PASSWORD);

  // Created through the service layer, so the seed obeys the same rules as the API.
  const idByName = {};
  for (const s of SERVICES) {
    const created = await serviceService.createService(user.id, s);
    idByName[s.name] = created.id;
  }
  for (const [from, to] of DEPENDENCIES) {
    await serviceService.addDependency(user.id, idByName[from], idByName[to]);
  }

  console.log(
    `[seed] Created ${SERVICES.length} services and ${DEPENDENCIES.length} dependencies`
  );
  await seedIncidents(user.id, idByName, new Date());
  console.log(`[seed] Demo login: ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
}

seed()
  .then(() => mongoose.disconnect())
  .catch(async (err) => {
    console.error(`[seed] Failed: ${err.message}`);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  });
