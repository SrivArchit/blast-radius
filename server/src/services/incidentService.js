const Incident = require('../models/Incident');
const AppError = require('../utils/AppError');
const serviceService = require('./serviceService');

// Business logic for incidents. Every lookup filters { _id, owner }, so another user's
// incident is "not found" (404). Every function that writes takes an optional `now`
// (default: the current time) so the seed and tests can backdate an incident without
// bypassing the schema's immutability; controllers never pass it (C6).

function incidentNotFound() {
  return new AppError(404, 'NOT_FOUND', 'Incident not found');
}

function incidentResolved() {
  return new AppError(409, 'INVALID_STATE', 'Incident is resolved and cannot be changed');
}

// The only incident fields ever sent to a client. Never populated (C6): names come from
// the stored copy, so history does not change when services do.
function toPublicIncident(doc) {
  return {
    id: doc._id.toString(),
    title: doc.title,
    rootService: doc.rootService ? doc.rootService.toString() : null,
    rootServiceName: doc.rootServiceName,
    rootServiceCriticality: doc.rootServiceCriticality,
    impactSnapshot: doc.impactSnapshot.map((s) => ({
      serviceId: s.serviceId.toString(),
      name: s.name,
      criticality: s.criticality,
      depth: s.depth,
    })),
    severity: doc.severity,
    status: doc.status,
    startedAt: doc.startedAt,
    resolvedAt: doc.resolvedAt,
    timeline: doc.timeline.map((t) => ({ type: t.type, message: t.message, at: t.at })),
  };
}

async function findOwned(owner, id) {
  const incident = await Incident.findOne({ _id: id, owner });
  if (!incident) throw incidentNotFound();
  return incident;
}

// A conditional write matched nothing: either the incident isn't the caller's (404),
// or it is resolved (409). Any other state is returned to the caller to decide.
async function explainNoMatch(owner, id) {
  const current = await findOwned(owner, id);
  if (current.status === 'resolved') throw incidentResolved();
  return current;
}

// For writes whose filter is "not resolved": a miss can only mean 404 or 409. A resolved
// incident never becomes unresolved again, so the re-read always explains the miss.
async function throwNoMatch(owner, id) {
  await explainNoMatch(owner, id);
  throw incidentResolved(); // unreachable in practice; never report a write that didn't happen
}

async function listIncidents(owner) {
  const incidents = await Incident.find({ owner }).sort({ startedAt: -1, _id: -1 });
  return incidents.map(toPublicIncident);
}

async function getIncident(owner, id) {
  return toPublicIncident(await findOwned(owner, id));
}

// The blast radius is computed with the same code as GET /services/:id/blast-radius
// (404 if the root is unknown or another user's), then frozen into the incident.
async function createIncident(owner, { rootServiceId, title }, now = new Date()) {
  const { failed, impacted, severity } = await serviceService.getBlastRadius(owner, rootServiceId);

  const incident = await Incident.create({
    owner,
    title,
    rootService: failed.id,
    rootServiceName: failed.name,
    rootServiceCriticality: failed.criticality,
    impactSnapshot: impacted.map((s) => ({
      serviceId: s.id,
      name: s.name,
      criticality: s.criticality,
      depth: s.depth,
    })),
    severity,
    status: 'open',
    startedAt: now,
    timeline: [
      {
        type: 'created',
        message: `Declared on ${failed.name}: ${severity}, ${impacted.length} impacted`,
        at: now,
      },
    ],
  });
  return toPublicIncident(incident);
}

// One conditional write: the update is pushed only if the incident is not resolved at
// that moment, so a concurrent resolve can never be followed by an update.
async function addUpdate(owner, id, { message }, now = new Date()) {
  const incident = await Incident.findOneAndUpdate(
    { _id: id, owner, status: { $ne: 'resolved' } },
    { $push: { timeline: { type: 'update', message, at: now } } },
    { returnDocument: 'after', runValidators: true }
  );
  if (!incident) await throwNoMatch(owner, id); // 404 or 409
  return toPublicIncident(incident);
}

// status is 'open' or 'investigating' (checked by the route). The only status it can be
// changed *from* is therefore the other of the two, which makes this one conditional write.
async function setStatus(owner, id, { status }, now = new Date()) {
  const from = status === 'open' ? 'investigating' : 'open';
  const incident = await Incident.findOneAndUpdate(
    { _id: id, owner, status: from },
    {
      $set: { status },
      $push: {
        timeline: { type: 'status_change', message: `Status changed from ${from} to ${status}`, at: now },
      },
    },
    { returnDocument: 'after', runValidators: true }
  );
  if (incident) return toPublicIncident(incident);

  // 404, 409, or it already has this status: then nothing changes and no entry is added.
  return toPublicIncident(await explainNoMatch(owner, id));
}

async function resolveIncident(owner, id, now = new Date()) {
  const incident = await Incident.findOneAndUpdate(
    { _id: id, owner, status: { $ne: 'resolved' } },
    {
      $set: { status: 'resolved', resolvedAt: now },
      $push: { timeline: { type: 'resolved', message: 'Incident resolved', at: now } },
    },
    { returnDocument: 'after', runValidators: true }
  );
  if (!incident) await throwNoMatch(owner, id); // 404 or 409
  return toPublicIncident(incident);
}

module.exports = {
  toPublicIncident,
  listIncidents,
  getIncident,
  createIncident,
  addUpdate,
  setStatus,
  resolveIncident,
};
