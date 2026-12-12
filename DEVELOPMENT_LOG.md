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