import api from './client';

// One function per /api/incidents endpoint (§6). Incidents come back as
// { id, title, rootService, rootServiceName, rootServiceCriticality, impactSnapshot,
//   severity, status, startedAt, resolvedAt, timeline }.

// Server limits (server/src/models/Incident.js, Postmortem.js, routes/incidentRoutes.js),
// used as maxLength on the forms so the browser stops input the API would reject.
export const TITLE_MAX_LENGTH = 120;
export const UPDATE_MESSAGE_MAX_LENGTH = 1000;
export const POSTMORTEM_TEXT_MAX_LENGTH = 5000;
export const ACTION_ITEM_TEXT_MAX_LENGTH = 300;
export const MAX_ACTION_ITEMS = 50;

// GET /api/incidents -> { incidents }, newest first.
export async function listIncidents() {
  const res = await api.get('/incidents');
  return res.data;
}

// GET /api/incidents/:id -> { incident }
export async function getIncident(id) {
  const res = await api.get(`/incidents/${id}`);
  return res.data;
}

// POST /api/incidents { rootServiceId, title } -> 201 { incident }.
// The server computes the blast radius again and stores it as the snapshot (C6).
export async function createIncident({ rootServiceId, title }) {
  const res = await api.post('/incidents', { rootServiceId, title });
  return res.data;
}

// POST /api/incidents/:id/updates { message } -> 201 { incident }. 409 if resolved.
export async function addUpdate(id, message) {
  const res = await api.post(`/incidents/${id}/updates`, { message });
  return res.data;
}

// PATCH /api/incidents/:id/status { status: 'open' | 'investigating' } -> { incident }. 409 if resolved.
export async function setStatus(id, status) {
  const res = await api.patch(`/incidents/${id}/status`, { status });
  return res.data;
}

// PATCH /api/incidents/:id/resolve -> { incident }. 409 if already resolved.
export async function resolveIncident(id) {
  const res = await api.patch(`/incidents/${id}/resolve`);
  return res.data;
}

// GET /api/incidents/:id/postmortem -> { postmortem }. Created on the first call;
// 409 while the incident is not resolved.
export async function getPostmortem(id) {
  const res = await api.get(`/incidents/${id}/postmortem`);
  return res.data;
}

// PUT /api/incidents/:id/postmortem { summary, rootCause, actionItems: [{ text, done }] }
// -> { postmortem }. actionItems replaces the whole list.
export async function updatePostmortem(id, { summary, rootCause, actionItems }) {
  const res = await api.put(`/incidents/${id}/postmortem`, { summary, rootCause, actionItems });
  return res.data;
}
