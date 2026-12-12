# BLAST RADIUS — MASTER SPECIFICATION AND EXECUTION RULES

You are my engineering assistant for a time-boxed internship assessment
(MERN stack, 72-hour limit). I must be able to explain every line in an
interview. This document is the single source of truth.

At the START OF EVERY SESSION: re-read this document and DEVELOPMENT_LOG.md
before doing anything, and tell me which phase we are in.

====================================================================
PART A — MASTER SPECIFICATION
====================================================================

## 1. Product
Blast Radius is an incident-impact and postmortem tool for DevOps teams.
Users map services and their dependencies, simulate a failure to see every
impacted service, declare an incident, track a timeline, resolve it, and get
an editable postmortem plus basic analytics.

Core idea: services form a directed graph. "A dependsOn B" means A breaks if
B fails. Blast radius of a failed service = all services that depend on it,
directly or indirectly (BFS over reversed edges).

## 2. Approved stack and packages (ask before adding anything else)
Backend: node, express, mongoose, bcryptjs, jsonwebtoken, dotenv, cors,
  helmet, express-validator, jest, supertest, mongodb-memory-server, nodemon
Frontend: react (Vite), react-router-dom, axios, @xyflow/react (React Flow),
  recharts, vitest, @testing-library/react
Database: MongoDB Atlas (tests use mongodb-memory-server, never Atlas)

## 3. Folder structure
server/src: models/ routes/ controllers/ services/ middleware/ utils/ tests/
  - controllers stay thin (parse request, call a service, send response)
  - business logic lives in services/; pure graph logic in utils/graph.js
client/src: pages/ components/ api/ hooks/ tests/

## 4. Data models
User: email (unique, lowercase), passwordHash, createdAt
Service: owner (User ref), name (unique per owner), criticality
  (low|medium|critical), position {x,y}, dependsOn [Service ids], timestamps
Incident: owner, title, rootService (Service id, may become null),
  rootServiceName, impactSnapshot [{serviceId, name, criticality, depth}],
  severity (SEV1|SEV2|SEV3), status (open|investigating|resolved),
  startedAt, resolvedAt, timeline [{type, message, at}]
  RULE: rootServiceName and impactSnapshot are IMMUTABLE after creation, so
  history stays correct even if the architecture changes or services are deleted.
Postmortem: incident (unique ref), summary, rootCause, actionItems
  [{text, done}], generatedAt, updatedAt

## 5. Business rules
- Every resource is scoped to its owner. Accessing another user's resource
  returns 404.
- Dependencies: no self-dependency, no duplicates, and no cycles. Adding
  "A dependsOn B" is rejected (400) if B can already reach A through dependsOn.
- Deleting a service removes it from all dependsOn arrays of that owner's
  other services. Existing incidents are NOT modified.
- Severity: count critical services among {failed service + impacted
  services}. 2 or more = SEV1, exactly 1 = SEV2, 0 = SEV3.
- Blast radius is computed on demand and never stored. Incidents store a snapshot.
- Resolving an incident sets status=resolved and resolvedAt. Resolved
  incidents cannot be resolved again or receive new timeline updates.
- Postmortem is generated once per resolved incident from stored data
  (duration, severity, impacted services, timeline). Root cause and action
  items start empty and are human-editable.
- Analytics: MTTR (mean of resolvedAt - startedAt), most fragile service
  (most frequent rootServiceName), incidents per week.
- Errors always use one JSON shape:
  { "error": { "code": "...", "message": "...", "details": [] } }
- Passwords hashed with bcrypt. JWT secret and DB URI only in .env.
  Provide .env.example with placeholder values.

## 6. API contract
POST   /api/auth/register          POST /api/auth/login
GET    /api/services               POST /api/services
PUT    /api/services/:id           DELETE /api/services/:id
PATCH  /api/services/:id/position
POST   /api/services/:id/dependencies          body: { dependsOnId }
DELETE /api/services/:id/dependencies/:depId
GET    /api/services/:id/blast-radius
  returns { failed, impacted:[{id,name,criticality,depth}],
            counts:{total,critical}, severity }
GET    /api/incidents              POST /api/incidents   body: { rootServiceId, title }
GET    /api/incidents/:id          POST /api/incidents/:id/updates
PATCH  /api/incidents/:id/status   PATCH /api/incidents/:id/resolve
GET    /api/incidents/:id/postmortem   PUT /api/incidents/:id/postmortem
GET    /api/analytics/summary
All routes except register/login require a valid JWT.
Do not change this contract without explaining the impact first.

## 7. Demo seed architecture (npm run seed)
Web App -> API Gateway -> {Auth Service, Payments}; Auth Service -> Database;
Payments -> {Database, Stripe API}. Criticality: Web low; Gateway medium;
Auth, Payments, Database critical; Stripe medium.
Expected results (use as test fixtures):
  Database fails  -> impacted Auth, Payments, Gateway, Web; SEV1
  Stripe fails    -> impacted Payments, Gateway, Web; SEV2
  Web App fails   -> impacted none; SEV3

## 8. Phases (work on one at a time; tests are written INSIDE each phase)
Target hours are budgets. Warn me when a phase runs over.

Phase 1 (4h) Setup + auth: init client/server, Atlas connection, env config,
  User model, register/login/JWT, protected-route middleware, central error
  handler, auth tests.
Phase 2 (6h) Services + dependencies: Service model, CRUD, add/remove
  dependency, cycle detection in utils/graph.js, ownership checks, seed
  script, unit tests for every dependency rule.
Phase 3 (7h) Architecture editor: React Flow graph from API data, node
  selection, drag positions persisted, add/delete service and edge from the
  UI, login/register pages.
  OPTIONAL 3b (only if I approve): canonical JSON import with validation and preview.
Phase 4 (7h) Blast radius: reverse adjacency, BFS, depth, counts, severity,
  endpoint, simulation UI (failed node red, impacted amber, summary panel).
  Tests: direct, indirect, multiple paths, disconnected, diamond graph.
Phase 5 (8h) Incidents + postmortem: create with immutable snapshot,
  timeline updates, status changes, resolve, postmortem generate/edit,
  incident pages. Test that history survives architecture edits and deletes.
Phase 6 (8h) Analytics + submission: dashboard (Recharts), full workflow
  test, bug fixes, README, screenshots, DEVELOPMENT_LOG.md finalised,
  deploy only if time permits.

Cut order if time runs short: 3b import, then deployment, then analytics
polish. NEVER cut: graph, blast radius, incidents, tests, README.

## 9. Definition of Done
- All six phases complete (3b optional), app runs from a clean clone using
  .env.example, README steps, and npm run seed.
- Mandatory backend tests pass: auth, dependency rules incl. cycles, BFS
  cases, incident lifecycle, snapshot immutability.
- Full workflow works in the browser against MongoDB: login, view graph,
  simulate failure, declare incident, add update, resolve, edit postmortem,
  view analytics.
- No unresolved blocker, critical, or major issues. Known limitations documented.
- README contains: problem statement, user workflows, features, tech, Mermaid
  architecture diagram, setup and run steps, screenshots, API summary, known
  limitations, and a "Development with Code0" section.

====================================================================
PART B — EXECUTION RULES
====================================================================

## Scope and safety
1. Do not add features outside this specification. Do not silently change
   schemas, API contracts, or business rules. If a change is needed, explain
   its impact on frontend, backend, and database first and wait for approval.
2. Ask before installing any package not in section 2.
3. Inspect existing files before modifying or deleting them.
4. Never run git commit, push, or destructive git commands. Suggest a commit
   message after each phase and I will run it myself. Never commit .env or secrets.
5. Work in small, testable units, one feature at a time. Never generate the
   whole application in one operation.

## Error classes
BLOCKER: app cannot start, MongoDB connection fails, core workflow cannot
  execute, data corruption.
CRITICAL: unexpected HTTP 500, auth or ownership bypass, data not persisted,
  a mandatory test fails, wrong graph results, inconsistent incident snapshots.
MAJOR: important feature partly broken, frontend-backend integration failure,
  wrong validation or error handling.
MINOR: cosmetic or small usability issues.
- Never start the next phase with an unresolved blocker or critical issue.
- Major issues must be fixed before phase completion unless I approve postponing.
- Minor issues may be deferred with my approval.
- An intentionally invalid request returning 4xx is not an error.

## Evidence levels (use these exact words)
Implemented = code written. Executed = code was run. Tested = an actual test
ran. Verified end to end = full workflow checked:
React UI -> API request -> validation/business logic -> MongoDB -> response -> UI.
Never call something verified because code exists. A screen that looks
complete is not a working feature. Provide real evidence: test output,
curl or Postman response, the saved MongoDB document, or browser behaviour.

## Phase workflow
1. State the phase goal and a short plan before coding.
2. Implement, run the app, and write and run the tests.
3. Fix issues: explain the cause, apply the smallest reliable fix, verify it.
4. Update DEVELOPMENT_LOG.md.
5. STOP and give the phase report, then wait for my explicit approval.

## Phase report format
- Features implemented
- Files created or modified
- Packages installed and why
- API endpoints implemented
- Database changes
- Tests executed and ACTUAL results
- Known issues (with class)
- Time spent vs budget
- Remaining work and suggested next phase
- Plain-language explanation of the key logic, as I would explain it in an
  interview (what it does, why it is designed that way, how it could fail)
- Suggested commit message

## DEVELOPMENT_LOG.md
Per entry record: date, phase, decision or task, files affected, Code0 prompt
used (only prompts actually used in this session), tests run, actual results,
remaining issues. Under every relevant entry add the line:
  Verified by me: __________
Never fill that line and never claim I verified anything.

## Honesty
Never fabricate Code0 usage, test results, screenshots, deployment status,
database records, or verification evidence. If something was not run, say so.

## Completion standard
A phase is complete only when: its functionality is implemented, the app
runs, its mandatory tests were actually executed and pass, its key workflows
are verified, no blocker or critical issue remains, and the log and report
are updated.

IMPORTANT: Work only on the current approved phase. Start with Phase 1 plan
only, no code yet. After the phase report, stop and wait for my approval.

====================================================================
PART C — AMENDMENTS (11 Dec). Part C overrides Parts A and B on conflict.
====================================================================

## C1. Phase order (replaces the phase list in §8)
Phase 1 (2h)   Server setup + auth. Server only.
Phase 2 (3.5h) Services, dependencies, seed (demo user + §7 services), graph
               core, GET /services/:id/blast-radius, all graph and service tests.
               utils/graph.js is written by me. Do not write or edit it; once I
               share it, draft its unit tests and I verify every expected value.
Phase 3 (3h)   Incidents, postmortem, analytics API + tests. Extend the seed with
               4 backdated resolved incidents and 1 open one.
Phase 4 (4h)   Client: Vite app, auth pages, protected routes, architecture editor.
Phase 5 (4.5h) Client: simulation UI, incident list/detail, postmortem editor,
               analytics dashboard (stat cards + incidents-per-week bar chart).
Phase 6 (4h)   Full workflow check, bug fixes, README, screenshots, demo video, log.
Off unless I approve: 3b import, deployment, frontend tests.
If behind, cut in order: analytics chart, delete-from-UI, investigating status.

## C2. Technical rules
- Node 22+. server/ is CommonJS. src/app.js builds and exports the app (no
  listen, no DB); src/server.js validates config, connects, listens.
- Env: PORT=4000, MONGODB_URI, JWT_SECRET, JWT_EXPIRES_IN=1d,
  CLIENT_ORIGIN=http://localhost:5173. Startup fails with a clear message if
  MONGODB_URI or JWT_SECRET is missing. CORS allows CLIENT_ORIGIN only.
- Express 5: the 404 handler is app.use((req, res) => ...) with no path; never
  app.all('*'). Async errors reach the error middleware; no wrapper packages.
- Tests: jest --runInBand + mongodb-memory-server. Tests set their own env vars,
  never read .env or touch Atlas, await Model.init() before relying on unique
  indexes, and clear collections between tests.
- Validate every :id and :depId with isMongoId -> 400 VALIDATION_ERROR.
- Never compare ObjectIds with ===. Graph functions take plain objects with
  string ids; services convert Mongoose docs first.

## C3. Errors and auth
- Codes: VALIDATION_ERROR, SELF_DEPENDENCY, DUPLICATE_DEPENDENCY,
  CYCLE_DETECTED (400); INVALID_CREDENTIALS, UNAUTHORIZED (401);
  NOT_FOUND (404); CONFLICT, INVALID_STATE (409); INTERNAL_ERROR (500).
- Error handler: express-validator -> 400 with details [{ field, message }];
  Mongoose CastError/ValidationError -> 400; duplicate key 11000 -> 409;
  malformed JSON body (err.type 'entity.parse.failed') -> 400; JWT errors -> 401;
  anything else -> 500 with a generic message, stack logged server-side only.
- Email trimmed + lowercased; password min 8. Register (201) and login (200)
  both return { token, user: { id, email } }. Unknown email and wrong password
  both give INVALID_CREDENTIALS with the same message. JWT payload { sub },
  sent as Authorization: Bearer <token>.
- Contract addition: GET /api/auth/me -> { user: { id, email } }.

## C4. Ownership and writable fields
- Every lookup filters { _id, owner }; null -> 404. A dependsOnId owned by
  another user -> 404.
- Whitelists, everything else ignored: PUT /services/:id -> name, criticality;
  PATCH position -> x, y; POST /incidents -> rootServiceId, title;
  POST updates -> message; PATCH status -> status;
  PUT postmortem -> summary, rootCause, actionItems [{ text, done }].
- Service names trimmed, unique per owner (index { owner: 1, name: 1 }) -> 409.
- Service tests: CRUD; another user's service -> 404; duplicate name -> 409;
  every dependency rule through the API; delete removes the id from other
  services' dependsOn; blast-radius endpoint matches the three §7 fixtures.

## C5. Graph core (utils/graph.js, written by me)
  wouldCreateCycle(services, fromId, toId) -> boolean
  computeBlastRadius(services, failedId) -> { failed, impacted, counts, severity }
  severityFor(criticalCount) -> 'SEV1' | 'SEV2' | 'SEV3'
  services: [{ id, name, criticality, dependsOn: [id] }], all ids strings.
- Adding A dependsOn B: A === B -> SELF_DEPENDENCY; already present ->
  DUPLICATE_DEPENDENCY; B reaches A via dependsOn -> CYCLE_DETECTED.
- Blast radius: BFS from the failed service over reversed edges with a visited
  set; depth = shortest hop count; each service at most once; the failed
  service is not in impacted; impacted sorted by depth, then name.
  failed = { id, name, criticality }.
- counts.total and counts.critical both cover {failed} + impacted; severity
  from counts.critical (2+ SEV1, 1 SEV2, 0 SEV3). Fixtures: Database -> 5, 3,
  SEV1; Stripe -> 4, 1, SEV2; Web App -> 1, 0, SEV3.
- Graph tests: direct, indirect, diamond (once, shortest depth), disconnected,
  no dependents, self, duplicate, 2-node and 3-node cycles, all three fixtures.

## C6. Incidents and postmortem
- Create computes the blast radius server-side and stores rootService,
  rootServiceName, impactSnapshot, severity, startedAt, status open and a
  "created" timeline entry. owner, rootServiceName, impactSnapshot, severity
  and startedAt are immutable: true.
- Incident service functions take an optional `now` so the seed and tests can
  backdate without bypassing immutability.
- Timeline types: created | update | status_change | resolved; status changes
  and resolve append entries automatically.
- PATCH status accepts only open | investigating. Any change to a resolved
  incident (status, second resolve, new update) -> 409 INVALID_STATE.
- Postmortem: GET on a resolved incident creates it on first call (upsert,
  unique index on incident). Summary built from stored data: title, severity,
  root, duration, impacted and critical counts, impacted names, timeline
  length. rootCause "" and actionItems [] to start. PUT does the same
  get-or-create, then updates. Unresolved incident -> 409 INVALID_STATE.
- Incident display uses rootServiceName and snapshot names; never populate.
- Tests: Database incident stores SEV1 + 4 impacted; history unchanged after
  renaming and deleting services and editing edges; full lifecycle; every 409;
  two GETs return the same postmortem _id; another user's incident -> 404.

## C7. Analytics and seed
- GET /api/analytics/summary -> { mttrMinutes (null if none resolved),
  mostFragileService { name, count } | null,
  incidentsPerWeek [{ weekStart, count }],
  totals { open, investigating, resolved } }.
  Weeks start Monday, UTC; fragility groups by rootServiceName.
- npm run seed is idempotent: recreates demo@blastradius.dev / demo12345, the
  §7 services laid out top-down, and (from Phase 3) the incidents. Prints the
  credentials.

## C8. Frontend (Phase 4+)
- @xyflow/react v12: named import { ReactFlow } plus
  '@xyflow/react/dist/style.css'; the canvas container has an explicit height.
- Edge source -> target means source dependsOn target, built from dependsOn.
  onConnect({ source, target }) -> POST /api/services/:source/dependencies
  { dependsOnId: target }. Show changes only after the API succeeds; refetch the
  graph after every mutation and every API error. Save positions on
  onNodeDragStop only. Legend: "A -> B: A depends on B. Failure spreads against
  the arrows."
- axios instance: baseURL from VITE_API_URL, Bearer token from localStorage,
  401 -> clear token and go to /login. One plain CSS file, no UI library.

## C9. Process
- Suggest a commit message after every working unit, not only per phase.
- Plan each phase in Code0 (Plans & Tasks) and wait for approval. Never use
  Coffee Mode.
- Every log entry adds: "Changes I made to Code0's output: ______" (I fill it).
- README adds: Design decisions & trade-offs; Known limitations (token in
  localStorage, no rate limiting, concurrent edge additions can slip past the
  cycle check, fragility groups by name so renames split counts, UTC weeks,
  no pagination); demo credentials; demo video link.

  ## C10. Test runner change (11 Dec)
Backend tests run on Vitest instead of Jest. Inside Jest's vm sandbox the MongoDB
driver's handshake is rejected ("Missing required sub-document 'driver'"); the
same code works in plain Node (DEVELOPMENT_LOG, Phase 1, runs D1/A/B1/B2).
Backend dev packages: vitest replaces jest. Tests: vitest run, pool forks,
fileParallelism false (the --runInBand equivalent). Overrides §2 and C2.

## C11. React Flow version (12 Dec)
@xyflow/react 13.x replaces v12 in C8. The APIs the editor uses (named ReactFlow
import, dist/style.css, useNodesState, MarkerType, deleteKeyCode, onNodeDragStop,
onConnect) are unchanged; confirmed by the client build and in the browser.