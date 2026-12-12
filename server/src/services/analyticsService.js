const Incident = require('../models/Incident');

// Analytics summary (C7). summarize() is pure (incidents + `now` in, numbers out), so the
// week and averaging rules are tested without a database or a real clock.

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

// Midnight UTC of the Monday that starts `date`'s week, in milliseconds.
// UTC has no daylight-saving jumps, so weeks are always exactly 7 * 24 h apart.
function mondayMs(date) {
  const d = new Date(date);
  const midnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const daysSinceMonday = (d.getUTCDay() + 6) % 7; // getUTCDay: Sunday 0 ... Saturday 6
  return midnight - daysSinceMonday * DAY_MS;
}

// 'YYYY-MM-DD' of that week's Monday (UTC).
function weekStartUTC(date) {
  return new Date(mondayMs(date)).toISOString().slice(0, 10);
}

// Mean of resolvedAt - startedAt over resolved incidents, in whole minutes; null if none.
function mttrMinutes(incidents) {
  const resolved = incidents.filter((i) => i.status === 'resolved' && i.resolvedAt);
  if (resolved.length === 0) return null;
  const totalMs = resolved.reduce((sum, i) => sum + (i.resolvedAt - i.startedAt), 0);
  return Math.round(totalMs / resolved.length / 60000);
}

// Most frequent rootServiceName over all incidents; ties go to the name first A->Z.
// Groups by the stored name, so a renamed service counts as two (C9 known limitation).
function mostFragileService(incidents) {
  const counts = new Map();
  for (const i of incidents) counts.set(i.rootServiceName, (counts.get(i.rootServiceName) || 0) + 1);

  let best = null;
  for (const [name, count] of counts) {
    if (!best || count > best.count || (count === best.count && name.localeCompare(best.name) < 0)) {
      best = { name, count };
    }
  }
  return best;
}

// Every week from the first incident's week to the current week, zero-filled, ascending.
function incidentsPerWeek(incidents, now) {
  if (incidents.length === 0) return [];

  const counts = new Map();
  for (const i of incidents) {
    const week = mondayMs(i.startedAt);
    counts.set(week, (counts.get(week) || 0) + 1);
  }

  const first = Math.min(...counts.keys());
  const last = Math.max(mondayMs(now), ...counts.keys());
  const weeks = [];
  for (let week = first; week <= last; week += WEEK_MS) {
    weeks.push({ weekStart: new Date(week).toISOString().slice(0, 10), count: counts.get(week) || 0 });
  }
  return weeks;
}

function summarize(incidents, now) {
  const totals = { open: 0, investigating: 0, resolved: 0 };
  for (const i of incidents) totals[i.status] += 1;

  return {
    mttrMinutes: mttrMinutes(incidents),
    mostFragileService: mostFragileService(incidents),
    incidentsPerWeek: incidentsPerWeek(incidents, now),
    totals,
  };
}

async function getSummary(owner, now = new Date()) {
  const incidents = await Incident.find({ owner })
    .select('rootServiceName status startedAt resolvedAt')
    .lean();
  return summarize(incidents, now);
}

module.exports = { weekStartUTC, summarize, getSummary };
