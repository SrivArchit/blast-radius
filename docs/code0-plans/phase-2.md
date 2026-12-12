# Blast Radius — Phase 2: Phase 1 follow-ups, then services, dependencies, blast radius, seed — REVISION 2

Revision 2 (user additions): (1) blast-radius endpoint confirmed, with S30–S32 for the three §7
fixtures and S34 for another user's service → 404; (2) delete order fixed as delete-then-$pull,
recorded as a known limitation (no transaction); (3) seed positions top-down per C7.

## Context

SPEC C1: Phase 1 (server + auth) is merged (PR #1, 20/20 tests). We are in **Phase 2** (3.5h budget):
Service model, CRUD, position, add/remove dependency with the §5/C5 rules, delete cascade,
`GET /api/services/:id/blast-radius`, `npm run seed` (demo user + §7 services), service tests
(C4), graph unit tests (C5, drafted by me, expected values verified by the user), plus the
CastError / ValidationError tests deferred from Phase 1. Five Phase 1 review follow-ups come first.

State found while planning:
- `server/src/utils/graph.js` does **not exist yet**. It is the user's file; I never write or edit it.
- `errorHandler.js` already maps CastError and ValidationError (Phase 1); what is missing is their tests.
- No new packages are needed (`isMongoId`, `param`, `matchedData` are in express-validator).

## Approach — in order

### Task 1 — Phase 1 follow-ups (one commit)
1. `server/src/middleware/errorHandler.js`: replace the single `entity.parse.failed` branch with
   one body-parser branch: `typeof err.type === 'string' && err.status >= 400 && err.status < 500`
   → that status, code `VALIDATION_ERROR`, `details: []`. Messages: `entity.parse.failed` →
   "Malformed JSON body" (unchanged), `entity.too.large` → "Request body too large", any other →
   "Invalid request body". body-parser 5xx errors still fall through to 500.
2. `server/src/tests/app.test.js`: tests 21, 22 (below).
3. `server/src/tests/auth.test.js`: test 23 (expired token).
4. `server/.env.example`: database name in the URI → `blast_radius`.
5. `server/vitest.config.mjs`: `testTimeout: 15000`, `hookTimeout: 300000` (comment: the
   long hook timeout covers the first mongod binary download).
6. `.gitignore`: add `.code0/`.
Run app + auth tests before anything mounts the service routes.

### Task 2 — Service model + error-mapping tests
- `server/src/models/Service.js`: `owner` (ObjectId ref User, required), `name` (String,
  required, trim), `criticality` (enum low|medium|critical, required), `position`
  `{ x: Number default 0, y: Number default 0 }`, `dependsOn` [ObjectId ref Service],
  `timestamps: true`. Index `{ owner: 1, name: 1 }` unique → duplicate name gives 11000 → 409.
- `server/src/tests/errorHandler.test.js` (no DB): a throwaway express app whose route throws
  the given error, followed by the real `errorHandler`; asserted with the existing `expectError`.

### Task 3 — Graph unit tests draft (user verifies every expected value)
- `server/src/tests/graph.test.js`: plain objects with string ids, no DB, calls the three C5
  functions. Each expected value carries a short comment saying why, so it is quick to check.
  Cannot run until `graph.js` exists.

### Task 4 — Service API
- `server/src/services/serviceService.js` (business logic; every query filters `{ _id, owner }`):
  - `toPublicService(doc)` → `{ id, name, criticality, position: { x, y }, dependsOn: [string],
    createdAt, updatedAt }`.
  - `toGraphServices(docs)` → `[{ id, name, criticality, dependsOn: [string] }]` (C2/C5 plain
    objects, ids as strings; drops dependsOn ids that are not among the owner's services, as a
    guard against a half-finished delete cascade).
  - `listServices(owner)` (sorted by name), `createService(owner, { name, criticality, position })`,
    `updateService(owner, id, { name?, criticality? })` (`runValidators`),
    `updatePosition(owner, id, { x, y })`, `deleteService(owner, id)`,
    `addDependency(owner, id, dependsOnId)`, `removeDependency(owner, id, depId)`,
    `getBlastRadius(owner, id)`.
  - Not found → `AppError(404, 'NOT_FOUND', 'Service not found')`.
  - `addDependency` check order: A not owned/found → 404; A === B → 400 SELF_DEPENDENCY;
    B not owned/found → 404 (C4); B already in A.dependsOn → 400 DUPLICATE_DEPENDENCY; load all
    owner services, `wouldCreateCycle(graph, A, B)` → 400 CYCLE_DETECTED; else
    `$addToSet` (so a concurrent duplicate can't slip in). ObjectIds compared as strings / `.equals`, never `===`.
  - `deleteService`, in this order: (1) `findOneAndDelete({ _id, owner })` (null → 404);
    (2) `updateMany({ owner, dependsOn: id }, { $pull: { dependsOn: id } })`. No transaction:
    if write 2 fails, only dangling ids remain in other services' `dependsOn`; graph.js skips ids
    it can't find (and `toGraphServices` drops them too). Recorded as a **known limitation** in
    DEVELOPMENT_LOG.md (for the README's Known limitations in Phase 6). Incidents untouched (§5).
  - `getBlastRadius` (for **GET /api/services/:id/blast-radius**, §6 / C5): load the owner's
    services (lean), 404 NOT_FOUND if `:id` is not among them (so another user's service → 404),
    return `computeBlastRadius(toGraphServices(docs), id)` unchanged:
    `{ failed, impacted: [{ id, name, criticality, depth }], counts: { total, critical }, severity }`.
- `server/src/controllers/serviceController.js`: thin; `matchedData(req, { locations: ['body'] })`
  is the whitelist (C4), `req.userId` is the owner.
- `server/src/routes/serviceRoutes.js`: `router.use(requireAuth)`; `param('id').isMongoId()` on
  every `:id` route, `param('depId').isMongoId()`; body rules:
  - POST `/`: `name` isString → trim → notEmpty; `criticality` isIn; `position.x`, `position.y`
    optional isFloat → toFloat.
  - PUT `/:id`: `name`, `criticality` each optional (same rules); at least one present, else 400.
  - PATCH `/:id/position`: `x`, `y` required isFloat → toFloat.
  - POST `/:id/dependencies`: `dependsOnId` isMongoId.
  - DELETE `/:id/dependencies/:depId`, GET `/:id/blast-radius`: params only.
- `server/src/app.js`: `app.use('/api/services', serviceRoutes)`.
- `server/src/tests/services.test.js`: cases below.

Responses: GET → 200 `{ services: [...] }`; POST → 201 `{ service }`; PUT, PATCH position,
POST/DELETE dependency → 200 `{ service }` (the updated dependent service); DELETE → 204 no body;
blast-radius → 200 C5 object `{ failed, impacted, counts, severity }`.

### Task 5 — Seed (C7)
- `server/scripts/seed.js` + `server/package.json` script `"seed": "node scripts/seed.js"`.
  Loads `server/.env` by absolute path (as server.js), `loadConfig()`, connects, `await Service.init()`.
  Idempotent: finds `demo@blastradius.dev`; if present deletes **that user's** services and the
  user, then `authService.register('demo@blastradius.dev', 'demo12345')`. Creates the six §7
  services through `serviceService.createService`, then the six edges through
  `serviceService.addDependency` (so seed data passes the same rules). Positions laid out
  top-down per C7 (y grows downward, as in React Flow), dependents above what they depend on:

  | Row | Service | Criticality | position {x, y} | dependsOn |
  |---|---|---|---|---|
  | 1 (top) | Web App | low | (250, 0) | API Gateway |
  | 2 | API Gateway | medium | (250, 150) | Auth Service, Payments |
  | 3 | Auth Service | critical | (100, 300) | Database |
  | 3 | Payments | critical | (400, 300) | Database, Stripe API |
  | 4 (bottom) | Database | critical | (100, 450) | — |
  | 4 (bottom) | Stripe API | medium | (400, 450) | — |

  Prints the credentials and the service count,
  disconnects; on error prints the message and exits 1. Touches nothing but the demo user's data.
  Incidents come in Phase 3.

### Task 6 — Verify, log, report
Full test run, seed against Atlas (twice, to show idempotency), DEVELOPMENT_LOG.md entry (with
blank "Verified by me" and "Changes I made to Code0's output" lines), Part B report with exact
`git add` lists per commit. Stop.

**If graph.js is still missing when Task 4 needs to run:** I finish writing every file (tasks
1–5 code + graph test draft), run only the tests that don't import the app's service routes, and
stop and tell you. Once `app.js` mounts the service routes, every app-importing suite needs graph.js.

## Defaults I chose (§6 does not specify these — change any in review)
1. Response wrappers and statuses as listed above (`{ services }`, `{ service }`, 204 on delete).
2. POST `/services` accepts `name` + `criticality` (both required) and optional `position`;
   `dependsOn` is not accepted on create (edges only via the dependency endpoint, so the rules apply).
3. PUT `/services/:id`: each field optional, at least one required.
4. Removing a dependency that is not in `dependsOn` → 404 NOT_FOUND.
5. Names are unique per owner exactly as stored after trim (case-sensitive).
6. List sorted by name.
7. Seed lives in `server/scripts/` (outside `src/`, since §3 lists no seed folder).
8. (Confirmed by you in revision 2) Delete cascade: delete first, then `$pull`; no transaction.

## Packages
None added.

## Files
| File | Change |
|---|---|
| `.gitignore` | + `.code0/` |
| `server/.env.example` | db name `blast_radius` |
| `server/vitest.config.mjs` | timeouts 15000 / 300000 |
| `server/package.json` | + `seed` script |
| `server/src/middleware/errorHandler.js` | body-parser 4xx branch |
| `server/src/models/Service.js` | new |
| `server/src/services/serviceService.js` | new |
| `server/src/controllers/serviceController.js` | new |
| `server/src/routes/serviceRoutes.js` | new |
| `server/src/app.js` | mount `/api/services` |
| `server/scripts/seed.js` | new |
| `server/src/tests/app.test.js` | + 21, 22 |
| `server/src/tests/auth.test.js` | + 23 |
| `server/src/tests/errorHandler.test.js` | new, 24–25 |
| `server/src/tests/graph.test.js` | new, G1–G18 (draft for your verification) |
| `server/src/tests/services.test.js` | new, S1–S34 |
| `DEVELOPMENT_LOG.md` | Phase 2 entry |
| `server/src/utils/graph.js` | **yours — not touched** |

## Test cases

Follow-ups
- 21 (app) 200 KB JSON body on POST /api/auth/register → 413 VALIDATION_ERROR.
- 22 (app) `Content-Type: application/json; charset=latin1` → 415 VALIDATION_ERROR (shows the
  mapping covers any body-parser 4xx, not only 413).
- 23 (auth) token signed with the right secret, `exp` 60 s in the past, on GET /api/auth/me →
  401 UNAUTHORIZED.

Error mappings (errorHandler.test.js, no DB)
- 24 Mongoose CastError (ObjectId, path `_id`) → 400 VALIDATION_ERROR, details
  `[{ field: '_id', message: 'Invalid ObjectId' }]`.
- 25 Mongoose ValidationError from `new Service({}).validateSync()` → 400 VALIDATION_ERROR,
  detail fields `['criticality', 'name', 'owner']`.

Graph (graph.test.js; plain objects, string ids)
- wouldCreateCycle
  - G1 self: (A, A) → true
  - G2 duplicate: A→B exists, (A, B) → false (no cycle; DUPLICATE is the service's check)
  - G3 2-node: A→B, (B, A) → true
  - G4 3-node: A→B, B→C, (C, A) → true
  - G5 no cycle on a new edge: A→B, (A, C) → false
  - G6 diamond-closing edge is not a cycle: A→B, A→C, B→D, (C, D) → false
  - G7 disconnected components: A→B, X→Y, (B, X) → false
- computeBlastRadius
  - G8 direct: A→B, fail B → impacted `[A d1]`, failed `{ id, name, criticality }` of B
  - G9 indirect: A→B→C, fail C → `[B d1, A d2]`
  - G10 diamond: A→B, A→C, B→D, C→D, fail D → `[B d1, C d1, A d2]`, A exactly once
  - G11 shortest depth: A→D and A→B→D, fail D → A at depth 1, not 2
  - G12 disconnected: X→Y unrelated, fail D → X, Y absent
  - G13 no dependents: fail A (top) → impacted `[]`, counts `{ total: 1, critical: 0 }`, SEV3
  - G14 order: depth, then name (names chosen so insertion order ≠ name order); failed never in impacted
  - G15 §7 Database → Auth Service 1, Payments 1, API Gateway 2, Web App 3; counts 5 / 3; SEV1
  - G16 §7 Stripe API → Payments 1, API Gateway 2, Web App 3; counts 4 / 1; SEV2
  - G17 §7 Web App → `[]`; counts 1 / 0; SEV3
- severityFor
  - G18 0 → SEV3, 1 → SEV2, 2 → SEV1, 5 → SEV1

Services (services.test.js; DB with User + Service; two users via the auth API)
- CRUD
  - S1 POST → 201 `{ service }`, name trimmed, position defaults `{ 0, 0 }`, dependsOn `[]`
  - S2 POST with position `{ x: 10, y: 20 }` stores it
  - S3 POST ignores `owner`, `dependsOn`, `_id` in the body
  - S4 POST missing/blank name + bad criticality → 400, detail fields `['criticality', 'name']`
  - S5 POST duplicate name for the same owner → 409 CONFLICT
  - S6 same name for a different owner → 201
  - S7 GET returns only the caller's services, sorted by name
  - S8 PUT updates name and criticality, ignores position / dependsOn / owner
  - S9 PUT bad criticality → 400; empty body → 400
  - S10 PUT rename onto an existing name → 409
  - S11 PATCH position → 200 with new x, y; ignores other fields
  - S12 PATCH position with non-numeric / missing x, y → 400, fields `['x', 'y']`
  - S13 DELETE → 204; GET no longer lists it
- Auth, ownership, ids
  - S14 no token on GET /api/services → 401 UNAUTHORIZED
  - S15 another user's service → 404 NOT_FOUND on PUT, PATCH position, DELETE, POST dependency,
    DELETE dependency, GET blast-radius; their document unchanged
  - S16 `:id = 'not-an-id'` → 400 VALIDATION_ERROR on every `:id` route; bad `:depId` → 400
  - S17 valid but unknown id → 404
- Dependencies (every §5 / C5 rule through the API)
  - S18 add → 200, dependsOn contains B
  - S19 self → 400 SELF_DEPENDENCY
  - S20 duplicate → 400 DUPLICATE_DEPENDENCY; stored array still has one entry
  - S21 2-node cycle (A→B, then B→A) → 400 CYCLE_DETECTED; B unchanged
  - S22 3-node cycle (A→B, B→C, then C→A) → 400 CYCLE_DETECTED
  - S23 diamond (A→B, A→C, B→D, C→D) all accepted
  - S24 dependsOnId owned by another user → 404; A unchanged
  - S25 dependsOnId invalid or missing → 400 VALIDATION_ERROR
  - S26 dependsOnId valid but unknown → 404
  - S27 remove → 200, B gone from dependsOn, B still exists
  - S28 remove a dependency that isn't there → 404
- Delete cascade
  - S29 A→B, C→B, C→D; delete B → A.dependsOn `[]`, C.dependsOn `[D]`
- Blast radius endpoint (§7 architecture built through the API)
  - S30 Database → exact C5 object: failed Database, impacted Auth Service 1, Payments 1,
    API Gateway 2, Web App 3, counts `{ total: 5, critical: 3 }`, SEV1
  - S31 Stripe API → Payments 1, API Gateway 2, Web App 3, counts `{ 4, 1 }`, SEV2
  - S32 Web App → impacted `[]`, counts `{ 1, 0 }`, SEV3
  - S33 after deleting Payments, Stripe API → impacted `[]`, SEV3 (computed on demand, reflects the cascade)
  - S34 GET /api/services/:id/blast-radius for another user's service → 404 NOT_FOUND
    (dedicated test, in addition to the loop in S15)

Expected total once graph.js exists: 20 + 5 + 18 + 34 = **77 tests**.

## Risks
- graph.js absent → stop point described above. Its export names/signatures must match C5.
- Concurrent edge additions can slip past the cycle check (already a C9 known limitation);
  `$addToSet` covers concurrent duplicates only.
- Known limitation — delete cascade is not atomic: if the `$pull` fails after the delete,
  dangling ids stay in other services' `dependsOn` (skipped by graph.js); logged in
  DEVELOPMENT_LOG.md.
- Seed writes to Atlas, but only the demo user and that user's services.
- Undo: everything is uncommitted; delete the new files and revert the edited ones.

## Verification
- `npm --prefix server test -- src/tests/app.test.js src/tests/auth.test.js` → 23 pass (after task 1)
- `npm --prefix server test -- src/tests/errorHandler.test.js` → 2 pass
- `npm --prefix server test` → all 77 pass (needs graph.js)
- `npm --prefix server run seed` (twice) → prints demo credentials and 6 services both times
- By hand (you, Postman against Atlas): log in as the demo user, GET /api/services/<Database id>/blast-radius → SEV1, 4 impacted.
