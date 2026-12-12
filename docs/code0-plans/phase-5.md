# Phase 5 — Client: simulation UI, incident pages, postmortem editor, analytics dashboard

Code0 work 6b1d2cd7cefa7ecc4366bf7f, plan revision 2 (approved). Copied from
`~/.code0/plans/blast-radius-phase-5-client-simulation-incidents-analytics.md`.

## Context

SPEC C1 Phase 5 (4.5h budget): the browser half of the core workflow — simulate a failure on the
editor, declare an incident from it, work the incident (updates, status, resolve), edit its
postmortem, and see analytics. Rules applied: C6 (incidents/postmortem), C7 (analytics shape),
C8 (client rules: one axios instance, one plain CSS file, API is the source of truth), §2
(recharts is the only new package), C1 (frontend tests stay off).

Current phase: Phase 4 is complete and verified by the user (DEVELOPMENT_LOG, 12 Dec). This is Phase 5.

**Server: no change.** Every endpoint this phase calls exists and is tested (124 tests):
`GET /services/:id/blast-radius` -> `{ failed, impacted, counts, severity }` (unwrapped);
`GET/POST /incidents`, `GET /incidents/:id`, `POST /:id/updates`, `PATCH /:id/status`,
`PATCH /:id/resolve` -> `{ incident(s) }`; `GET/PUT /:id/postmortem` -> `{ postmortem }`;
`GET /analytics/summary` -> the C7 object (unwrapped). Server tests are run only to show nothing regressed.

## Package

- `recharts` (latest, expected 3.x) — client `dependencies`, via `npm --prefix client install recharts`.
  Nothing else is added to `package.json`. npm installs recharts' own dependencies (and a peer such
  as `react-is` if recharts declares one) as transitive packages; the install output and
  `npm ls --depth=0` will be recorded in the log.

## Defaults I chose where SPEC and the request are silent (approved with the plan unless you change them)

1. **What clears the simulation:** any *successful* add, rename/criticality save, delete, connect or
   disconnect. A node drag does **not** clear it (positions do not change the blast radius). A failed
   edit (e.g. 400 CYCLE_DETECTED) does not clear it, because the graph did not change.
2. **Declare title:** the input is prefilled with `"<failed service name> failure"`, editable,
   required, max 120 (server limit). On success: navigate to `/incidents/<new id>`.
3. **Simulation colours override criticality colours** while a simulation is shown (criticality
   already uses red/amber borders): failed node solid red fill with white text, impacted nodes solid
   amber fill, everything else (nodes and edges touching a faded node) at ~30% opacity. The summary
   panel has a 3-line key for this.
4. **Where the summary panel sits:** right-hand column, under the service panel. The right column
   shows when a service is selected **or** a simulation is active, so closing the service panel keeps
   the simulation on screen. Selecting another node and pressing "Simulate failure" replaces it.
5. **Postmortem edits are local until Save** (add, remove, tick done, text fields), then one PUT with
   summary, rootCause and the whole actionItems list. After a successful save the form restarts from
   the stored response (same key pattern as ServicePanel) and shows "Saved at <time>". New action item
   input max 300; Add disabled at 50 items (server limits).
6. **Incident writes:** the page shows the incident from each write's response (the API returns the
   updated incident). After any error the page shows the message and refetches the incident, so e.g.
   a 409 INVALID_STATE (resolved in another tab) also hides the editing controls.
7. **Status toggle:** one button — "Mark investigating" when open, "Mark open" when investigating.
   Resolve asks `window.confirm`.
8. **Duration:** resolved -> `resolvedAt - startedAt` as "1h 25m" / "45m" (same whole-minute format as
   the server's postmortem); unresolved -> "Ongoing". Dates use the browser's `toLocaleString()`.
   Chart weeks are shown as the API's `YYYY-MM-DD` Monday, axis labelled "Week starting (Monday, UTC)".
9. **Timeline order:** as stored (oldest first), each row: time, type tag, message.
10. **Small helpers file `client/src/utils/format.js`** (dates, duration). SPEC §3 lists no `utils/`
    folder for the client — this is a small addition to that layout; say if you'd rather it live elsewhere.
11. **`ErrorBanner` component**: the editor's inline error banner markup is moved into it and reused by
    every new page (same markup and CSS class, no visual change on the editor).

## Approach

### Files

**API layer (one function per endpoint, same style as `api/services.js`)**
- `client/src/api/services.js` (modify): + `getBlastRadius(id)`.
- `client/src/api/incidents.js` (new): `listIncidents`, `getIncident`, `createIncident({ rootServiceId, title })`,
  `addUpdate(id, message)`, `setStatus(id, status)`, `resolveIncident(id)`, `getPostmortem(id)`,
  `updatePostmortem(id, { summary, rootCause, actionItems })`.
- `client/src/api/analytics.js` (new): `getSummary()`.

**Hooks (data + API calls; pages stay layout-only)**
- `client/src/hooks/useServices.js` (modify): optional `{ onGraphChange }` argument; add, update,
  remove, connect and disconnect call it after a successful API call (held in a ref; `move` does not).
- `client/src/hooks/useSimulation.js` (new): `{ result, loading, error, simulate(id), clear(), declare(title) }`.
  A request counter (as in useServices) drops a late response after `clear()` or a newer simulate.
  `declare` posts `{ rootServiceId: result.failed.id, title }` and resolves to the new incident.
- `client/src/hooks/useIncidents.js` (new): list for `/incidents` — `{ incidents, loading, error }`.
- `client/src/hooks/useIncident.js` (new): one incident — `{ incident, loading, error, clearError, busy,
  actions: { addUpdate, toggleStatus, resolve } }`; writes as in default 6.
- `client/src/hooks/usePostmortem.js` (new): `usePostmortem(id, enabled)` — loads (GET, which creates it)
  only when `enabled` (incident resolved); `{ postmortem, loading, error, saving, save(fields) }`.
- `client/src/hooks/useAnalytics.js` (new): `{ summary, loading, error }`.

**Components**
- `client/src/components/AppHeader.jsx` (modify): `NavLink`s Architecture (`/`, `end`), Incidents
  (`/incidents`, also active on `/incidents/:id`), Analytics (`/analytics`); active link styled.
- `client/src/components/ErrorBanner.jsx` (new): message + dismiss (default 11).
- `client/src/components/Badges.jsx` (new): `SeverityBadge` (SEV1 red, SEV2 amber, SEV3 grey) and
  `StatusBadge` (open / investigating / resolved).
- `client/src/components/ServicePanel.jsx` (modify): + "Simulate failure" button (`onSimulate`, disabled
  while a simulation request is in flight).
- `client/src/components/ArchitectureGraph.jsx` (modify): + `simulation` prop (`{ failedId, impactedIds }`
  or null) -> node classes `sim-failed` / `sim-impacted` / `sim-faded`, edge class `sim-faded`; nodes
  rebuilt when services or simulation change.
- `client/src/components/SimulationPanel.jsx` (new): failed service, SeverityBadge, total (incl. the failed
  service) and critical counts, impacted grouped by depth ("Depth 1: Auth Service (critical), …"; none ->
  "No other service depends on it."), colour key, "Clear simulation", title input + "Declare incident",
  its own error line.
- `client/src/components/ImpactTable.jsx` (new): name, criticality, depth; empty -> "No other services were impacted."
- `client/src/components/Timeline.jsx` (new): ordered list of entries.
- `client/src/components/IncidentControls.jsx` (new): Add update form (textarea, max 1000, cleared on
  success), status toggle, Resolve with confirm. Rendered only while not resolved.
- `client/src/components/PostmortemEditor.jsx` (new): summary and root cause textareas (max 5000), action
  items (checkbox, text, Remove), new item input + Add, Save; generated/last-saved times.
- `client/src/components/StatCard.jsx` (new): label, big value, optional note.
- `client/src/components/IncidentsPerWeekChart.jsx` (new): Recharts `ResponsiveContainer` + `BarChart`
  (`XAxis weekStart`, `YAxis allowDecimals={false}`, `Tooltip`, one `Bar count`) inside a fixed-height box.

**Pages**
- `client/src/pages/EditorPage.jsx` (modify): wires `useSimulation` (simulate from the panel, `clear` passed
  as `onGraphChange` to `useServices`, `declare` -> `navigate`); right column = ServicePanel and/or
  SimulationPanel; uses ErrorBanner.
- `client/src/pages/IncidentsPage.jsx` (new): table — title (link to `/incidents/:id`), root service
  (`rootServiceName`), severity badge, status badge, started; server order (newest first). Empty ->
  "No incidents yet. Simulate a failure on the Architecture page and declare one."
- `client/src/pages/IncidentDetailPage.jsx` (new): header (title, severity, status, root service with its
  criticality, started, resolved, duration), ImpactTable, Timeline, IncidentControls while not resolved,
  PostmortemEditor once resolved. 400/404 -> the error message and a "Back to incidents" link.
- `client/src/pages/AnalyticsPage.jsx` (new): stat cards — MTTR ("55 min", or "—" + "No resolved incidents
  yet"), most fragile service ("Database" + "2 incidents", or "—"), Open, Investigating, Resolved; the
  chart, or "No incidents yet." when `incidentsPerWeek` is empty.
- `client/src/App.jsx` (modify, task 4 only): protected routes `/incidents`, `/incidents/:id`, `/analytics`.

**Other**
- `client/src/utils/format.js` (new): `formatDateTime`, `formatDuration` (default 10).
- `client/src/styles.css` (modify): nav links, badges, simulation node/edge classes, right column, tables,
  timeline, stat-card grid, chart box, postmortem editor, page layout for the new pages.
- `client/package.json`, `client/package-lock.json` (modify): recharts.
- `DEVELOPMENT_LOG.md` (modify): Phase 5 entry with blank "Verified by me" and "Changes I made to Code0's
  output" lines. `docs/code0-plans/phase-5.md` (new): copy of this plan.
- Not touched: everything under `server/` (incl. `server/src/utils/graph.js`), `client/.env*`.

### Order (each task builds on its own; one task = one suggested commit)

1. **Shared pieces + navigation** — api/services.js, api/incidents.js, api/analytics.js, utils/format.js,
   ErrorBanner, Badges, AppHeader nav, styles.css (all Phase 5 CSS, in this one commit). Build.
2. **Simulation on the editor** — useServices, useSimulation, ServicePanel, ArchitectureGraph,
   SimulationPanel, EditorPage. Build.
3. **Incident pages + postmortem editor** — useIncidents, useIncident, usePostmortem, ImpactTable,
   Timeline, IncidentControls, PostmortemEditor, IncidentsPage, IncidentDetailPage. Build.
4. **Analytics dashboard + all new routes** — install recharts (package.json, lock), useAnalytics,
   StatCard, IncidentsPerWeekChart, AnalyticsPage, App.jsx (all three new routes: `/incidents`,
   `/incidents/:id`, `/analytics`). Build, then the server test suite.
5. **Docs** — DEVELOPMENT_LOG.md, docs/code0-plans/phase-5.md.

Every file belongs to exactly one commit; no `git add -p` is needed (revision 2, user request).
Consequence: in commit 3 the incident pages exist but are not routed yet, so Vite does not bundle them
and that commit's build does not compile them; they are first compiled by the build in task 4, which
therefore depends on task 3. Until commit 4, the header's Incidents and Analytics links and the
post-declare navigation to `/incidents/<id>` fall through to the existing `*` route (redirect to `/`).
Git note, as in Phases 2–4: Code0 has so far auto-committed completed tasks as a single commit. If it does
again, the reset base is the commit the branch starts from (`5a48d0d` if branched from main), then the
per-commit `git add` lists in the report. I will not run git commit.

## Risks

- recharts adds to the already >500 kB single bundle (Minor; no code splitting this phase).
- recharts 3 with React 19.3: expected to work; if the build or install reports a peer conflict I stop and
  report rather than add or pin anything.
- Simulation reflects the graph at the moment it was run; the incident snapshot is computed again by the
  server at declare time (C6), so the incident page is the source of truth if another tab edited the graph.
- Out of scope: frontend tests (C1), server changes, pagination, deleting incidents, editing the generated
  summary's facts beyond free text, README/screenshots (Phase 6).

## Verification

- `npm --prefix client install recharts` — install output recorded.
- `npm --prefix client ls --depth=0` — recharts listed, nothing else new.
- `npm --prefix client run build` — builds (expected warnings: chunk > 500 kB, "use no memo").
- `npm --prefix server test` — expect `Test Files 9 passed (9)  Tests 124 passed (124)` (no server change).
- No frontend tests (C1). I have no approved command to run the app, so the browser workflow is for you:
  a step-by-step checklist (login, graph, simulate, declare, update, status toggle, resolve, postmortem edit
  + reload, analytics, a 409 from a second tab, empty states with a new account) comes with the report.

Verified by me: 12 Dec, full workflow in the browser against Atlas after a fresh seed (Verified end to end): logged in as the demo user; simulated Database (SEV1, 5 total, 3 critical, depths 1/1/2/3, Stripe API faded); declared "Stripe API failure" from a Stripe API simulation (SEV2, 3 impacted at depths 1/2/3); added an update and toggled the status; resolved it after 16 minutes; the postmortem was generated with the root's criticality, and my edits saved and survived a reload; analytics then showed MTTR 47 min ((95+40+60+25+16)/5), Database as most fragile (tied 2-2 with Stripe API, tie broken alphabetically), 1 open / 5 resolved, weekly bars 1/2/3. Also checked: the 409 from a second tab, the wrong-password message, logout, empty states for a new account, the error at /incidents/123.

Changes I made to Code0's output: before approving, moved all new routes into the analytics commit so no file spans two commits; re-split Code0's auto-commits, which carried each task's work under the previous task's name, into five correctly labelled commits.