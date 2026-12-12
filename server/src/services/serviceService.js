const Service = require('../models/Service');
const AppError = require('../utils/AppError');
const { wouldCreateCycle, computeBlastRadius } = require('../utils/graph');

// Business logic for services and their dependencies. Every query is scoped to
// the owner ({ _id, owner }), so another user's service is simply "not found" (404).

function serviceNotFound() {
  return new AppError(404, 'NOT_FOUND', 'Service not found');
}

// The only service fields ever sent to a client. ObjectIds become strings.
function toPublicService(doc) {
  return {
    id: doc._id.toString(),
    name: doc.name,
    criticality: doc.criticality,
    position: { x: doc.position.x, y: doc.position.y },
    dependsOn: doc.dependsOn.map((id) => id.toString()),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

// Converts Mongoose docs into the plain objects graph.js expects (C2/C5):
// { id, name, criticality, dependsOn: [id] }, every id a string. Drops dependsOn
// ids that are not among these services (left behind if a delete cascade was cut short).
function toGraphServices(docs) {
  const ids = new Set(docs.map((d) => d._id.toString()));
  return docs.map((d) => ({
    id: d._id.toString(),
    name: d.name,
    criticality: d.criticality,
    dependsOn: d.dependsOn.map((id) => id.toString()).filter((id) => ids.has(id)),
  }));
}

async function findOwned(owner, id) {
  const service = await Service.findOne({ _id: id, owner });
  if (!service) throw serviceNotFound();
  return service;
}

// Returns the updated document, or 404 if it vanished in between (e.g. deleted).
async function updateOwned(owner, id, update) {
  const service = await Service.findOneAndUpdate({ _id: id, owner }, update, {
    returnDocument: 'after',
    runValidators: true,
  });
  if (!service) throw serviceNotFound();
  return toPublicService(service);
}

async function listServices(owner) {
  const services = await Service.find({ owner }).sort({ name: 1 });
  return services.map(toPublicService);
}

// dependsOn is not accepted here: edges are only added through addDependency,
// so every edge passes the self / duplicate / cycle rules.
async function createService(owner, { name, criticality, position }) {
  const service = await Service.create({ owner, name, criticality, position });
  return toPublicService(service);
}

// Only name and criticality are writable (C4). A duplicate name hits the unique
// index (11000), which the error handler maps to 409 CONFLICT.
async function updateService(owner, id, { name, criticality }) {
  const set = {};
  if (name !== undefined) set.name = name;
  if (criticality !== undefined) set.criticality = criticality;
  return updateOwned(owner, id, { $set: set });
}

async function updatePosition(owner, id, { x, y }) {
  return updateOwned(owner, id, { $set: { 'position.x': x, 'position.y': y } });
}

// Two writes, in this order, with no transaction:
//   1. delete the service;
//   2. remove its id from every other service of the same owner.
// If write 2 fails, only dangling ids remain in other services' dependsOn; graph.js
// and toGraphServices both skip ids they cannot find. Known limitation.
// Incidents are not touched: they keep their own snapshot (§5).
async function deleteService(owner, id) {
  const deleted = await Service.findOneAndDelete({ _id: id, owner });
  if (!deleted) throw serviceNotFound();
  await Service.updateMany(
    { owner, dependsOn: deleted._id },
    { $pull: { dependsOn: deleted._id } }
  );
}

// "service dependsOn target". Checked in this order:
//   service not found -> 404; same service -> 400 SELF_DEPENDENCY;
//   target not found (or another user's) -> 404; already there -> 400 DUPLICATE_DEPENDENCY;
//   target can already reach service -> 400 CYCLE_DETECTED.
async function addDependency(owner, id, dependsOnId) {
  const service = await findOwned(owner, id);
  const serviceId = service._id.toString();

  if (String(dependsOnId).toLowerCase() === serviceId) {
    throw new AppError(400, 'SELF_DEPENDENCY', 'A service cannot depend on itself');
  }

  const target = await Service.findOne({ _id: dependsOnId, owner });
  if (!target) throw serviceNotFound();
  const targetId = target._id.toString();

  if (service.dependsOn.some((d) => d.toString() === targetId)) {
    throw new AppError(400, 'DUPLICATE_DEPENDENCY', `${service.name} already depends on ${target.name}`);
  }

  const all = await Service.find({ owner }).lean();
  if (wouldCreateCycle(toGraphServices(all), serviceId, targetId)) {
    throw new AppError(
      400,
      'CYCLE_DETECTED',
      `${service.name} cannot depend on ${target.name}: ${target.name} already depends on ${service.name}`
    );
  }

  // $addToSet: even two concurrent identical requests cannot store a duplicate.
  return updateOwned(owner, serviceId, { $addToSet: { dependsOn: target._id } });
}

async function removeDependency(owner, id, depId) {
  const service = await findOwned(owner, id);
  const dep = service.dependsOn.find((d) => d.toString() === String(depId).toLowerCase());
  if (!dep) throw new AppError(404, 'NOT_FOUND', 'Dependency not found');
  return updateOwned(owner, service._id, { $pull: { dependsOn: dep } });
}

// Computed on demand from the owner's current services; never stored (§5).
async function getBlastRadius(owner, id) {
  const services = toGraphServices(await Service.find({ owner }).lean());
  const failedId = String(id).toLowerCase();
  if (!services.some((s) => s.id === failedId)) throw serviceNotFound();
  return computeBlastRadius(services, failedId);
}

module.exports = {
  toPublicService,
  toGraphServices,
  listServices,
  createService,
  updateService,
  updatePosition,
  deleteService,
  addDependency,
  removeDependency,
  getBlastRadius,
};
