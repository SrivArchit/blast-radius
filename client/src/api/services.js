import api from './client';

// One function per /api/services endpoint the editor uses.

// The criticalities the API accepts (server/src/models/Service.js).
export const CRITICALITIES = ['low', 'medium', 'critical'];

// GET /api/services -> { services: [...] }
export async function listServices() {
  const res = await api.get('/services');
  return res.data;
}

// POST /api/services -> 201 { service }
export async function createService({ name, criticality, position }) {
  const res = await api.post('/services', { name, criticality, position });
  return res.data;
}

// PUT /api/services/:id -> { service }. Only name and criticality are writable.
export async function updateService(id, { name, criticality }) {
  const res = await api.put(`/services/${id}`, { name, criticality });
  return res.data;
}

// DELETE /api/services/:id -> 204, no body.
export async function deleteService(id) {
  await api.delete(`/services/${id}`);
}

// PATCH /api/services/:id/position -> { service }
export async function updatePosition(id, { x, y }) {
  const res = await api.patch(`/services/${id}/position`, { x, y });
  return res.data;
}

// POST /api/services/:id/dependencies { dependsOnId } -> { service }
// "id dependsOn dependsOnId". Rejected with 400 on self, duplicate or cycle.
export async function addDependency(id, dependsOnId) {
  const res = await api.post(`/services/${id}/dependencies`, { dependsOnId });
  return res.data;
}

// DELETE /api/services/:id/dependencies/:depId -> { service }
export async function removeDependency(id, depId) {
  const res = await api.delete(`/services/${id}/dependencies/${depId}`);
  return res.data;
}

// GET /api/services/:id/blast-radius -> { failed, impacted: [{ id, name, criticality, depth }],
// counts: { total, critical }, severity }. Computed on demand, never stored (§5).
export async function getBlastRadius(id) {
  const res = await api.get(`/services/${id}/blast-radius`);
  return res.data;
}
