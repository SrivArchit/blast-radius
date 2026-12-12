const { matchedData } = require('express-validator');
const incidentService = require('../services/incidentService');

// Thin controllers. matchedData(body) is the whitelist (C4): only the body fields the
// route validated reach the service. The owner is always the authenticated user, and
// `now` is never taken from the request (it defaults to the server's time).

function validBody(req) {
  return matchedData(req, { locations: ['body'] });
}

async function list(req, res) {
  const incidents = await incidentService.listIncidents(req.userId);
  res.status(200).json({ incidents });
}

async function create(req, res) {
  const incident = await incidentService.createIncident(req.userId, validBody(req));
  res.status(201).json({ incident });
}

async function get(req, res) {
  const incident = await incidentService.getIncident(req.userId, req.params.id);
  res.status(200).json({ incident });
}

async function addUpdate(req, res) {
  const incident = await incidentService.addUpdate(req.userId, req.params.id, validBody(req));
  res.status(201).json({ incident });
}

async function setStatus(req, res) {
  const incident = await incidentService.setStatus(req.userId, req.params.id, validBody(req));
  res.status(200).json({ incident });
}

async function resolve(req, res) {
  const incident = await incidentService.resolveIncident(req.userId, req.params.id);
  res.status(200).json({ incident });
}

module.exports = { list, create, get, addUpdate, setStatus, resolve };
