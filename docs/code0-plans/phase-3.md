# Blast Radius — Phase 3: Phase 2 follow-ups, then incidents, postmortem, analytics API, seed incidents — REVISION 2

Revision 2 (user change): Incident gains `rootServiceCriticality` (required, immutable, set from
`failed.criticality` at creation, returned by `toPublicIncident`), and the postmortem summary says
`Root service: <name> (<criticality>).` so the severity can be explained from the summary.
I1, M2, M4 and P1 updated for it. This is a schema addition to SPEC §4, approved by the user here.
Every other default is unchanged.

## Context

SPEC C1: Phase 2 is merged (PR #2, 77/77 tests, seed run twice on Atlas). We are in **Phase 3**
(budget 3h): incidents, postmortem and analytics API plus tests (C6, C7), and the seed extended
with 4 backdated resolved incidents and 1 open one. Three Phase 2 review follow-ups come first.

State found while planning (working tree clean on `main`, at 2f9f70d):
- `server/src/utils/graph.js` is the user's file. Not edited in this phase.
- `serviceService.getBlastRadius(owner, id)` already does "load owner's services → 404 if the id
  is not among them → `computeBlastRadius`". Incident creation reuses it, so the snapshot and
  severity come from exactly the same code as `GET /services/:id/blast-radius`.
- No new packages are needed.

**Git note (from Phase 2):** when a task is marked complete, Code0 auto-commits that task's work
(Phase 2 got one commit for everything). Each task below is cut to be exactly one commit, in
order. I do not run `git commit` myself.

## Approach — in order, one task = one commit

### Task 1 — `test(graph)`: G19–G21 (graph.js not touched)
`server/src/tests/graph.test.js` gains three tests (below). Run `graph.test.js` only.
**If any of G19–G21 fails, I stop and tell you** — no workaround, no edit to graph.js.

### Task 2 — `feat(server)`: service name at most 60 characters
- `server/src/models/Service.js`: `name` gets `maxlength: 60`; export `NAME_MAX_LENGTH = 60`
  (beside `CRITICALITIES`), so the service layer and seed cannot bypass it either.
- `server/src/routes/serviceRoutes.js`: `nameRule()` adds, after `.trim().notEmpty()`,
  `.isLength({ max: NAME_MAX_LENGTH }).withMessage('Name must be at most 60 characters')`.
  `nameRule()` is shared by POST and PUT, so both get it. Length is counted **after** trimming.
- `server/src/tests/services.test.js`: S35–S37.

### Task 3 — `feat(server)`: Incident and Postmortem models
- `server/src/models/Incident.js`
  - `owner` ObjectId ref User, required, **immutable**
  - `title` String, required, trim, maxlength 120
  - `rootService` ObjectId ref Service, default `null` (not immutable: §4 "may become null")
  - `rootServiceName` String, required, **immutable**
  - `rootServiceCriticality` String, enum low|medium|critical (`CRITICALITIES` from Service.js),
    required, **immutable** (revision 2; not in §4)
  - `impactSnapshot` `[{ serviceId: ObjectId, name, criticality (enum), depth: Number }]`,
    `_id: false`; the array path **and** each sub-field `immutable: true` (so neither replacing the
    array nor editing an element of a saved incident sticks)
  - `severity` enum SEV1|SEV2|SEV3, required, **immutable**
  - `status` enum open|investigating|resolved, default `open`
  - `startedAt` Date, required, **immutable**; `resolvedAt` Date, default `null`
  - `timeline` `[{ type: enum created|update|status_change|resolved, message: String, at: Date }]`,
    `_id: false` (`type` declared as `{ type: { type: String, enum } }`, Mongoose's reserved key)
  - Index `{ owner: 1, startedAt: -1 }` (list query). No `timestamps` (startedAt/resolvedAt are the times).
  - Exports `STATUSES`, `SEVERITIES`, `TITLE_MAX_LENGTH`.
- `server/src/models/Postmortem.js`
  - `incident` ObjectId ref Incident, required, **unique index**, immutable
  - `summary` String, `rootCause` String default `''`, `actionItems [{ text: String required trim, done: Boolean default false }]` `_id: false`
  - `generatedAt` Date required immutable, `updatedAt` Date required. Set explicitly by the
    service, not by `timestamps` (Mongoose timestamps would bump `updatedAt` on every GET upsert).
  - No `owner` field (§4 does not list one): ownership is always checked through the incident.
- `server/src/tests/incidentModel.test.js`: M1–M6 (direct model tests against the in-memory DB).

### Task 4 — `fix(seed)`: re-run also deletes the demo user's incidents and postmortems
`server/scripts/seed.js`, in the existing "previous demo user found" branch, delete in this order:
postmortems whose `incident` is one of the user's incident ids → the user's incidents → services
→ user. Log line: `[seed] Removed the previous demo user, N service(s), N incident(s) and N postmortem(s)`.
`Promise.all` init adds `Incident.init()` and `Postmortem.init()`. Header comment updated.
(Comes after Task 3 because it needs the two models.) Verified in Task 9 by running the seed.

### Task 5 — `feat(server)`: incidents API (§6, C6)
- `server/src/services/incidentService.js` — every lookup filters `{ _id, owner }`; null → 404
  `Incident not found`. Every mutating function takes an optional last argument `now = new Date()`;
  controllers never pass it.
  - `toPublicIncident(doc)` → `{ id, title, rootService (string|null), rootServiceName,
    rootServiceCriticality, impactSnapshot: [{ serviceId, name, criticality, depth }], severity, status, startedAt,
    resolvedAt, timeline: [{ type, message, at }] }`. Never populates (C6).
  - `listIncidents(owner)` → sorted `startedAt` desc. `getIncident(owner, id)`.
  - `createIncident(owner, { rootServiceId, title }, now)`: `serviceService.getBlastRadius(owner,
    rootServiceId)` (404 for unknown / another user's service) → store `rootService = failed.id`,
    `rootServiceName = failed.name`, `rootServiceCriticality = failed.criticality`,
    `impactSnapshot = impacted` (mapped `id → serviceId`),
    `severity`, `status: 'open'`, `startedAt: now`, timeline
    `[{ type: 'created', message: 'Declared on <root>: <SEV>, <n> impacted', at: now }]`.
  - `addUpdate(owner, id, { message }, now)`: one conditional write
    `findOneAndUpdate({ _id, owner, status: { $ne: 'resolved' } }, { $push: timeline update })`.
    If null, re-read `{ _id, owner }`: missing → 404, else → 409 INVALID_STATE. (Conditional write,
    so a concurrent resolve cannot be followed by an update.)
  - `setStatus(owner, id, { status }, now)` (status is `open` or `investigating`, validated by the
    route): the previous status can only be the other of the two, so one conditional write
    `findOneAndUpdate({ _id, owner, status: other }, { $set: { status }, $push: { type:
    'status_change', message: 'Status changed from <other> to <status>', at: now } })`. If null,
    re-read: missing → 404; resolved → 409; already that status → 200, unchanged, no timeline entry.
  - `resolveIncident(owner, id, now)`: `findOneAndUpdate({ _id, owner, status: { $ne: 'resolved' } },
    { $set: { status: 'resolved', resolvedAt: now }, $push: { type: 'resolved', message:
    'Incident resolved', at: now } })`; null → re-read → 404 or 409.
  - 409 is `AppError(409, 'INVALID_STATE', 'Incident is resolved and cannot be changed')`.
- `server/src/controllers/incidentController.js`: thin; `matchedData(body)` is the C4 whitelist.
- `server/src/routes/incidentRoutes.js`: `router.use(requireAuth)`; `param('id').isMongoId()` on every
  `:id` route.
  - `GET /` → 200 `{ incidents }`
  - `POST /` — `rootServiceId` isMongoId; `title` isString → trim → notEmpty → isLength max 120 → 201 `{ incident }`
  - `GET /:id` → 200 `{ incident }`
  - `POST /:id/updates` — `message` isString → trim → notEmpty → isLength max 1000 → 201 `{ incident }`
  - `PATCH /:id/status` — `status` isIn `['open', 'investigating']` → 200 `{ incident }`
  - `PATCH /:id/resolve` — no body → 200 `{ incident }`
  - Validation runs before state checks, so `status: 'resolved'` is 400 even on a resolved incident.
- `server/src/app.js`: `app.use('/api/incidents', incidentRoutes)`.
- `server/src/tests/helpers/demo.js` (new, used by the Phase 3 test files only):
  `registerUser(app, email)` → `{ userId, token, auth(req) }`, and `buildDemoServices(userId)`
  → the §7 services and edges built through `serviceService` (same rules as the API), returns ids by key.
- `server/src/tests/incidents.test.js`: I1–I15.

### Task 6 — `feat(server)`: postmortem get-or-create and edit (C6, C4)
- `server/src/services/postmortemService.js`
  - `buildSummary(incident)` — pure, from stored incident data only. Exact format:
    `<title> (<SEV>). Root service: <rootServiceName> (<rootServiceCriticality>). Duration: <D> (<startedAt ISO> to <resolvedAt ISO>). Impacted services: <n> (<c> critical): <names, snapshot order>. Timeline: <k> entries.`
    with `D` = whole minutes as `<h>h <m>m`, or `<m>m` under an hour; `c` = critical services in
    the snapshot (impacted only; the root's criticality is in the root sentence, so root + `c`
    explains the severity); with no impacted services the impacted sentence is `Impacted services: none.`
  - `getOrCreatePostmortem(owner, incidentId, now = new Date())`: load incident `{ _id, owner }` →
    404; not resolved → 409 INVALID_STATE `Postmortem is available once the incident is resolved`;
    then `Postmortem.findOneAndUpdate({ incident }, { $setOnInsert: { incident, summary,
    rootCause: '', actionItems: [], generatedAt: now, updatedAt: now } }, { upsert: true,
    returnDocument: 'after' })`. The unique index makes a second document impossible; a concurrent
    duplicate upsert on an equality-matched unique field is retried by MongoDB itself.
  - `updatePostmortem(owner, incidentId, { summary?, rootCause?, actionItems? }, now)`: same
    get-or-create, then `$set` the given fields + `updatedAt: now` (`runValidators`). Action items
    are re-mapped to `{ text, done: done ?? false }` so nothing else inside an item is stored.
  - `toPublicPostmortem(doc)` → `{ id, incident, summary, rootCause, actionItems: [{ text, done }], generatedAt, updatedAt }`.
- `server/src/controllers/postmortemController.js` (thin).
- `server/src/routes/incidentRoutes.js` gains:
  - `GET /:id/postmortem` → 200 `{ postmortem }`
  - `PUT /:id/postmortem` — `summary` optional isString max 5000; `rootCause` optional isString
    max 5000; `actionItems` optional isArray max 50; `actionItems.*.text` isString → trim →
    notEmpty → max 300; `actionItems.*.done` optional, must be a real boolean; at least one of the
    three fields, else 400 → 200 `{ postmortem }`
- `server/src/tests/postmortem.test.js`: P1–P10.

### Task 7 — `feat(server)`: GET /api/analytics/summary (C7)
- `server/src/services/analyticsService.js`
  - `weekStartUTC(date)` → `'YYYY-MM-DD'` of that week's Monday, UTC.
  - `summarize(incidents, now)` — pure:
    - `mttrMinutes`: mean of `resolvedAt − startedAt` over resolved incidents, in minutes,
      `Math.round`; `null` if none resolved.
    - `mostFragileService`: group **all** incidents by `rootServiceName`; highest count; ties → name
      A→Z; `{ name, count }`, or `null` with no incidents.
    - `incidentsPerWeek`: by `startedAt`, every week from the earliest incident's week to the
      current week (`now`), zero-filled, ascending: `[{ weekStart, count }]`; `[]` with no incidents.
    - `totals`: `{ open, investigating, resolved }`.
  - `getSummary(owner, now = new Date())`: `Incident.find({ owner })` (only the 4 fields needed, lean) → `summarize`.
- `server/src/controllers/analyticsController.js`, `server/src/routes/analyticsRoutes.js`
  (`requireAuth`, `GET /summary` → 200 with the C7 object, unwrapped like blast-radius).
- `server/src/app.js`: `app.use('/api/analytics', analyticsRoutes)`.
- `server/src/tests/analytics.test.js`: A1–A8.

### Task 8 — `feat(seed)`: 4 backdated resolved incidents + 1 open
`server/scripts/seed.js`, after the services, through `incidentService` with `now` (so immutability
is never bypassed). Times relative to the seed run, at whole UTC hours:

| # | Title | Root | Severity (computed) | startedAt | Then | Status |
|---|---|---|---|---|---|---|
| 1 | Database primary down | Database | SEV1 | 19 days ago 09:00 | +5m investigating, +20m update, +95m resolve | resolved |
| 2 | Stripe API timeouts | Stripe API | SEV2 | 12 days ago 14:00 | +10m update, +40m resolve | resolved |
| 3 | Database connection pool exhausted | Database | SEV1 | 7 days ago 11:00 | +5m investigating, +60m resolve | resolved |
| 4 | Web App bad deploy | Web App | SEV3 | 3 days ago 16:00 | +25m resolve | resolved |
| 5 | Payments latency spike | Payments | SEV2 | 2 hours ago (now − 2h) | +15m update | open |

Most fragile service: Database (2). MTTR on a fresh seed: (95 + 40 + 60 + 25) / 4 = **55 min**.
Prints `[seed] Created 5 incidents (4 resolved, 1 open)`. No postmortems are seeded (created on
first GET). Each step's `now` is before the seed's real time.

### Task 9 — verify, log, report (`docs:` commit)
`npm --prefix server test` (full), seed run twice against Atlas (second run must report removing
5 incidents), `DEVELOPMENT_LOG.md` Phase 3 entry (with blank "Verified by me: ____" and
"Changes I made to Code0's output: ____"), `docs/code0-plans/phase-3.md` (copy of this approved
plan, as for Phase 2), Part B phase report with exact `git add` lists per commit. Then stop.

## Defaults I chose (the spec does not say — change any in review)
1. **impactSnapshot = impacted services only** (excludes the root, as C5's `impacted` does), so the
   Database incident stores 4 entries. The root's criticality is stored separately in
   `rootServiceCriticality` (revision 2), so the summary reads "Database (critical) … 4 (2
   critical)" and the SEV1 (3 critical) can be explained from it.
2. Responses: `{ incidents }`, `{ incident }`, `{ postmortem }`; POST incident and POST update → 201;
   status, resolve, GET/PUT postmortem → 200; analytics unwrapped.
3. Length limits: incident title 120, update message 1000, postmortem summary/rootCause 5000,
   action item text 300, at most 50 action items.
4. PATCH status to the status it already has → 200, unchanged, no timeline entry.
5. PATCH status `resolved` → 400 VALIDATION_ERROR (resolve has its own endpoint); validation (400)
   is checked before state (409).
6. Deleting a service leaves `rootService` as a dangling id (§5 "incidents are NOT modified");
   it is never set to null in this phase. Display uses `rootServiceName` only.
7. PUT postmortem needs at least one of summary / rootCause / actionItems; `actionItems` replaces
   the whole list; `done` defaults to false.
8. Analytics: MTTR rounded to whole minutes; fragility counts all incidents (open ones too), ties
   by name; weeks zero-filled from the first incident's week to the current week; `weekStart` is a
   `'YYYY-MM-DD'` string.
9. Incident list newest first; no pagination (C9 known limitation).
10. Service name 60-character limit also in the Mongoose schema (not only the route).

## Packages
None added.

## Files
| File | Task | Change |
|---|---|---|
| `server/src/tests/graph.test.js` | 1 | + G19–G21 |
| `server/src/models/Service.js` | 2 | `maxlength: 60`, export `NAME_MAX_LENGTH` |
| `server/src/routes/serviceRoutes.js` | 2 | name `isLength({ max: 60 })` |
| `server/src/tests/services.test.js` | 2 | + S35–S37 |
| `server/src/models/Incident.js` | 3 | new (incl. `rootServiceCriticality`) |
| `server/src/models/Postmortem.js` | 3 | new |
| `server/src/tests/incidentModel.test.js` | 3 | new, M1–M6 |
| `server/scripts/seed.js` | 4, 8 | cleanup of incidents/postmortems; seeded incidents |
| `server/src/services/incidentService.js` | 5 | new |
| `server/src/controllers/incidentController.js` | 5 | new |
| `server/src/routes/incidentRoutes.js` | 5, 6 | new; postmortem routes in 6 |
| `server/src/app.js` | 5, 7 | mount `/api/incidents`, `/api/analytics` |
| `server/src/tests/helpers/demo.js` | 5 | new |
| `server/src/tests/incidents.test.js` | 5 | new, I1–I15 |
| `server/src/services/postmortemService.js` | 6 | new |
| `server/src/controllers/postmortemController.js` | 6 | new |
| `server/src/tests/postmortem.test.js` | 6 | new, P1–P10 |
| `server/src/services/analyticsService.js` | 7 | new |
| `server/src/controllers/analyticsController.js` | 7 | new |
| `server/src/routes/analyticsRoutes.js` | 7 | new |
| `server/src/tests/analytics.test.js` | 7 | new, A1–A8 |
| `DEVELOPMENT_LOG.md` | 9 | Phase 3 entry |
| `docs/code0-plans/phase-3.md` | 9 | copy of this plan |
| `server/src/utils/graph.js` | — | **yours — not touched** |

## Test cases

Graph (graph.test.js; plain objects, string ids; expected values for you to verify)
- G19 dangling id skipped: `A dependsOn ['ghost', 'B']`, `B`, `C dependsOn ['ghost']`.
  `computeBlastRadius(·, 'B')` → impacted `[A d1]`, counts `{ total: 2, critical: 0 }`, no throw;
  `wouldCreateCycle(·, 'B', 'C')` → false (C reaches only the ghost); `wouldCreateCycle(·, 'B', 'A')` → true.
- G20 data already cyclic terminates: `A→B, B→C, C→A, D→A`. `wouldCreateCycle(·, 'D', 'A')` →
  false (the walk A→B→C→A never reaches D); `computeBlastRadius(·, 'A')` → `[C d1, D d1, B d2]`,
  A not in impacted, total 4. (A non-terminating loop would fail on the 15 s test timeout.)
- G21 `computeBlastRadius(DEMO, 'nope')` throws; `computeBlastRadius([], 'A')` throws.

Service name (services.test.js)
- S35 POST: 60-char name → 201; 61 chars → 400 VALIDATION_ERROR fields `['name']`, nothing stored;
  `'  ' + 60 chars + '  '` → 201 (counted after trim).
- S36 PUT: 61-char name → 400 fields `['name']`, stored name unchanged; 60 chars → 200.
- S37 schema: `serviceService.createService` with a 61-char name rejects with a Mongoose ValidationError on `name`.

Models (incidentModel.test.js; in-memory DB)
- M1 a valid incident saves: status `open`, resolvedAt `null`, `rootService: null` allowed.
- M2 on a saved incident, assigning new owner, rootServiceName, rootServiceCriticality,
  impactSnapshot, severity, startedAt then `save()` → stored document unchanged for all six.
- M3 editing an element (`impactSnapshot[0].name = 'X'`, `.depth = 9`) then `save()` → unchanged.
- M4 `Incident.findOneAndUpdate` with `$set` on all six fields → stored document unchanged.
- M5 Postmortem: a second document for the same incident → duplicate key error 11000.
- M6 enums: severity `SEV4`, status `closed`, timeline type `other` → ValidationError on those paths.

Incidents (incidents.test.js; two users; §7 services built for each)
- I1 POST Database → 201; title trimmed; rootService = Database id; rootServiceName `Database`;
  rootServiceCriticality `critical` (in the response and the stored document); severity SEV1; status open; resolvedAt null; impactSnapshot exactly Auth Service 1, Payments 1,
  API Gateway 2, Web App 3 (with serviceIds); timeline one `created` entry with `at === startedAt`.
- I2 POST Stripe API → SEV2, 3 in snapshot; POST Web App → SEV3, snapshot `[]`.
- I3 POST ignores severity, status, impactSnapshot, rootServiceName, rootServiceCriticality, owner,
  startedAt, timeline in the body.
- I4 POST validation: blank title + invalid rootServiceId → 400 fields `['rootServiceId', 'title']`;
  missing both → same; 121-char title → 400 `['title']`; nothing stored.
- I5 POST with another user's service id → 404; valid unknown id → 404; nothing stored.
- I6 GET list → only the caller's incidents, newest startedAt first; GET `:id` → 200 `{ incident }`.
- I7 **history**: create the Database incident, then rename Database, change Auth Service's
  criticality, remove Payments→Database, add Web App→Stripe API, delete Auth Service, delete
  Database → GET returns exactly the pre-edit incident, and the stored document is unchanged
  (blast radius for the renamed services now differs, as a sanity check).
- I8 full lifecycle through the API: create → status investigating → update → status open →
  resolve; timeline types `[created, status_change, update, status_change, resolved]`, messages
  as specified; status resolved; resolvedAt set.
- I9 `now` through the service: create at t0, investigating at t0+5m, update at t0+10m, resolve
  at t0+60m → startedAt t0, resolvedAt t0+60m, every timeline `at` exactly as given.
- I10 PATCH status `resolved`, `closed`, missing → 400 `['status']`; same status → 200, timeline length unchanged.
- I11 POST update: blank / missing message → 400 `['message']`; 1001 chars → 400; body `type` and
  `at` ignored (stored entry is `update` with the server time).
- I12 **every 409** on a resolved incident: PATCH status open, PATCH status investigating, PATCH
  resolve again, POST update → 409 INVALID_STATE each; status, resolvedAt and timeline unchanged.
- I13 another user's incident → 404 on GET `:id`, POST updates, PATCH status, PATCH resolve; their document unchanged.
- I14 `:id = 'not-an-id'` → 400 `['id']` on the four `:id` routes; valid unknown id → 404.
- I15 no token on GET /api/incidents → 401 UNAUTHORIZED.

Postmortem (postmortem.test.js; incidents made with `incidentService` and fixed `now`)
- P1 GET on a resolved Database incident (2026-03-02T09:00Z, one update, resolved at 10:25Z) →
  200; exact summary `Checkout down (SEV1). Root service: Database (critical). Duration: 1h 25m
  (2026-03-02T09:00:00.000Z to 2026-03-02T10:25:00.000Z). Impacted services: 4 (2 critical): Auth
  Service, Payments, API Gateway, Web App. Timeline: 3 entries.`; rootCause `''`; actionItems `[]`.
- P2 two GETs → same `id`, one document in the collection, same generatedAt and summary.
- P3 GET on an open and on an investigating incident → 409 INVALID_STATE; no postmortem stored.
- P4 PUT on an unresolved incident → 409 INVALID_STATE; nothing stored.
- P5 PUT before any GET → 200, creates it and applies the edit; one document.
- P6 PUT edits rootCause, actionItems, summary; ignores `incident`, `generatedAt`, `_id` and extra
  keys inside action items; `done` defaults false; updatedAt advances, generatedAt unchanged; a
  following GET returns the edited values (not regenerated).
- P7 PUT validation: empty body → 400; actionItems not an array, item without text, `done: 'yes'`,
  rootCause a number → 400 with those fields; stored postmortem unchanged.
- P8 Web App incident (nothing impacted), 45-minute duration → summary contains `Duration: 45m`
  and `Impacted services: none.`
- P9 another user's resolved incident → 404 on GET and PUT postmortem; nothing created.
- P10 `:id = 'not-an-id'` → 400 `['id']` on GET and PUT postmortem.

Analytics (analytics.test.js)
- A1 `weekStartUTC`: Monday 00:00Z → that Monday; Sunday 23:59:59.999Z → the Monday before;
  Wednesday → its Monday; across a month/year boundary (Thu 2026-01-01 → `2025-12-29`).
- A2 `summarize([], now)` → `{ mttrMinutes: null, mostFragileService: null, incidentsPerWeek: [],
  totals: { open: 0, investigating: 0, resolved: 0 } }`.
- A3 `summarize` fixture: resolved 30/60/90 min, one open, one investigating, spread over weeks 1, 3
  and 4 with week 2 empty → mttr 60; fragile `{ Database, 3 }`; weeks zero-filled including the
  empty week and through `now`'s week; totals `{ 1, 1, 3 }`.
- A4 rounding and ties: resolved 10 and 15 min → mttr 13; two names with 2 each → A→Z wins;
  only open incidents → mttr null, fragile set.
- A5 **GET with no incidents** → 200 exactly the A2 object (mttrMinutes null, mostFragileService null).
- A6 GET with incidents from `incidentService` (backdated from the real time): Database resolved
  60 and 120 min, Stripe resolved 30 min, Payments open, Web App investigating → mttr 70,
  fragile `{ Database, 2 }`, totals `{ open: 1, investigating: 1, resolved: 3 }`; weeks ascending,
  each a Monday, counts sum to 5, last weekStart = this week.
- A7 only the caller's incidents count: Bob (none) gets the empty summary while Alice has incidents.
- A8 no token → 401 UNAUTHORIZED.

Expected total: 77 + 3 + 3 + 6 + 15 + 10 + 8 = **122 tests**.

## Risks
- If G19–G21 expose a graph.js problem, the phase stops after Task 1 (graph.js is yours).
- Mongoose `immutable` covers `save()` and `findOneAndUpdate/updateOne`; it does not stop the raw
  driver or `overwriteImmutable`. M2–M4 test what is covered; nothing in the app writes around Mongoose.
  If M3 (in-place element edit) fails, I stop and report rather than redesign silently.
- Analytics weeks depend on the clock; A6 asserts structure and sums, A1–A4 pin exact weeks with a fixed `now`.
- Seed writes to Atlas — only the demo user's services, incidents and postmortems.
- Code0 auto-commits on task completion (see Git note); the tasks are cut to match the commits.
- Undo: revert the task's commit; nothing migrates existing data (incidents/postmortems are new collections).

## Verification
- `npm --prefix server test -- src/tests/graph.test.js` → 21 pass (Task 1)
- `npm --prefix server test -- src/tests/services.test.js` → 37 pass (Task 2)
- `npm --prefix server test -- src/tests/incidentModel.test.js` → 6 pass (Task 3)
- `npm --prefix server test -- src/tests/incidents.test.js` → 15 pass (Task 5)
- `npm --prefix server test -- src/tests/postmortem.test.js` → 10 pass (Task 6)
- `npm --prefix server test -- src/tests/analytics.test.js` → 8 pass (Task 7)
- `npm --prefix server test` → 122 pass (Task 9)
- `npm --prefix server run seed`, twice → run 1 creates 6 services, 6 dependencies, 5 incidents;
  run 2 also reports removing 6 services, 5 incidents, 0 postmortems (Tasks 4, 8, 9)
- By hand (you, Postman against Atlas): demo login → GET /api/analytics/summary → mttrMinutes 55,
  mostFragileService `{ Database, 2 }`, totals `{ open: 1, investigating: 0, resolved: 4 }`;
  GET a resolved incident's postmortem twice → same id.
