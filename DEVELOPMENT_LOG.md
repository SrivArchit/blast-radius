# Development Log — Blast Radius

Evidence words follow SPEC Part B: Implemented / Executed / Tested / Verified end to end.

---

## 2026-12-11 / 12 — Phase 1: server setup + auth (implemented and tested; awaiting user review)

**Decision / task**
- Phase 1 planned in Code0 (Plans & Tasks) and approved by the user. Plan: Express 5 server,
  config validation, central error handler, User model, register/login/me, 20 auth tests.
- Node was v20.19.0 at first (spec C2 requires 22+); work paused until the machine reported
  v26.15.0.
- Jest `testTimeout` set to 60000: first test run downloaded the MongoDB 8.3.16 binary
  (881.7 MB) for mongodb-memory-server and the DB hook exceeded Jest's 5 s default.
- Tests 18 (unknown route) and 19 (malformed JSON) moved to their own file `app.test.js`
  with no DB setup (user request); shared `expectError` moved to `tests/helpers/expectError.js`.

**Files affected (all new, uncommitted)**
- `server/package.json`, `server/package-lock.json`, `server/.env.example`
- `server/src/app.js`, `server/src/server.js`
- `server/src/utils/config.js`, `server/src/utils/AppError.js`
- `server/src/middleware/errorHandler.js`, `notFound.js`, `validate.js`
- `server/src/models/User.js`, `server/src/services/authService.js`,
  `server/src/controllers/authController.js`, `server/src/routes/authRoutes.js`
- `server/src/tests/setupEnv.js`, `helpers/db.js`, `helpers/expectError.js`,
  `app.test.js`, `auth.test.js`
- `DEVELOPMENT_LOG.md`
- Not yet written: `server/src/middleware/requireAuth.js`, `GET /api/auth/me`, tests 12–17 and 20.

**Packages installed** (all from SPEC §2): express ^5.3.0, mongoose ^9.13.4, bcryptjs ^3.0.3,
jsonwebtoken ^9.0.3, dotenv ^18.0.10, cors ^2.8.6, helmet ^9.0.0, express-validator ^7.3.2;
dev: jest ^30.5.2, supertest ^7.3.2, mongodb-memory-server ^12.0.0, nodemon ^3.1.14.
- `npm install -D` reported **19 moderate severity vulnerabilities**. Left alone for now at the
  user's instruction (no `npm audit fix`).
- npm skipped install scripts for mongodb-memory-server and @parcel/watcher (allowScripts);
  the mongod binary was instead downloaded on the first test run.

**Code0 prompts used**
- "Phase 1: server setup + auth, per C1-C3. Server only. Plan first and wait for my approval. …"
- "retry" (after the Node upgrade)
- "Don't pin yet. First run task 4's command out of order: npm --prefix server start against
  Atlas … Also: move tests 18 and 19 into their own test file with no database setup. Leave
  npm audit alone for now; note the 19 moderate warnings in the log."

**Tests run and actual results**
- Run 1 (`npm --prefix server test`, scaffold only): 2 passed / 2 (tests 18, 19). **Tested.**
- Run 2: 13 failed / 13 — "Exceeded timeout of 5000 ms for a hook" during the 881.7 MB download.
- Run 3 (timeout 60000): 13 failed / 13 — every DB connection rejected:
  `MongooseServerSelectionError: Missing required sub-document 'driver' in the client metadata document`.
- Run 4 (after the split): `app.test.js` 2 passed; `auth.test.js` 13 failed, same `driver`
  error (13 included the not-yet-removed duplicates of 18/19, since deleted; not re-run).
- `npm --prefix server start` against Atlas: config check passed, then
  `[db] MongoDB connection failed: querySrv ENOTFOUND _mongodb._tcp.CLUSTER.mongodb.net`, exit 1.
  **Executed, failed.**

**Diagnosis of the `driver` handshake error (user-approved diagnostics)**

Code0 prompts used:
- "Run the diagnostic now; don't wait for Atlas. Outside Jest, using the 8.3.16 binary already
  downloaded: 1. Start MongoMemoryServer, connect with the plain mongodb driver (MongoClient),
  run ping. 2. Same server, connect with mongoose, run ping. …"
- "Approved: do A now (one-off Jest test, plain MongoClient ping, no setup files, no helpers). …
  If A fails: try B, capped at 15 minutes and two config experiments … If B doesn't fix it
  within that cap: stop and propose switching the backend test runner to Vitest …"

Run D1 — plain Node, outside Jest (`node -e` script in server/). Actual output:
```
node v26.15.0 | mongodb driver 7.9.1 | mongoose 9.13.4
MongoMemoryServer started: mongodb://127.0.0.1:64615/
server version: 8.3.16
1. MongoClient ping: {"ok":1}
2. mongoose ping: {"ok":1}
MongoMemoryServer stopped
```
=> binary 8.3.16 + driver 7.9.1 + mongoose 9.13.4 + Node 26 work together outside Jest.

Run A — one-off Jest test `server/diag/mongo-ping.diag.test.js` (plain MongoClient ping, no
setupFiles, no helpers, inline `--config`, testEnvironment node). Actual result:
```
MongoServerSelectionError: Missing required sub-document 'driver' in the client metadata document
  Cause: MongoServerError: Missing required sub-document 'driver' in the client metadata document
    at executeHandshake (node_modules/mongodb/src/cmap/connect.ts:192:33)
Tests: 1 failed, 1 total
```
=> cause is the Jest environment itself, not our setup files or helpers.

Run B1 (22:44:11) — same test, `sandboxInjectedGlobals: ["Map","Uint8Array","ArrayBuffer",
"DataView","TextEncoder","TextDecoder"]`. Actual result: suite failed to run —
`SyntaxError: Identifier 'TextDecoder' has already been declared` in
`node_modules/streamx/index.js:3` (Jest injects these as module-scope bindings, which collide
with streamx's own `const TextDecoder`). Inconclusive; the ping never ran.

Run B2 (22:44:44) — `sandboxInjectedGlobals: ["Map","Uint8Array","ArrayBuffer","DataView"]`.
Actual result: same `Missing required sub-document 'driver'` error, `Tests: 1 failed, 1 total`.

B stopped at the two-experiment cap. Next step proposed to the user: switch the backend test
runner to Vitest (amends SPEC C2 and the §2 backend list) — awaiting approval, nothing changed.
The diagnostic file `server/diag/mongo-ping.diag.test.js` is kept for that check and will be
deleted afterwards.

**Switch to Vitest (plan revision 2, approved by the user in the Code0 panel)**

Code0 prompt used:
- "Approved: switch the backend test runner to Vitest, checking first. 1. Install vitest and run
  diag/mongo-ping.diag.test.js under Vitest with your proposed config (pool forks,
  fileParallelism false). … 2. Only if the ping passes: uninstall jest, add the config, switch
  the test script, run the full suite … Resubmit the plan with the new commands …"

- `npm --prefix server install -D vitest` → "up to date, audited 223 packages … 2 moderate
  severity vulnerabilities". `server/package.json` already listed `vitest ^5.1.2` and no longer
  listed jest before this command ran (edited outside my session).
- Vitest check: `cd server && npx vitest run diag/mongo-ping.diag.test.js --pool=forks
  --no-file-parallelism --globals` →
  ```
  RUN  v5.1.2 D:/Frigga/blast-radius/server
  Test Files  1 passed (1)
       Tests  1 passed (1)
  Duration  1.13s
  ```
  => same MongoClient ping that failed in Jest passes under Vitest (forks pool).
- `npm --prefix server uninstall jest` → "up to date in 692ms". Mistake: my shell was still
  in `server/`, so it ran against `server/server` and created a stray `server/server/` with an
  empty `package.json` (`{}`) and lockfile. Jest was already absent from `server/node_modules`.
  The stray folder still needs deleting (no approved command for it).
- `server/package.json`: `"jest"` block removed, `test` → `vitest run`.
  New `server/vitest.config.mjs` (node env, globals, pool forks, fileParallelism false,
  setupFiles src/tests/setupEnv.js, include src/tests/**/*.test.js, timeouts 60000).
- `npm --prefix server test` (app 18–19 + auth 1–11) →
  ```
  Test Files  2 passed (2)
       Tests  13 passed (13)
  Duration  4.31s
  ```
  **Tested.**

**requireAuth + GET /api/auth/me**
- Files: `server/src/middleware/requireAuth.js` (new); `authService.js` (+ `getCurrentUser`),
  `authController.js` (+ `me`), `authRoutes.js` (+ `GET /me`), `auth.test.js` (+ tests 12–17, 20).
- `npm --prefix server test` →
  ```
  Test Files  2 passed (2)
       Tests  20 passed (20)
  Duration  5.26s
  ```
  **Tested.** (Auth is not "Verified end to end": there is no client yet.)

**Atlas start, attempt 2 (after the user edited MONGODB_URI)**
- `npm --prefix server start` → actual output:
  ```
  > blast-radius-server@1.0.0 start
  > node src/server.js

  [db] MongoDB connection failed: bad auth : authentication failed

  [exited with code 1]
  ```
  DNS now resolves and the driver reaches Atlas (no `driver` handshake error against Atlas);
  Atlas rejects the username/password in the URI. **Executed, failed.**

**Atlas start, attempt 3 (2026-12-12, after the user reported MONGODB_URI fixed)**
- The user deleted `server/server/` and `server/diag/` themselves (confirmed: neither exists).
- `npm --prefix server start` → actual output:
  ```
  > blast-radius-server@1.0.0 start
  > node src/server.js

  [db] MongoDB connection failed: bad auth : authentication failed

  [exited with code 1]
  ```
  Same as attempt 2. **Executed, failed.**

**Atlas start, attempt 4 (user prompt: "retry")**
- `npm --prefix server start` → actual output:
  ```
  > blast-radius-server@1.0.0 start
  > node src/server.js

  [db] MongoDB connected (host: ac-pq7g4q7-shard-00-02.dypccf0.mongodb.net)
  [server] Listening on port 4000
  ```
  **Executed** against Atlas. (No document was written to Atlas in this phase.)
- `curl -s -i http://localhost:4000/api/nope` → `HTTP/1.1 404 Not Found`, helmet headers present,
  `Access-Control-Allow-Origin: http://localhost:5173`, body
  `{"error":{"code":"NOT_FOUND","message":"Route not found","details":[]}}`
- `curl -s -i http://localhost:4000/api/auth/me` → `HTTP/1.1 401 Unauthorized`, body
  `{"error":{"code":"UNAUTHORIZED","message":"Authentication required","details":[]}}`
- Server stopped afterwards.
- What changed between attempts 3 and 4 was on the user's side (MONGODB_URI / environment);
  no code changed.

**Final Phase 1 state**
- Untracked, uncommitted: `DEVELOPMENT_LOG.md`, `server/` (excluding git-ignored `server/.env`
  and `server/node_modules/`), `.code0/tasks/6b1c03e3d7eb80308e1197a6.md` (written by Code0).
- Tests: 20/20 pass under Vitest (last run: `Test Files 2 passed (2) Tests 20 passed (20)`).
- Time: over the 2h budget. Active time was not measured; recorded timestamps run from before
  22:44 (11 Dec, local) to 00:35 (12 Dec), plus planning and waiting on Node/Atlas fixes.

**Remaining issues**
- RESOLVED (BLOCKER): Atlas connection — attempt 4 connected.
- RESOLVED (CRITICAL): in-memory MongoDB handshake failure inside Jest — fixed by switching the
  backend test runner to Vitest. SPEC C2 / §2 amendment to be written by the user.
- (Superseded by attempt 2) server could not resolve the cluster host in `server/.env`
  (`CLUSTER.mongodb.net`, a placeholder).
- Minor: npm audit warnings in dev dependencies, deferred by user: 19 moderate reported with
  Jest installed; 2 moderate reported after the switch to Vitest.
- RESOLVED (Minor): stray `server/server/` from my misdirected uninstall — deleted by the user,
  together with `server/diag/`.

Verified by me: 12 Dec, Postman against Atlas. Register returned 201 with the email lowercased; GET /api/auth/me with the token returned 200; an empty-body register returned 400 VALIDATION_ERROR with email and password details. In Atlas the users document has a lowercase email, a passwordHash starting with $2, and no password field.

Changes I made to Code0's output: declined running on Node 20 and upgraded to Node 26 (nvm); declined pinning MongoDB 8.0 and asked for Atlas-first and outside-Jest diagnostics instead; approved the switch from Jest to Vitest only after a bare Jest test reproduced the failure; had tests 18-19 moved to their own file with no database; regrouped the suggested commits so server.js lands with app.js; fixed server/.env myself (placeholder host, then a reset database-user password; the "bad auth" failures were the password, not a stale environment variable).

---

## 2026-12-12 — Phase 2: Phase 1 follow-ups, services, dependencies, blast radius, seed (implemented and tested; awaiting user review)

**Decision / task**
- Phase 2 planned in Code0 (Plans & Tasks); revision 2 approved by the user (added: S34 another
  user's service -> 404 on blast-radius; delete order fixed as delete-then-$pull, recorded as a known
  limitation; seed positions top-down). Branch: `code0/c-users-archit-srivastava-code0-plans-blast-radius-phase-2-s`.
- Five Phase 1 review follow-ups first:
  1. errorHandler: any body-parser error with a 4xx status (string `err.type`) keeps that status
     with code VALIDATION_ERROR (was: only `entity.parse.failed`; a 200 KB body gave 500).
  2. Test for an expired token on GET /api/auth/me.
  3. `server/.env.example`: database name `blast_radius`.
  4. `vitest.config.mjs`: testTimeout 15000, hookTimeout 300000.
  5. `.gitignore`: `.code0/`.
- `server/src/utils/graph.js` is written by the user. It was not present when the plan was written
  and was present when the work started; I did not write or edit it. I drafted its unit tests
  (G1–G18) from SPEC §5, §7 and C5; every expected value is for the user to verify.
- Defaults chosen in the plan where §6 is silent (approved with it): responses `{ services }` /
  `{ service }`, 201 on create, 204 with no body on delete; POST accepts name, criticality and
  optional position, not dependsOn; PUT accepts name and/or criticality (at least one); removing a
  dependency that is not there -> 404; names case-sensitive; list sorted by name; seed in
  `server/scripts/`.
- Deviation from the plan text: test 25 builds its ValidationError with `await doc.validate()`
  instead of `validateSync()`, because Mongoose 9 printed a deprecation warning for `validateSync()`.

**Files affected**
- Modified: `.gitignore`, `server/.env.example`, `server/vitest.config.mjs`, `server/package.json`
  (`seed` script), `server/src/app.js` (mount `/api/services`), `server/src/middleware/errorHandler.js`,
  `server/src/tests/app.test.js` (+21, 22), `server/src/tests/auth.test.js` (+23), `DEVELOPMENT_LOG.md`.
- New: `server/src/models/Service.js`, `server/src/services/serviceService.js`,
  `server/src/controllers/serviceController.js`, `server/src/routes/serviceRoutes.js`,
  `server/scripts/seed.js`, `server/src/tests/errorHandler.test.js` (24, 25),
  `server/src/tests/graph.test.js` (G1–G18), `server/src/tests/services.test.js` (S1–S34).
- User's file, not touched by me: `server/src/utils/graph.js`.
- Packages: none added.

**Code0 prompts used**
- "Read docs/SPEC.md (Parts A, B, C; Part C wins on conflicts) and DEVELOPMENT_LOG.md. Tell me which
  phase we are in. Phase 2 per C1, C4, C5 and §7. Plan first and wait for my approval; list every
  file, package and test case. Start with five Phase 1 follow-ups from review … Then Phase 2 …"
- "Before I approve, three small additions to the plan: 1. Confirm GET /api/services/:id/blast-radius
  is in it, with tests for the three §7 fixtures and for another user's service -> 404. 2. Delete
  order: delete the service first, then $pull … Record this as a known limitation (no transaction).
  3. Seed: give the six services positions laid out top-down per C7 …"
- "Run all" on the approved plan (Code0 panel).

**Tests run and actual results** (all `npm --prefix server …`, Vitest 5.1.2, mongodb-memory-server)
- `test -- src/tests/app.test.js src/tests/auth.test.js` → `Test Files 2 passed (2)  Tests 23 passed (23)`. **Tested.**
- `test -- src/tests/errorHandler.test.js` → `Test Files 1 passed (1)  Tests 2 passed (2)`, first run
  with Mongoose's `validateSync()` deprecation warning; after switching to `validate()`, same result
  with no warning. **Tested.**
- `test -- src/tests/graph.test.js` → `Test Files 1 passed (1)  Tests 18 passed (18)`. **Tested**
  (expected values not yet verified by the user).
- `test` (full suite, after the service API) → `Test Files 5 passed (5)  Tests 77 passed (77)  Duration 30.04s`.
- `test` (final run) → `Test Files 5 passed (5)  Tests 77 passed (77)  Duration 24.70s`. **Tested.**
- No test failed in any run.

**Seed against Atlas** (`npm --prefix server run seed`)
- Run 1:
  ```
  [seed] Connected (host: ac-pq7g4q7-shard-00-00.dypccf0.mongodb.net)
  [seed] Created 6 services and 6 dependencies
  [seed] Demo login: demo@blastradius.dev / demo12345
  ```
- Run 2 (idempotency):
  ```
  [seed] Connected (host: ac-pq7g4q7-shard-00-02.dypccf0.mongodb.net)
  [seed] Removed the previous demo user and 6 service(s)
  [seed] Created 6 services and 6 dependencies
  [seed] Demo login: demo@blastradius.dev / demo12345
  ```
  **Executed** against Atlas. I did not inspect the seeded documents in Atlas, and did not call the
  API against Atlas (no running server in this session), so the services API is not
  "Verified end to end" (there is no client yet either).

**Git note**
- After the tasks were marked complete, Code0 created commit `fbf51b1` "Service API" on the branch
  (author Archit Srivastava, trailer "code0 work 6b1ccf39…, task bacb309b"), containing all 17 Phase 2
  files including `server/src/utils/graph.js`. I did not run git commit. This log update is not in it.

**Known limitations (for the README)**
- Delete cascade is two writes with no transaction: the service is deleted first, then its id is
  `$pull`ed from the owner's other services. If the second write fails, dangling ids remain in
  `dependsOn`; graph.js skips ids it cannot find, and the service layer's `toGraphServices` drops them
  too. They would still appear in GET /api/services `dependsOn` arrays.
- Concurrent edge additions can slip past the cycle check (two requests each pass the check before
  either writes). `$addToSet` prevents concurrent duplicates only.

**Remaining issues**
- None of class blocker, critical or major found.
- Minor (from Phase 1, deferred by user): npm audit moderate warnings in dev dependencies.
- Time: Phase 2 budget 3.5h. Active time was not measured; implementation and runs took place
  10:21–10:26 (12 Dec, local) after planning and two plan revisions.


graph.js (server/src/utils/graph.js): drafted with Claude from SPEC C5, outside Code0; checked by me against the §7 fixtures and edge cases (dangling ids, cyclic data, self-dependency, unknown id).

Verified by me: 12 Dec, Postman against Atlas as the seeded demo user. Login returned 200; GET /api/services returned the six §7 services with the expected links, criticalities and top-down positions; blast radius on Database returned SEV1 with Auth Service and Payments at depth 1, API Gateway at depth 2 and Web App at depth 3 (total 5, critical 3); adding "Database dependsOn Web App" returned 400 CYCLE_DETECTED. Checked graph tests G1-G18 against C5 and the §7 fixtures.

Changes I made to Code0's output: before approving the plan I added three requirements (blast-radius tests including another user's service -> 404; delete the service first, then $pull its id, recorded as a known limitation; seed positions laid out top-down); split Code0's single auto-commit "Service API" into seven commits; G1-G18: no expected values changed.

---

## 2026-12-12 — Phase 3: Phase 2 follow-ups, incidents, postmortem, analytics API, seed incidents (implemented and tested; awaiting user review)

**Decision / task**
- Phase 3 planned in Code0 (Plans & Tasks); revision 2 approved by the user and run with "Run all".
  Branch: `code0/c-users-archit-srivastava-code0-plans-blast-radius-phase-3-i`. Plan copied to
  `docs/code0-plans/phase-3.md`.
- Three Phase 2 review follow-ups first:
  1. Graph tests G19–G21 (dangling dependsOn id skipped; both functions terminate on data that
     already has a cycle; `computeBlastRadius` throws on an unknown failedId). All three passed on
     the first run; `server/src/utils/graph.js` was not edited.
  2. Service name at most 60 characters (after trim), on POST and PUT (shared `nameRule`) and in
     the Mongoose schema (`maxlength: 60`). Tests S35–S37.
  3. Seed re-run deletes the demo user's postmortems (found through the user's incident ids, since
     Postmortem has no owner field), incidents, services, then the user.
- **Schema addition to SPEC §4, approved by the user (plan revision 2):** Incident has
  `rootServiceCriticality` (required, immutable, set from the blast radius's `failed.criticality`).
  The postmortem summary prints `Root service: <name> (<criticality>).` so the severity can be
  explained from the summary (the impact snapshot holds impacted services only).
- Defaults approved with the plan (SPEC silent): impactSnapshot excludes the root; responses
  `{ incidents }` / `{ incident }` / `{ postmortem }`, POST incident and POST update 201; length limits
  title 120, update 1000, postmortem summary/rootCause 5000, action item 300, at most 50 items;
  PATCH status to the current status is a 200 no-op without a timeline entry; PATCH status
  `resolved` is 400 (validation before state); deleting a service leaves `rootService` dangling
  (§5); MTTR rounded to whole minutes; fragility over all incidents, ties A→Z; weeks zero-filled
  from the first incident's week to the current week, `weekStart` as `YYYY-MM-DD` (UTC Monday).
- Incident writes (update, status, resolve) are single conditional `findOneAndUpdate`s (filter
  includes the allowed status), so a concurrent resolve cannot be followed by an update; when the
  filter misses, a re-read decides 404 vs 409.
- Every incident service function that writes takes an optional `now`; the seed and tests use it to
  backdate. Controllers never pass it.
- Small deviations from the plan text:
  - Postmortem upsert: `incident` is not repeated in `$setOnInsert` (MongoDB copies it from the
    equality filter on insert).
  - PUT postmortem trims `summary` and `rootCause` (the plan only said isString + max length).
  - `impactSnapshot` has no `required` (an empty snapshot is valid, e.g. Web App).
  - The seed was also run once at the end of task 4 and once at the end of task 8 (not only in
    task 9), to check each seed change against Atlas when it was made.

**Files affected**
- Modified: `server/src/models/Service.js`, `server/src/routes/serviceRoutes.js`, `server/src/app.js`
  (mount `/api/incidents`, `/api/analytics`), `server/scripts/seed.js`,
  `server/src/tests/graph.test.js` (+G19–G21), `server/src/tests/services.test.js` (+S35–S37),
  `DEVELOPMENT_LOG.md`.
- New: `server/src/models/Incident.js`, `server/src/models/Postmortem.js`,
  `server/src/services/incidentService.js`, `server/src/services/postmortemService.js`,
  `server/src/services/analyticsService.js`, `server/src/controllers/incidentController.js`,
  `server/src/controllers/postmortemController.js`, `server/src/controllers/analyticsController.js`,
  `server/src/routes/incidentRoutes.js`, `server/src/routes/analyticsRoutes.js`,
  `server/src/tests/helpers/demo.js`, `server/src/tests/incidentModel.test.js` (M1–M6),
  `server/src/tests/incidents.test.js` (I1–I15), `server/src/tests/postmortem.test.js` (P1–P10),
  `server/src/tests/analytics.test.js` (A1–A8), `docs/code0-plans/phase-3.md`.
- User's file, not touched: `server/src/utils/graph.js`.
- Packages: none added.

**Code0 prompts used**
- "Read docs/SPEC.md (Parts A, B, C; Part C wins on conflicts) and DEVELOPMENT_LOG.md. Tell me which
  phase we are in. Phase 3 per C1, C6 and C7: incidents, postmortem and analytics API, plus incidents
  in the seed. Plan first and wait for my approval; list every file and test case. Split the plan
  into tasks that each match one commit … Start with three Phase 2 follow-ups from review … Then
  Phase 3 … After implementing: run the tests and show the real output, run the seed twice against
  Atlas and show its output, update DEVELOPMENT_LOG.md, give the Part B report with exact git add
  lists per commit, then stop."
- "One change before I approve: Add rootServiceCriticality to Incident (required, immutable, set from
  failed.criticality at creation) and include it in toPublicIncident. Use it in the postmortem
  summary as "Root service: <name> (<criticality>)." … Update I1, M2/M4 and P1 for the new field.
  Keep every other default as proposed. Resubmit and I'll approve."
- "Run all" on the approved plan (Code0 panel).

**Tests run and actual results** (all `npm --prefix server …`, Vitest 5.1.2, mongodb-memory-server)
- `test -- src/tests/graph.test.js` → `Test Files 1 passed (1)  Tests 21 passed (21)`. **Tested**
  (G19–G21 expected values for the user to verify).
- `test -- src/tests/services.test.js` → `Test Files 1 passed (1)  Tests 37 passed (37)`. **Tested.**
- `test -- src/tests/incidentModel.test.js` → `Test Files 1 passed (1)  Tests 6 passed (6)`.
  **Tested** (M3: an in-place edit of a snapshot element is ignored on save; M4: `$set` on the six
  immutable fields is stripped).
- `test -- src/tests/incidents.test.js`, run 1 → `Tests 1 failed | 14 passed (15)`. I6 failed
  because the test compared the service's return value (Date objects) with the API's JSON (ISO
  strings) — a bug in the test, not the code. Fixed by comparing with the JSON form. Run 2 →
  `Test Files 1 passed (1)  Tests 15 passed (15)`. **Tested.**
- `test -- src/tests/postmortem.test.js` → `Test Files 1 passed (1)  Tests 10 passed (10)`. **Tested.**
- `test -- src/tests/analytics.test.js` → `Test Files 1 passed (1)  Tests 8 passed (8)`. **Tested.**
- `test` (full suite, final) →
  ```
  Test Files  9 passed (9)
       Tests  122 passed (122)
  Duration  29.58s
  ```
  **Tested.**

**Seed against Atlas** (`npm --prefix server run seed`)
- After task 4 (cleanup only, no incidents seeded yet):
  ```
  [seed] Connected (host: ac-pq7g4q7-shard-00-02.dypccf0.mongodb.net)
  [seed] Removed the previous demo user, 6 service(s), 0 incident(s) and 0 postmortem(s)
  [seed] Created 6 services and 6 dependencies
  [seed] Demo login: demo@blastradius.dev / demo12345
  ```
- After task 8:
  ```
  [seed] Connected (host: ac-pq7g4q7-shard-00-00.dypccf0.mongodb.net)
  [seed] Removed the previous demo user, 6 service(s), 0 incident(s) and 0 postmortem(s)
  [seed] Created 6 services and 6 dependencies
  [seed] Created 5 incidents (4 resolved, 1 open)
  [seed] Demo login: demo@blastradius.dev / demo12345
  ```
- Task 9, run 1:
  ```
  [seed] Connected (host: ac-pq7g4q7-shard-00-01.dypccf0.mongodb.net)
  [seed] Removed the previous demo user, 6 service(s), 5 incident(s) and 0 postmortem(s)
  [seed] Created 6 services and 6 dependencies
  [seed] Created 5 incidents (4 resolved, 1 open)
  [seed] Demo login: demo@blastradius.dev / demo12345
  ```
- Task 9, run 2 (idempotency): same output as run 1 (host `…shard-00-00…`), again removing 6
  services and 5 incidents.
- **Executed** against Atlas. Not exercised against Atlas: deleting a non-zero number of
  postmortems (no postmortem existed on Atlas, since none is seeded and no API call was made).
  I did not inspect the documents in Atlas and did not call the API against Atlas (no running
  server in this session), so nothing in this phase is "Verified end to end" (there is no client yet).
  Expected by hand on a fresh seed: analytics mttrMinutes 55, mostFragileService Database (2),
  totals open 1 / investigating 0 / resolved 4.

**Git note**
- Despite one task per commit in the plan, Code0 created a single commit `e364a2c`
  "feat(server): analytics summary" (11:45:05, trailer "code0 work 6b1ce133…, task 52dd8193")
  containing all 21 code and test files of tasks 1–8. I did not run git commit. This log entry and
  `docs/code0-plans/phase-3.md` are not in it (uncommitted).
- To get one commit per unit: `git reset 2f9f70d` (keeps every change in the working tree), then the
  per-commit `git add` lists in the phase report. Three files span two commits
  (`server/scripts/seed.js`, `server/src/app.js`, `server/src/routes/incidentRoutes.js`) and need
  `git add -p`.

**Known limitations (for the README)**
- Fragility groups by `rootServiceName`, so incidents before and after a rename count separately (C9).
- An incident's `rootService` keeps the id of a deleted service (dangling); display uses
  `rootServiceName` only.
- Mongoose `immutable` stops `save()` and `findOneAndUpdate`/`updateOne`; it does not stop writes
  through the raw MongoDB driver or `overwriteImmutable` (nothing in the app uses either).
- Analytics weeks are UTC Mondays (C9); no pagination on GET /api/incidents (C9).

**Remaining issues**
- None of class blocker, critical or major found.
- Minor (from Phase 1, deferred by user): npm audit moderate warnings in dev dependencies.
- Time: Phase 3 budget 3h. Active time was not measured; implementation and runs took place
  11:37–11:46 (12 Dec, local) after planning and one plan revision.

Verified by me: 12 Dec, Postman against Atlas as the demo user after a fresh seed. GET /api/analytics/summary returned mttrMinutes 55, most fragile Database (2), totals 1 open / 0 investigating / 4 resolved; GET /api/incidents returned 5 incidents, newest first; GET postmortem on a resolved Database incident twice returned the same id, with "Root service: Database (critical)" in the summary; POST update on a resolved incident returned 409 INVALID_STATE; re-running the seed removed 1 postmortem. Checked G19-G21 expected values by hand.

Changes I made to Code0's output: before approving, added rootServiceCriticality to Incident (immutable) and to the postmortem summary so every severity can be explained; split Code0's single auto-commit into six commits; G19-G21: no expected values changed.

---

## 2026-12-12 — Phase 4: requireAuth follow-up, client scaffold, auth pages, protected route, architecture editor (implemented, tested on the server, built on the client; awaiting user review)

**Decision / task**
- Phase 4 planned in Code0 (Plans & Tasks); revision 2 approved by the user and run with "Run all".
  Branch: `code0/c-users-archit-srivastava-code0-plans-blast-radius-phase-4-c`. Plan copied to
  `docs/code0-plans/phase-4.md`.
- Backend follow-up from the user's Phase 3 verification: `requireAuth` now checks that the token's
  user still exists (`User.exists`) and answers 401 UNAUTHORIZED otherwise. Before, a deleted user's
  token (e.g. the demo user's after a reseed) got 200 with empty data and could create services
  owned by nobody. Applies to every protected route (services, incidents, analytics, `/auth/me`).
- Client written by hand in `client/` (no `create-vite`): Vite + React (JavaScript), one axios
  instance, login/register pages, protected `/`, architecture editor (C8), one plain CSS file.
- Revision 2 changes (user): `VITE_API_URL` falls back to `http://localhost:4000/api`; editor data
  logic in `src/hooks/useServices.js`; header shows "Signed in as <email>" from `GET /api/auth/me`
  (new `AppHeader.jsx`).
- Defaults approved with the plan (SPEC silent): S38–S39 live in `services.test.js`; 401 redirect is
  a full page load to `/login` (login/register 401s are shown on the form instead); one Save button
  for name + criticality; delete asks `window.confirm`; a new node is placed right of the rightmost
  node (`maxX + 220, y 0`).
- **Deviation from SPEC C8 — approved by the user (12 Dec, after the phase report): keep
  `@xyflow/react` 13.1.0; the user adds the SPEC amendment.** C8 says `@xyflow/react` v12; npm installed
  **13.1.0** (latest). I had no approved command to pin v12. Every API C8 and the plan use is present
  in 13.1.0's type definitions (named `ReactFlow`, `@xyflow/react/dist/style.css`, `useNodesState`,
  `MarkerType`, `Background`, `Controls`, `deleteKeyCode: KeyCode | null`,
  `OnNodeDrag = (event, node, nodes)`, `OnConnect = (connection)`), and the build passes. Nothing is
  verified in a browser yet.
- Small deviations from the plan text:
  - `CRITICALITIES` is exported from `src/api/services.js` (shared by the panel, the add form and the
    legend) instead of repeating the list three times.
  - `onNodeDragStop` saves every node in a multi-selection drag (its third argument) and skips nodes
    whose position did not change.
  - `useServices` applies only the newest load's response (a counter), so a slow older refetch cannot
    overwrite a newer one after quick successive changes.
  - Canvas height is `calc(100vh - 56px header - 32px padding)`, min 480px (plan said 100vh − 140px).
  - The panel has a × close button; an empty graph shows "No services yet. Add one on the left."

**Files affected**
- Modified: `server/src/middleware/requireAuth.js`, `server/src/tests/services.test.js` (+S38, S39),
  `DEVELOPMENT_LOG.md`.
- New: `client/package.json`, `client/package-lock.json`, `client/vite.config.js`, `client/index.html`,
  `client/.env.example`, `client/src/main.jsx`, `client/src/App.jsx`, `client/src/styles.css`,
  `client/src/api/client.js`, `client/src/api/auth.js`, `client/src/api/services.js`,
  `client/src/hooks/useServices.js`, `client/src/components/AppHeader.jsx`,
  `client/src/components/ArchitectureGraph.jsx`, `client/src/components/ServicePanel.jsx`,
  `client/src/components/AddServiceForm.jsx`, `client/src/components/Legend.jsx`,
  `client/src/components/ProtectedRoute.jsx`, `client/src/components/AuthForm.jsx`,
  `client/src/pages/EditorPage.jsx`, `client/src/pages/LoginPage.jsx`,
  `client/src/pages/RegisterPage.jsx`, `docs/code0-plans/phase-4.md`.
- Not committed (git-ignored): `client/node_modules/`, `client/dist/`.
- User's file, not touched: `server/src/utils/graph.js`.

**Packages installed** (client only; all from SPEC §2; `npm --prefix client ls --depth=0`)
- dependencies: react@19.3.1, react-dom@19.3.1, react-router-dom@7.18.7, axios@1.22.0,
  @xyflow/react@13.1.0 (see deviation above).
- devDependencies: vite@8.4.2, @vitejs/plugin-react@6.3.1.
- `npm --prefix client install react react-dom react-router-dom axios @xyflow/react` →
  "added 53 packages, and audited 71 packages in 8s … found 0 vulnerabilities".
  `npm --prefix client install -D vite @vitejs/plugin-react` → "up to date, audited 71 packages in 1s
  … found 0 vulnerabilities". Observed: `vite` and `@vitejs/plugin-react` were already listed in
  `client/package.json` right after the first command, before I ran the second; I did not add them by
  hand and cannot say from here what added them.

**Code0 prompts used**
- "Read docs/SPEC.md (Parts A, B, C; Part C wins on conflicts) and DEVELOPMENT_LOG.md. Tell me which
  phase we are in. Phase 4 per C1 and C8: the client (Vite + React, JavaScript), auth pages, protected
  routes and the architecture editor. Plan first and wait for my approval; list every file and
  package. First, one backend follow-up … requireAuth: after verifying the token, check the user still
  exists … Then the client in client/ … Frontend tests stay off (C1). After implementing: run the
  server tests and npm --prefix client run build and show the real output, update DEVELOPMENT_LOG.md,
  give the Part B report with exact git add lists per commit, and a step-by-step browser checklist …"
- "Three small changes, then resubmit and I'll approve: 1. api/client.js: if VITE_API_URL is unset,
  fall back to http://localhost:4000/api … 2. Move the editor's data logic … into
  src/hooks/useServices.js … 3. The header shows "Signed in as <email>" from GET /api/auth/me on load …"
- "Run all" on the approved plan (Code0 panel).

**Tests run and actual results**
- `npm --prefix server test -- src/tests/services.test.js` →
  `Test Files 1 passed (1)  Tests 39 passed (39)  Duration 37.21s`. **Tested** (S38, S39 new).
- `npm --prefix server test` →
  ```
  Test Files  9 passed (9)
       Tests  124 passed (124)
  Duration  27.72s
  ```
  **Tested.**
- `npm --prefix client run build`, run 1 → refused before building:
  `Error: Found another Vite build process for this project (PID 25288).` I had not started another
  build; not investigated further (no approved command for it).
- `npm --prefix client run build`, run 2 →
  ```
  vite v8.4.2 building client environment for production...
  ✓ 116 modules transformed.
  dist/index.html                   0.39 kB │ gzip:   0.26 kB
  dist/assets/index-Dj1EbI2_.css   19.97 kB │ gzip:   3.77 kB
  dist/assets/index-BnJqybmJ.js   577.13 kB │ gzip: 191.95 kB
  (!) Some chunks are larger than 500 kB after minification. …
  [MODULE_LEVEL_DIRECTIVE] The semantics of the module level directive "use no memo" in
  "node_modules/react-compiler-runtime/dist/index.js" may not be preserved when bundling.
  ✓ built in 192ms
  ```
  **Executed** (builds). Two warnings, both Minor: bundle > 500 kB (one chunk, no code splitting);
  the directive warning comes from `react-compiler-runtime`, a dependency of @xyflow/react 13.
- No frontend tests (C1). The client was **not** run in a browser in this session (no approved
  command to start the server or the dev server), so nothing in Phase 4 is "Verified end to end".

**Git note**
- Code0 again created a single commit, `9a719a3` "feat(client): architecture editor" (15:51:55,
  trailer "code0 work 6b1d18ff…, task 0604ad37"), containing all 24 code files of tasks 1–4
  (server fix, tests and the whole client). I did not run git commit. This log entry and
  `docs/code0-plans/phase-4.md` are not in it (uncommitted).
- To get one commit per unit: `git reset 6e27af4` (keeps every change in the working tree), then the
  per-commit `git add` lists in the phase report. No file spans two commits.

**Known limitations (for the README)**
- `requireAuth` reads the user on every protected request (one indexed `_id` lookup).
- Token in localStorage (C9). The 401 redirect is a full page reload.
- The client bundle is one 577 kB chunk (no code splitting).
- A drag moves the node on screen before the API answers (inherent to dragging); the position is
  saved on drop and an API error snaps it back on the refetch. Every other change appears only after
  the API accepts it.

**Remaining issues**
- RESOLVED (decision): `@xyflow/react` 13.1.0 instead of C8's v12 — the user approved keeping 13 and
  will write the SPEC amendment. No pin to 12; no code changed.

**Follow-up: fixes from the user's browser check**

Code0 prompt used:
- "Browser check found these; fix them, rebuild, and report: 1. The React Flow canvas renders dark
  while the rest of the app is light. Set colorMode="light" on ReactFlow (or remove any system/dark
  setting). 2. The zoom controls (bottom-left) show as solid blue blocks without icons: the app's
  global button styles override React Flow's control buttons. Scope the app's button styles so
  .react-flow__controls-button keeps React Flow's look. 3. <add any step above that didn't behave as
  described>" (item 3 arrived as the unfilled template line; nothing was done for it).

1. Dark canvas (Minor). Cause: React Flow 13's stylesheet sets `color-scheme: light dark` on
   `.react-flow` and colours everything with `light-dark()`, so the canvas follows the OS theme.
   v13 has no `colorMode` prop (v12 had it); its replacement is `forceColorMode: 'light' | 'dark'`
   (`index.d.ts`: "Forces a color scheme on the flow container via class name"), which adds the
   `.light` class that sets `color-scheme: light`. Fix: `forceColorMode="light"` on `<ReactFlow>` in
   `client/src/components/ArchitectureGraph.jsx`.
2. Blue control buttons without icons (Minor). Cause: React Flow's CSS is inside `@layer xyflow`, and
   unlayered rules beat layered ones regardless of specificity, so the app's global `button { … }`
   replaced the controls' background, border and padding. Fix: in `client/src/styles.css` the base
   button rules now target `button:not(.react-flow__controls-button)` (and its `:disabled`).
   `button.danger`, `button.link-button` and `.dep-list button` are unchanged; they come later with
   equal or higher specificity, so they still win.
- `npm --prefix client run build` →
  ```
  vite v8.4.2 building client environment for production...
  ✓ 116 modules transformed.
  dist/index.html                   0.39 kB │ gzip:   0.26 kB
  dist/assets/index-CREF3stH.css   20.04 kB │ gzip:   3.78 kB
  dist/assets/index-P1rT8WKl.js   577.15 kB │ gzip: 191.96 kB
  ✓ built in 1.38s
  ```
  Same two warnings as before (chunk > 500 kB; "use no memo" directive). **Executed** (builds). Not
  checked in a browser by me; to be re-checked by the user.

**Follow-up: nodes cannot be dragged (MAJOR, found in the user's browser check)**

Code0 prompt used:
- "Bug found in the browser check: nodes cannot be dragged. Clicking a node selects it (it
  highlights), but press-and-drag on the node body does not move it, and no PATCH …/position request
  is sent. Diagnose before changing anything: - is onNodesChange passed to ReactFlow, and does it
  apply 'position' and 'dimensions' changes (only 'remove' should be dropped)? - are the nodes given to
  ReactFlow the useNodesState state …? - does anything re-sync nodes from services while a drag is in
  progress? - does any CSS rule or "nodrag" class on the node content block dragging? Tell me the
  cause, apply the smallest fix, rebuild, and give me the steps to re-check. Console errors (if any):
  <paste here>" (no console output was pasted).

Diagnosis (from the code and React Flow 13.1.0's own types and source, not from a browser):
- `onNodesChange` is passed (`handleNodesChange`), but it called `changes.filter(...)`. In v13
  `OnNodesChange = (changes: NodeChangeset) => void` (`@xyflow/react/dist/index.d.ts:18`);
  `NodeChangeset` is a class with `add`, `remove`, `getByType`, `toArray`, `applyTo` and an iterator,
  and **no `filter`** (`@xyflow/system/dist/index.d.ts:1929–2070`). So every change event threw
  `TypeError: changes.filter is not a function` before anything was applied: position changes never
  reached the nodes, the node never moved, and `onNodeDragStop` saw an unchanged position, so no PATCH
  was sent. **This is the cause.** It is a v12 → v13 API change; I wrote the handler to the v12 shape.
- Nodes given to `ReactFlow` are the `useNodesState` state: yes.
- Re-sync during a drag: no. Nodes are rebuilt from `services` only when `services` changes, i.e.
  after a refetch; nothing refetches during a drag.
- CSS / `nodrag`: no `nodrag` class anywhere; no `pointer-events` or `user-select` rule on nodes. The
  only overlay (`.canvas-message`) has `pointer-events: none` and shows only for an empty graph.
- Not explained without a browser: why the click still highlighted the node (v13 may track selection
  and measured size outside the user's nodes array).

Fix (`client/src/components/ArchitectureGraph.jsx`, `handleNodesChange` only): drop the changeset's
`remove` changes with its own API (`for (const c of changes.getByType('remove')) changes.remove(c)`;
`getByType` returns a fresh array and `remove` matches by reference, checked in
`@xyflow/system/dist/index.js:3901–4020`), then pass the changeset to `onNodesChange`.
- `npm --prefix client run build` → `✓ 116 modules transformed … dist/assets/index-BuMbLyFm.js
  577.17 kB … ✓ built in 252ms`, same two warnings. **Executed** (builds). Not checked in a browser by
  me; to be re-checked by the user.
- Minor: the two build warnings above.
- Minor (from Phase 1, deferred by user): npm audit moderate warnings in server dev dependencies
  (client install reported 0 vulnerabilities).
- Time: Phase 4 budget 4h. Active time was not measured; implementation and runs took place
  15:46–15:55 (12 Dec, local) after planning and one plan revision.


Verified by me: 12 Dec, browser checklist in Chrome (DevTools Network open) against Atlas after a fresh seed: / redirects to /login; wrong password and duplicate email show their messages; demo login shows "Signed in as demo@blastradius.dev"; six colour-coded nodes with six arrows laid out top-down; dragging sends one PATCH on drop and the position survives a reload; add, rename, criticality change and delete work; connecting Payments to a new service adds the edge; Database -> Web App shows the cycle error and no edge appears; Delete/Backspace does nothing; with the server stopped the banner says "Cannot reach the API"; logout clears the token; after a reseed, a reload sends me to /login.

Changes I made to Code0's output: before approving, asked for an API base-URL fallback, a useServices hook (spec §3 hooks/ folder) and the signed-in email in the header; approved @xyflow/react 13 instead of 12 (spec amendment C11); split Code0's single auto-commit into five commits.

---

## 2026-12-12 — Phase 5: simulation UI, incident pages, postmortem editor, analytics dashboard (implemented, client built, server tests pass; not run in a browser; awaiting user review)

**Decision / task**
- Phase 5 planned in Code0 (Plans & Tasks); revision 2 approved by the user and run with "Run all".
  Branch: `code0/c-users-archit-srivastava-code0-plans-blast-radius-phase-5-c`. Plan copied to
  `docs/code0-plans/phase-5.md`.
- Client only. **No server change**: every endpoint used (blast-radius, incidents, updates, status,
  resolve, postmortem, analytics summary) already existed and was tested in Phases 2–3.
- Revision 2 (user): all three new routes (`/incidents`, `/incidents/:id`, `/analytics`) go into
  `App.jsx` in the analytics task, so every file belongs to exactly one commit. Consequence: the
  incident pages written in task 3 were first compiled by the task 4 build.
- Defaults approved with the plan (SPEC silent), as numbered there:
  1. A simulation is cleared by any *successful* add, rename/criticality save, delete, connect or
     disconnect; not by a drag (positions do not change the blast radius) and not by a failed edit.
  2. Declare title prefilled `"<service> failure"`, editable, required, max 120; success opens the
     new incident's page.
  3. While simulating: failed node solid red, impacted amber, all other nodes and the edges touching
     them at 30% opacity (overrides the criticality colours); the summary panel has a colour key.
  4. Summary panel in the right-hand column under the service panel; the column shows while a service
     is selected or a simulation is active.
  5. Postmortem edits stay in the form until Save (one PUT with summary, rootCause and the whole
     actionItems list).
  6. Incident writes show the incident from the response; after any error the message is shown and
     the incident is refetched (so a 409 INVALID_STATE from another tab also hides the controls).
  7. One status toggle button ("Mark investigating" / "Mark open"); Resolve asks `window.confirm`.
  8. Duration "1h 25m" / "45m" for resolved incidents, "Ongoing" otherwise; dates in the browser's
     locale; chart weeks shown as the API's `YYYY-MM-DD` Monday (UTC).
  9. Timeline in stored order (oldest first).
  10. **Addition to SPEC §3's client layout:** `client/src/utils/format.js` (date and duration helpers).
  11. The editor's inline error banner became `components/ErrorBanner.jsx`, reused by every page.
- Small deviations from the plan text:
  - Default 5 said the form shows "Saved at <time>". Built as: the card always shows "Generated <time> ·
    last saved <time>", and the Save row shows "Saved." after a successful save and "Unsaved changes"
    while the form differs from what was loaded.
  - The server's length limits (title 120, update 1000, postmortem text 5000, action item 300, 50 items)
    are exported as constants from `client/src/api/incidents.js` and used as `maxLength` on the forms.
  - If "Simulate failure" itself fails (e.g. the service was deleted in another tab), any earlier result
    is dropped and the message is shown in the page's error banner (there is no summary panel to put it in).
  - `.right-column .panel { align-self: stretch }`: `.panel` has `align-self: start` for the editor grid,
    which inside the new flex column would have shrunk the panels to their content width.
  - `App.jsx` lists the four protected routes in one array instead of four repeated `<Route>` blocks.
  - Chart styling follows the dataviz guidance: one series, so one colour and no legend; 4 px rounded
    bar tops; horizontal grid only; hover tooltip ("Week of <date>: N incidents"). Colours are the
    app's existing `--accent`, `--muted` and `--border` values (no palette validator run: single series,
    and no approved command for it).

**Files affected**
- Modified: `client/package.json`, `client/package-lock.json` (recharts), `client/src/App.jsx`,
  `client/src/styles.css`, `client/src/api/services.js`, `client/src/hooks/useServices.js`,
  `client/src/components/AppHeader.jsx`, `client/src/components/ArchitectureGraph.jsx`,
  `client/src/components/ServicePanel.jsx`, `client/src/pages/EditorPage.jsx`, `DEVELOPMENT_LOG.md`.
- New: `client/src/api/incidents.js`, `client/src/api/analytics.js`, `client/src/utils/format.js`,
  `client/src/hooks/useSimulation.js`, `useIncidents.js`, `useIncident.js`, `usePostmortem.js`,
  `useAnalytics.js`, `client/src/components/ErrorBanner.jsx`, `Badges.jsx`, `SimulationPanel.jsx`,
  `ImpactTable.jsx`, `Timeline.jsx`, `IncidentControls.jsx`, `PostmortemEditor.jsx`, `StatCard.jsx`,
  `IncidentsPerWeekChart.jsx`, `client/src/pages/IncidentsPage.jsx`, `IncidentDetailPage.jsx`,
  `AnalyticsPage.jsx`, `docs/code0-plans/phase-5.md`.
- Not touched: everything under `server/` (incl. the user's `server/src/utils/graph.js`), `client/.env*`.

**Packages installed** (client; SPEC §2)
- recharts@3.11.3 (dependencies). Peer dependencies: react, react-dom, react-is (all `… || ^19.0.0`);
  `react-is` is installed transitively and is not in `package.json`.
- Observed: when task 2 started, `client/package.json` already listed `"recharts": "^3.11.3"`, the
  lockfile had +346 lines, and `client/node_modules/recharts` existed — before I ran any install. I did
  not add it and cannot say from here what installed it (same pattern as vite in Phase 4).
- `npm --prefix client install recharts` (task 4) → "up to date, audited 103 packages in 2s … found 0
  vulnerabilities" (Phase 4: 71 packages).
- `npm --prefix client ls --depth=0` → @vitejs/plugin-react@6.3.1, @xyflow/react@13.1.0, axios@1.22.0,
  react-dom@19.3.1, react-router-dom@7.18.7, react@19.3.1, recharts@3.11.3, vite@8.4.2.

**Code0 prompts used**
- "Read docs/SPEC.md (Parts A, B, C; Part C wins on conflicts) and DEVELOPMENT_LOG.md. Tell me which
  phase we are in. Phase 5 per C1, C6, C7 and C8: simulation UI, incident pages, postmortem editor,
  analytics dashboard. Client only unless a server change is unavoidable (explain first). Plan first and
  wait for my approval; list every file and package. Package: recharts only (§2). Nothing else. …
  Frontend tests stay off (C1). After implementing: run the server tests and the client build and show
  the real output, update DEVELOPMENT_LOG.md, give the Part B report with exact git add lists per commit,
  and a step-by-step browser checklist for the full workflow … Then stop."
- "One change, then resubmit and I'll approve: put all of App.jsx's new routes (/incidents,
  /incidents/:id, /analytics) in the analytics task, so every file belongs to exactly one commit and no
  git add -p is needed. Everything else as proposed, including defaults 1-11."
- "Run all" on the approved plan (Code0 panel).

**Tests run and actual results**
- `npm --prefix client run build` after task 1 → `✓ 116 modules transformed … index-BKrDoUW-.js 577.45 kB
  … ✓ built in 725ms` (new API/util/component files not imported yet, so not compiled).
- After task 2 → `✓ 121 modules transformed … index-nSUnQAHp.js 581.74 kB … ✓ built in 361ms`.
- After task 3 → `✓ 121 modules transformed`, identical output hashes (incident pages not routed yet).
- After task 4 →
  ```
  vite v8.4.2 building client environment for production...
  ✓ 734 modules transformed.
  dist/index.html                   0.40 kB │ gzip:   0.27 kB
  dist/assets/index-JpzYv95L.css   25.15 kB │ gzip:   4.76 kB
  dist/assets/index-1bP7M935.js   998.51 kB │ gzip: 309.95 kB
  ✓ built in 644ms
  ```
  Same two warnings in every build: chunk > 500 kB; "use no memo" directive in react-compiler-runtime.
  **Executed** (builds).
- `npm --prefix server test` →
  ```
  Test Files  9 passed (9)
       Tests  124 passed (124)
  Duration  68.40s (tests 81%, import 18%)
  ```
  **Tested** (no server change; regression run only).
- No frontend tests (C1). The client was **not** run in a browser in this session (no approved command
  to start the server or the dev server), so nothing in Phase 5 is "Verified end to end".

**Git note**
- This time Code0 created one commit per task, but each commit holds the *next* task's work under the
  previous task's name (all with trailer "code0 work 6b1d2cd7…"):
  - `7fd9f6c` "Shared pieces + navigation" (task 50e930ae): tasks 1 **and** 2, plus recharts in
    `package.json` / lockfile (16 files).
  - `91eb53c` "Simulation on the editor" (task 7a39b92b): task 3's 9 files (incident hooks, components, pages).
  - `1c71420` "Incident pages + postmortem editor" (task 6c6dd1ac): task 4's 5 files (analytics + `App.jsx`).
  I did not run git commit. No file is in two commits. This log entry and `docs/code0-plans/phase-5.md`
  are not in any of them (uncommitted at the time of writing).
- To get commits whose names match their content: `git reset 5a48d0d` (keeps every change in the
  working tree), then the per-commit `git add` lists in the phase report.

**Known limitations (for the README)**
- The client bundle is one 998 kB chunk (recharts added ~417 kB; no code splitting).
- The simulation shows the graph at the moment it was run; editing in another tab does not clear it.
  The incident's snapshot is computed again by the server when it is declared, so the incident page is
  always what is stored.
- Postmortem edits are lost if the page is left before Save (no unsaved-changes prompt).
- The incidents list and analytics load once per visit (no auto-refresh).

**Remaining issues**
- None of class blocker, critical or major found by build or tests; the UI is unchecked in a browser.
- Minor: bundle > 500 kB warning (now 998 kB); "use no memo" directive warning (from @xyflow/react 13).
- Minor (from Phase 1, deferred by user): npm audit moderate warnings in server dev dependencies
  (client install reports 0 vulnerabilities).
- Time: Phase 5 budget 4.5h. Active time was not measured; implementation and runs ended around
  17:12 (12 Dec, local; Code0's commits are stamped 17:08:25, 17:09:52, 17:11:13; the server test run
  started 17:10:36), after planning and one plan revision.


Verified by me: 12 Dec, full workflow in the browser against Atlas after a fresh seed (Verified end to end): logged in as the demo user; simulated Database (SEV1, 5 total, 3 critical, depths 1/1/2/3, Stripe API faded); declared "Stripe API failure" from a Stripe API simulation (SEV2, 3 impacted at depths 1/2/3); added an update and toggled the status; resolved it after 16 minutes; the postmortem was generated with the root's criticality, and my edits saved and survived a reload; analytics then showed MTTR 47 min ((95+40+60+25+16)/5), Database as most fragile (tied 2-2 with Stripe API, tie broken alphabetically), 1 open / 5 resolved, weekly bars 1/2/3.


Changes I made to Code0's output: before approving, moved all new routes into the analytics commit so no file spans two commits; re-split Code0's auto-commits, which carried each task's work under the previous task's name, into five correctly labelled commits.

---

## 2026-12-13 — Phase 6: visual polish, readable UTC postmortem times, CI, README (implemented, server tests pass, client built; not run in a browser; CI not yet run; awaiting user review)

**Tool**
- Phase 6 was done with **Claude Code** (VS Code extension), not Code0. Why: the Code0 allowance ran out
  after Phase 5 (README links `docs/screenshots/code0-limit.png`, supplied by the user).
- The same SPEC Part B rules applied: plan first and wait for approval, no git commit/push by the tool,
  ask before installing anything. For this phase: no new packages, no new features.

**Decision / task**
- Branch `phase-6-polish`, created from `main` after fast-forwarding local `main` to `origin/main`
  (`1033bcd`). The user made commit 0 "docs: Phase 5 verification" (`58e7ec2`) on this branch.
- Plan approved by the user with these answers: P11 yes; page dates stay in the browser's locale (only
  the stored postmortem summary changes); the browser check is done by the user; CI caches the
  mongodb-memory-server binary; README limitations as a table of the 8 most important plus short bullets,
  and "what would come next" written as plain future work.
- 1. **Visual polish (CSS and layout only).** `client/src/styles.css` rewritten around one `:root` set of
     tokens (spacing 4–32 px, type 12–28 px, radii, shadow, severity colours that the simulation colours
     reuse). Every existing class name is kept. `.card` and `.panel` share one card style.
     - Incident page in two columns (`.incident-layout`: main column plus a 440 px side column). Left:
       meta card, impact snapshot, timeline. Right: the controls while the incident is open, the
       postmortem once it is resolved.
     - New `client/src/components/PageState.jsx` (card with optional spinner; `role="status"`, or
       `role="alert"` for errors). Used for loading, error and empty states on the incidents list, the
       incident page (incident and postmortem) and analytics. The editor canvas's loading message has a
       spinner and reads "Loading services…".
     - `CriticalityBadge` added to `Badges.jsx`, used in the impact table and the incident meta card.
     - Bug fixed along the way: the editor legend swatches showed no criticality colours, because
       `.swatch`'s `border` shorthand reset the `.crit-*` border colour. Now uses longhands.
- 2. **Readable UTC times in the postmortem summary.** `formatUtcRange` in
     `server/src/services/postmortemService.js`, e.g. "12 Dec 2026, 15:59 to 16:14 UTC". If the start
     and end fall on different UTC days, both dates are shown. Built by hand, not with `Intl`, so the
     stored text does not depend on the server's locale. Tests P1 and P8 updated; P11 added (a range
     across midnight and a year end). Postmortems already stored keep their old ISO text: a postmortem
     is generated once and never regenerated.
- 3. **CI.** `.github/workflows/ci.yml`, runs on `push` and `pull_request`, Node 22, two jobs.
     - `server-tests`: `npm ci`, then `npm test` in `server/`, with `actions/cache@v4` on
       `~/.cache/mongodb-binaries` keyed on `server/package-lock.json` (the user's addition).
     - `client-build`: `npm ci`, then `npm run build` in `client/`.
- 4. **README** rewritten. It uses only facts from the repo, this log and the git history.
     - The four screenshots were moved from the untracked `screenshots/` folder to `docs/screenshots/`
       and renamed (`editor-simulation`, `incident-open`, `incident-postmortem`, `analytics`).
     - The README notes that they predate the restyle and the UTC summary.
- 5. This entry.

**Files affected**
- Modified: `server/src/services/postmortemService.js`, `server/src/tests/postmortem.test.js`,
  `client/src/styles.css`, `client/src/components/Badges.jsx`, `client/src/components/ImpactTable.jsx`,
  `client/src/pages/IncidentDetailPage.jsx`, `IncidentsPage.jsx`, `AnalyticsPage.jsx`, `EditorPage.jsx`,
  `README.md`, `DEVELOPMENT_LOG.md`.
- New: `client/src/components/PageState.jsx`, `.github/workflows/ci.yml`, `docs/screenshots/` (four
  moved screenshots; `code0-limit.png` from the user).
- Not touched: `package.json` / lockfiles, `.env*`, `server/src/utils/graph.js`, every other server file.

**Packages installed**
- None.

**Claude Code prompts used**
- "Read docs/SPEC.md (Parts A, B, C; Part C wins) and DEVELOPMENT_LOG.md; tell me which phase. … Part B
  still applies: never run git commit or push; ask before installing anything. No new packages, no new
  features." Five items followed:
  1. Visual polish (CSS and layout only; two-column incident page; loading and empty states).
  2. Postmortem summary in readable UTC (server change; update P1, P8).
  3. CI with two jobs on Node 22.
  4. README with the listed sections.
  5. This log entry. "After implementing: run server tests and client build, show real output, give the
     Part B report with exact git add lists per commit, then stop."
- The assessment email's requirements, used for the README's "At a glance" table, plus: "I filled the
  Phase 5 'Verified by me' and 'Changes I made' lines (816, 818) myself. Don't edit them. Include
  DEVELOPMENT_LOG.md and docs/code0-plans/phase-5.md in a first commit 'docs: Phase 5 verification'."
- Plan approval: the answers listed under Decision, the developer's note below (word for word), and
  "Start."
- "Commit 0 is done (check git log). code0-limit.png is now in docs/screenshots/; link it in the
  'Development with Code0' section. I have NOT retaken incident-postmortem.png yet; keep the README note
  that it shows the old summary format for now. Add the Phase 6 log entry."

**Tests run and actual results**
- `npm --prefix server test` (13 Dec, started 01:46:58 local) →
  ```
        Tests  125 passed (125)
     Duration  86.50s (tests 73%, import 26%, transform 1%)
  ```
  An earlier run in this phase, right after the change: `Test Files 9 passed (9)`, `Tests 125 passed
  (125)`, Duration 38.86s. That is 124 before Phase 6, plus P11. **Tested** (server change).
- `npm --prefix client run build` →
  ```
  vite v8.4.2 building client environment for production...
  ✓ 735 modules transformed.
  dist/index.html                   0.40 kB │ gzip:   0.27 kB
  dist/assets/index-BSDsjmuZ.css   26.81 kB │ gzip:   5.05 kB
  dist/assets/index-Bl8SfJTs.js   999.35 kB │ gzip: 310.17 kB
  ✓ built in 883ms
  ```
  Same two warnings as Phase 5: chunk > 500 kB, and the "use no memo" directive in
  react-compiler-runtime. **Executed** (build).
- Not run in a browser by Claude Code; the user does the browser check. CI has not run yet (the branch
  is not pushed).

**Known limitations (for the README)**
- Postmortems generated before Phase 6 keep the old ISO times in their summary.
- `docs/screenshots/incident-postmortem.png` still shows the old summary format (the user will retake it).

**Remaining issues**
- `docs/screenshots/code0-limit.png` is linked in the README but was **not on disk** when this entry
  was written (13 Dec, ~01:48 local). It must be saved in `docs/screenshots/` before the README commit,
  or the link breaks.
- CI is unproven until its first run on GitHub. That run will show whether `npm ci`, the
  mongodb-memory-server download and the cache work on the Ubuntu runner with Node 22.
- Minor: bundle 999 kB (> 500 kB warning); "use no memo" directive warning (from @xyflow/react 13).
- Minor (from Phase 1, deferred by the user): npm audit moderate warnings in server dev dependencies.
- Time: Phase 6 budget 4h. Active time was not measured.

Developer's note: across Phases 1-6 I also used Claude (chat, outside Code0) to plan each phase, draft and review my Code0 prompts, review each pushed branch, draft graph.js (Phase 2) and help word parts of this log. Code0 did the implementation for Phases 1-5; Claude Code did Phase 6 after the Code0 allowance ran out.


Verified by me: 13 Dec, in the browser while recording the demo video: the restyled pages, the two-column incident page with badges, the legend colours, and the full workflow from simulation to analytics.

Changes I made to Claude Code's output: before approving, added test P11, kept page dates in local time, added the mongodb binary cache to CI, cut the limitations table to 8 rows with the rest as bullets, and asked for future work written plainly.