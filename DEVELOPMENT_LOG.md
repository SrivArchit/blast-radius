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
