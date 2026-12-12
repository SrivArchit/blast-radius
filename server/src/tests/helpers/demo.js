// Shared setup for the Phase 3 test files (incidents, postmortem, analytics).
const request = require('supertest');
const serviceService = require('../../services/serviceService');

// Registers a user through the API. auth(req) adds that user's Bearer token to a supertest request.
async function registerUser(app, email) {
  const res = await request(app).post('/api/auth/register').send({ email, password: 'password123' });
  if (res.status !== 201) throw new Error(`register ${email} failed: ${res.status}`);
  const { token } = res.body;
  return {
    userId: res.body.user.id,
    token,
    auth: (req) => req.set('Authorization', `Bearer ${token}`),
  };
}

// The §7 demo architecture for one owner, built through the service layer so every edge
// passes the same rules as the API. Returns the ids by key.
async function buildDemoServices(ownerId) {
  const specs = {
    web: ['Web App', 'low'],
    gateway: ['API Gateway', 'medium'],
    auth: ['Auth Service', 'critical'],
    payments: ['Payments', 'critical'],
    db: ['Database', 'critical'],
    stripe: ['Stripe API', 'medium'],
  };
  const ids = {};
  for (const [key, [name, criticality]] of Object.entries(specs)) {
    ids[key] = (await serviceService.createService(ownerId, { name, criticality })).id;
  }
  const edges = [
    ['web', 'gateway'],
    ['gateway', 'auth'],
    ['gateway', 'payments'],
    ['auth', 'db'],
    ['payments', 'db'],
    ['payments', 'stripe'],
  ];
  for (const [from, to] of edges) {
    await serviceService.addDependency(ownerId, ids[from], ids[to]);
  }
  return ids;
}

module.exports = { registerUser, buildDemoServices };
