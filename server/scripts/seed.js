// npm run seed — recreates the demo user and the §7 demo architecture (C7).
// Idempotent: deletes the demo user and that user's services first, then rebuilds them.
// Touches nothing that belongs to any other user. Incidents are added in Phase 3.
const path = require('path');

// Load server/.env by absolute path, as server.js does.
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const mongoose = require('mongoose');
const { loadConfig } = require('../src/utils/config');
const User = require('../src/models/User');
const Service = require('../src/models/Service');
const authService = require('../src/services/authService');
const serviceService = require('../src/services/serviceService');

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

async function seed() {
  const config = loadConfig();
  await mongoose.connect(config.mongodbUri);
  console.log(`[seed] Connected (host: ${mongoose.connection.host})`);
  await Promise.all([User.init(), Service.init()]); // make sure the unique indexes exist

  const existing = await User.findOne({ email: DEMO_EMAIL });
  if (existing) {
    const { deletedCount } = await Service.deleteMany({ owner: existing._id });
    await User.deleteOne({ _id: existing._id });
    console.log(`[seed] Removed the previous demo user and ${deletedCount} service(s)`);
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
  console.log(`[seed] Demo login: ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
}

seed()
  .then(() => mongoose.disconnect())
  .catch(async (err) => {
    console.error(`[seed] Failed: ${err.message}`);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  });
