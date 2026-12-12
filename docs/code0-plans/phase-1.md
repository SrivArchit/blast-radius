# Blast Radius — Phase 1: server setup + auth (server only) — REVISION 2

## Context

SPEC Part C §C1: Phase 1 = server setup + auth, server only, 2h budget. Revision 1 was
approved and task 1 (scaffold, config, error plumbing) is done. While running task 2 the
auth tests could not connect to mongodb-memory-server: inside Jest 30, MongoDB 8.3.16 rejects
the driver 7.9.1 handshake with "Missing required sub-document 'driver' in the client metadata
document". Diagnostics (all in DEVELOPMENT_LOG.md): plain Node outside Jest → MongoClient and
mongoose both ping {"ok":1}; a bare Jest test with no setup files fails identically; two
`sandboxInjectedGlobals` experiments did not fix it. Cause: Jest's vm sandbox.

## Decisions (user)

- **Switch the backend test runner from Jest to Vitest**, checking first (user-approved).
  Vitest's `forks` pool runs test files in child processes with no vm sandbox. This amends
  SPEC C2 ("jest --runInBand") and the §2 backend list (vitest is listed under Frontend);
  the user edits the spec themselves.
- No mongod version pin. `npm audit` (19 moderate warnings) left alone, noted in the log.
- Tests 18 and 19 live in their own file `app.test.js` with no DB setup (done).

## Approach — order

1. **Vitest check (no migration yet).** `npm --prefix server install -D vitest`, then run the
   existing `server/diag/mongo-ping.diag.test.js` under Vitest with the proposed settings
   (pool forks, no file parallelism, globals).
   - If the ping fails: write `server/diag/mongo-ping.node-test.js` (same ping with
     `node:test`), run it, report, **migrate nothing**, stop.
2. **Migrate (only if the ping passed).** `npm --prefix server uninstall jest`; remove the
   `"jest"` block from `server/package.json`; `test` script → `vitest run`; add
   `server/vitest.config.mjs`: environment node, globals true, pool forks,
   fileParallelism false, setupFiles `src/tests/setupEnv.js`, include
   `src/tests/**/*.test.js`, testTimeout 60000, hookTimeout 60000. If `require()` in test
   files does not work under Vitest, switch test files to `import` (server code stays CommonJS).
   Run the full suite: app tests 18–19 + auth tests 1–11.
3. **Task 3 (unchanged scope):** `middleware/requireAuth.js`, `GET /api/auth/me`, tests 12–17
   and 20 (test 20 uses `vi.spyOn` instead of `jest.spyOn`).
4. **Atlas start** when the user says `MONGODB_URI` in `server/.env` is fixed (last attempt:
   `querySrv ENOTFOUND _mongodb._tcp.CLUSTER.mongodb.net`).
5. Delete `server/diag/`; update DEVELOPMENT_LOG.md; Part B phase report with commit
   messages per unit; stop.

## Files (changes vs revision 1)

- `server/package.json` — devDependency jest → vitest; `test` script; `"jest"` block removed.
- `server/vitest.config.mjs` — new (above).
- `server/src/tests/app.test.js`, `helpers/expectError.js` — new (split done).
- `server/src/tests/auth.test.js` — imports `expectError`; tests 12–17, 20 added in task 3.
- `server/diag/mongo-ping.diag.test.js` (+ `mongo-ping.node-test.js` only if needed) —
  temporary, deleted at the end.
- All other files as in revision 1 (config.js, AppError.js, app.js, server.js, errorHandler.js,
  notFound.js, validate.js, requireAuth.js, User.js, authService.js, authController.js,
  authRoutes.js, setupEnv.js, helpers/db.js, .env.example, DEVELOPMENT_LOG.md).

## Packages

As revision 1, except dev: **vitest replaces jest** (Jest's vm sandbox breaks the MongoDB
driver handshake; Vitest is in §2, Jest-compatible API, forks pool = no vm sandbox).

## Test cases

Unchanged from revision 1 (1–20), now split: `app.test.js` (18, 19, no DB) and `auth.test.js`
(1–17, 20). Every error test uses the shared `expectError` shape check.

## Risks

- Vitest may not fix the handshake → step 1 fallback (node:test report, no migration).
- `require()` in Vitest test files → may need `import` in test files.
- Atlas still blocked on `server/.env` (user fixing).
- Undo: `npm --prefix server uninstall vitest`, `npm --prefix server install -D jest`, restore
  the jest block (all uncommitted).

## Verification

- `cd server && npx vitest run diag/mongo-ping.diag.test.js --pool=forks --no-file-parallelism --globals` → 1 passed.
- `npm --prefix server test` → all app + auth tests pass (real output in report).
- `npm --prefix server start` → MongoDB connected + listening on 4000 (after `.env` fix).
- `curl -s -i http://localhost:4000/api/nope` → 404; `curl -s -i http://localhost:4000/api/auth/me` → 401.
