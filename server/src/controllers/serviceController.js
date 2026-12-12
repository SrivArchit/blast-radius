const { matchedData } = require('express-validator');
const serviceService = require('../services/serviceService');

// Thin controllers. matchedData(body) is the whitelist (C4): only the body fields
// the route validated reach the service; anything else in the body is ignored.
// The owner is always the authenticated user, never taken from the body.

function validBody(req) {
  return matchedData(req, { locations: ['body'] });
}

async function list(req, res) {
  const services = await serviceService.listServices(req.userId);
  res.status(200).json({ services });
}

async function create(req, res) {
  const service = await serviceService.createService(req.userId, validBody(req));
  res.status(201).json({ service });
}

async function update(req, res) {
  const service = await serviceService.updateService(req.userId, req.params.id, validBody(req));
  res.status(200).json({ service });
}

async function updatePosition(req, res) {
  const service = await serviceService.updatePosition(req.userId, req.params.id, validBody(req));
  res.status(200).json({ service });
}

async function remove(req, res) {
  await serviceService.deleteService(req.userId, req.params.id);
  res.status(204).end();
}

async function addDependency(req, res) {
  const { dependsOnId } = validBody(req);
  const service = await serviceService.addDependency(req.userId, req.params.id, dependsOnId);
  res.status(200).json({ service });
}

async function removeDependency(req, res) {
  const service = await serviceService.removeDependency(
    req.userId,
    req.params.id,
    req.params.depId
  );
  res.status(200).json({ service });
}

async function blastRadius(req, res) {
  const result = await serviceService.getBlastRadius(req.userId, req.params.id);
  res.status(200).json(result);
}

module.exports = {
  list,
  create,
  update,
  updatePosition,
  remove,
  addDependency,
  removeDependency,
  blastRadius,
};
