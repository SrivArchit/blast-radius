import api from './client';

// GET /api/analytics/summary -> { mttrMinutes, mostFragileService, incidentsPerWeek, totals } (C7),
// sent unwrapped. mttrMinutes and mostFragileService are null when there is no data.
export async function getSummary() {
  const res = await api.get('/analytics/summary');
  return res.data;
}
