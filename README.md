# Blast Radius

[![CI](https://github.com/SrivArchit/blast-radius/actions/workflows/ci.yml/badge.svg)](https://github.com/SrivArchit/blast-radius/actions/workflows/ci.yml)

**Blast Radius turns an outage into a record: simulate a failure, declare the incident with a frozen snapshot of its impact, track it to resolution, and get a postmortem and MTTR trends.**

An incident-impact and postmortem tool for DevOps teams, built with MongoDB, Express, React and Node.js.

Demo video: https://www.loom.com/share/62bbb059578d4ab9ba1f104f990fb4e8

---

## Contents

- [At a glance](#at-a-glance)
- [Problem statement](#problem-statement)
- [User workflows](#user-workflows)
- [Try this](#try-this)
- [Features](#features)
- [Screenshots](#screenshots)
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [Setup and run](#setup-and-run)
- [Tests](#tests)
- [API summary](#api-summary)
- [Design decisions and trade-offs](#design-decisions-and-trade-offs)
- [Known limitations](#known-limitations)
- [Development with Code0](#development-with-code0)
- [Repo map](#repo-map)

---

## At a glance

How each requirement in the assessment email is met.

| Requirement | Where it is met |
|---|---|
| **Application development** | |
| Identify a practical problem | [Problem statement](#problem-statement) |
| Define core features and user workflows | [Features](#features), [User workflows](#user-workflows) |
| Functional React.js frontend | `client/`: React 19 + Vite; pages for login, architecture editor, incidents, incident detail, analytics |
| Node.js / Express.js backend APIs | `server/`: Express 5, 20 endpoints ([API summary](#api-summary)) |
| MongoDB for data storage | MongoDB Atlas through Mongoose 9: `server/src/models/` (User, Service, Incident, Postmortem) |
| Validations and error handling | express-validator on every route (`server/src/routes/`), `isMongoId` on every `:id`; one error shape and fixed codes from `server/src/middleware/errorHandler.js` |
| Functional and easy to use | [Try this](#try-this), [Screenshots](#screenshots), one-command demo data (`npm run seed`) |
| **Code quality** | |
| Structured, maintainable architecture | routes → thin controllers → services → models; pure graph logic in `server/src/utils/graph.js` ([Architecture](#architecture), [Repo map](#repo-map)) |
| Clean, readable code; coding conventions | CommonJS server, ES modules client; one file per model, route, controller, service, hook and component |
| Proper API handling and database integration | One axios instance (`client/src/api/client.js`) with the Bearer token and a 401 redirect; every query filtered by `{ _id, owner }` |
| Handles common errors | 400 / 401 / 404 / 409 / 500 with codes ([Design decisions](#design-decisions-and-trade-offs)); client error banner, inline errors and "Cannot reach the API" |
| **Testing and debugging** | |
| Test the major workflows | 125 backend tests (Vitest + supertest + mongodb-memory-server) run in [CI](.github/workflows/ci.yml); browser workflow checked by me per phase ([Tests](#tests)) |
| Identify and fix bugs | [DEVELOPMENT_LOG.md](DEVELOPMENT_LOG.md), e.g. the Jest handshake failure, the React Flow 13 drag bug, deleted users' tokens ([Development with Code0](#development-with-code0)) |
| Validate API responses and database operations | Tests assert status, body and stored documents (e.g. snapshot immutability in `incidentModel.test.js`, one postmortem per incident in `postmortem.test.js`) |
| Document known limitations | [Known limitations](#known-limitations) |
| **AI development tool** | |
| Use the Code0 VS Code extension | Phases 1–5 built with Code0 ([Development with Code0](#development-with-code0)) |
| Document 3–5 activities: how it helped, what I verified, outcome | [Five activities](#five-activities) |
| **README contents** | |
| Project name and description | [Top of this file](#blast-radius) |
| Features and functionality | [Features](#features) |
| Technologies used | [Tech stack](#tech-stack) |
| Application architecture | [Architecture](#architecture) (Mermaid) |
| Setup, installation and run instructions | [Setup and run](#setup-and-run) |
| Screenshots or a short demonstration | [Screenshots](#screenshots), demo video link at the top |
| AI development experience; 3–5 specific Code0 tasks | [Development with Code0](#development-with-code0) |

---

## Problem statement

When a service fails, the first questions are always the same: *what else is down, how bad is it, and have we seen this before?* The answers usually live in people's heads, in a diagram that is out of date, and in a chat thread that nobody turns into a postmortem.

Blast Radius keeps the service dependency map, the incident and the postmortem in one place:

- **Before or during an outage**, it computes every service that depends on the failed one, directly or indirectly, and a severity from how many critical services are hit.
- **When an incident is declared**, it freezes that impact as a snapshot, so the record stays correct even after the architecture is edited or services are deleted.
- **After resolution**, it generates a postmortem from the stored facts and tracks MTTR, the most fragile service and incidents per week.

Core idea: services form a directed graph. "A depends on B" means A breaks if B fails. The blast radius of a failed service is every service that depends on it, found by a breadth-first search over the reversed edges.

---

## User workflows

1. **Map the architecture.** Add services with a criticality (low, medium, critical), drag them into place, and connect them: an arrow A → B means A depends on B. Self-dependencies, duplicates and cycles are rejected.
2. **Simulate a failure.** Select a service and simulate its failure. The failed node turns red, impacted nodes amber, everything else fades; a panel shows the severity, counts and impacted services grouped by depth.
3. **Declare and work the incident.** Declare an incident from the simulation. The server recomputes the impact and stores it as an immutable snapshot. Add updates, switch between open and investigating; every change lands on the timeline.
4. **Resolve and write the postmortem.** Resolve the incident. A postmortem is generated once from the stored data (title, severity, root, duration in UTC, impacted services, timeline length); add the root cause and action items and save.
5. **Review trends.** The analytics page shows MTTR, the most fragile service, open / investigating / resolved totals and incidents per week.

---

## Try this

After [setup](#setup-and-run), with a fresh `npm run seed`:

1. **Log in** at http://localhost:5173 as `demo@blastradius.dev` / `demo12345`.
   *Expected:* "Signed in as demo@blastradius.dev"; six services laid out top-down: Web App → API Gateway → Auth Service and Payments → Database and Stripe API.
2. **Open Analytics.**
   *Expected:* MTTR **55 min**, most fragile service **Database** (root of 2 incidents), **1** open / **0** investigating / **4** resolved, and a bar per week.
3. **Back on Architecture, click Database → Simulate failure.**
   *Expected:* **SEV1**; 5 services affected (incl. failed), 3 critical; depth 1: Auth Service, Payments; depth 2: API Gateway; depth 3: Web App. Stripe API is faded.
4. **Click Stripe API → Simulate failure.**
   *Expected:* **SEV2**; 4 affected, 1 critical; Payments (1), API Gateway (2), Web App (3).
5. **Try to create a cycle:** drag from Database's bottom handle to Web App's top handle.
   *Expected:* an error banner "Database cannot depend on Web App: Web App already depends on Database" and no new edge. A rejected edit leaves the simulation in place.
6. **With the Stripe API simulation showing, click Declare incident** (title "Stripe API failure").
   *Expected:* the incident page opens: SEV2, open, impact snapshot of 3 services, timeline with one "Created" entry.
7. **Add an update, then click Mark investigating.**
   *Expected:* the status badge turns to investigating; the timeline gains an Update and a Status change entry.
8. **Click Resolve incident and confirm.**
   *Expected:* status resolved; the controls are replaced by the postmortem, whose summary reads like `Stripe API failure (SEV2). Root service: Stripe API (medium). Duration: 16m (12 Dec 2026, 15:59 to 16:14 UTC). Impacted services: 3 (1 critical): Payments, API Gateway, Web App. Timeline: 4 entries.` (your times will differ).
9. **Write a root cause, add an action item, click Save postmortem, then reload.**
   *Expected:* "Saved."; the edits are still there after the reload.
10. **Open Analytics again.**
    *Expected:* 5 resolved; MTTR becomes (220 + your incident's minutes) / 5, rounded; most fragile service still Database (a 2–2 tie with Stripe API, broken alphabetically).

---

## Features

- **Auth:** register and log in with email and password (bcrypt), JWT sent as a Bearer token; every route except register and login requires it.
- **Architecture editor** (React Flow): add, rename, re-rate and delete services; drag to reposition (saved on drop); connect and disconnect dependencies; colour by criticality; legend.
- **Dependency rules** enforced by the API: no self-dependency, no duplicates, no cycles. Deleting a service removes it from every other service's dependencies; existing incidents are untouched.
- **Blast-radius simulation:** BFS over reversed edges with depth (shortest hop count), counts and severity (2+ critical services = SEV1, 1 = SEV2, 0 = SEV3, counting the failed service).
- **Incidents:** declared from a simulation; the server stores an immutable snapshot (root name and criticality, impacted services, severity, start time). Timeline of created, update, status-change and resolved entries; open ⇄ investigating; resolve once.
- **Postmortems:** generated on first view of a resolved incident from stored data only; summary, root cause and action items (with done flags) are editable.
- **Analytics:** MTTR, most fragile service, totals by status, incidents per week (Recharts).
- **Ownership:** every resource is scoped to its owner; another user's resource returns 404.
- **Demo data:** `npm run seed` recreates a demo user, the six-service architecture and five backdated incidents, idempotently.

---

## Screenshots

| | |
|---|---|
| ![Architecture editor with a Database failure simulated](docs/screenshots/editor-simulation.png) | ![Open incident with its controls, impact snapshot and timeline](docs/screenshots/incident-open.png) |
| Architecture editor: Database failure simulated (SEV1, 3 critical, depths 1–3) | Open incident: controls, impact snapshot, timeline |
| ![Resolved incident with its postmortem](docs/screenshots/incident-postmortem.png) | ![Analytics dashboard](docs/screenshots/analytics.png) |
| Resolved incident with its generated postmortem | Analytics: MTTR, most fragile service, totals, incidents per week |

The screenshots were taken before the Phase 6 restyle and the readable UTC times in the postmortem summary.

---

## Architecture

```mermaid
flowchart LR
  subgraph Client["client/ — React 19 + Vite (browser)"]
    Pages["pages/"] --> Hooks["hooks/ (data + API calls)"]
    Hooks --> Api["api/ — one axios instance<br/>Bearer token, 401 → /login"]
    Pages --> RF["React Flow editor"]
    Pages --> RC["Recharts dashboard"]
  end

  subgraph Server["server/ — Express 5"]
    MW["helmet · cors · express.json"] --> Routes["routes/<br/>requireAuth (JWT) · express-validator"]
    Routes --> Ctrl["controllers/ (thin)"]
    Ctrl --> Svc["services/ (business rules)"]
    Svc --> Graph["utils/graph.js<br/>cycle check · BFS · severity"]
    Svc --> Models["models/ (Mongoose)"]
    EH["errorHandler<br/>{ error: { code, message, details } }"]
  end

  Api -- "JSON over HTTP /api/*" --> MW
  Models --> DB[("MongoDB Atlas")]
```

Incident lifecycle:

```mermaid
stateDiagram-v2
  [*] --> open: declare (snapshot frozen)
  open --> investigating: status
  investigating --> open: status
  open --> resolved: resolve
  investigating --> resolved: resolve
  resolved --> [*]: postmortem generated on first view
```

- `server/src/app.js` builds the app (no listen, no database), so tests drive it with supertest; `server/src/server.js` validates the config, connects to MongoDB and listens.
- Graph functions take plain objects with string ids; services convert Mongoose documents first. The graph logic is therefore unit-tested without a database.

---

## Tech stack

Versions as installed (`npm ls --depth=0`).

| Layer | Technology |
|---|---|
| Runtime | Node.js 22+ (`engines`; developed on 26.15.0; CI runs 22) |
| Backend | express 5.3.0, mongoose 9.13.4, jsonwebtoken 9.0.3, bcryptjs 3.0.3, express-validator 7.3.2, helmet 9.0.0, cors 2.8.6, dotenv 18.0.10 |
| Backend dev | vitest 5.1.2, supertest 7.3.2, mongodb-memory-server 12.0.0, nodemon 3.1.14 |
| Frontend | react 19.3.1, react-dom 19.3.1, react-router-dom 7.18.7, axios 1.22.0, @xyflow/react 13.1.0, recharts 3.11.3 |
| Frontend build | vite 8.4.2, @vitejs/plugin-react 6.3.1 |
| Database | MongoDB Atlas; tests use mongodb-memory-server (never Atlas) |
| CI | GitHub Actions: server tests and client build on every push and pull request |

---

## Setup and run

### Prerequisites

- Node.js 22 or newer, npm.
- A MongoDB Atlas cluster (the free tier is enough):
  1. Create a cluster and a database user.
  2. Under Network Access, allow your IP address.
  3. Copy the connection string (Drivers → Node.js) and put the database name `blast_radius` in it.

### Install and configure

```bash
git clone https://github.com/SrivArchit/blast-radius.git
cd blast-radius

npm --prefix server install
npm --prefix client install

cp server/.env.example server/.env    # then edit server/.env
cp client/.env.example client/.env    # optional: the client falls back to the same URL
```

`server/.env` (from [`server/.env.example`](server/.env.example)):

| Variable | Value |
|---|---|
| `PORT` | `4000` |
| `MONGODB_URI` | your Atlas connection string, database `blast_radius` |
| `JWT_SECRET` | a long random string |
| `JWT_EXPIRES_IN` | `1d` |
| `CLIENT_ORIGIN` | `http://localhost:5173` (the only origin CORS allows) |

The server refuses to start, with a clear message, if `MONGODB_URI` or `JWT_SECRET` is missing.

`client/.env` (from [`client/.env.example`](client/.env.example)): `VITE_API_URL=http://localhost:4000/api`.

### Seed the demo data

```bash
npm --prefix server run seed
```

```
[seed] Connected (host: …)
[seed] Created 6 services and 6 dependencies
[seed] Created 5 incidents (4 resolved, 1 open)
[seed] Demo login: demo@blastradius.dev / demo12345
```

Re-running it removes the demo user's previous postmortems, incidents and services first; it touches no other user.

### Run (two terminals)

```bash
# terminal 1 — API on http://localhost:4000
npm --prefix server run dev      # or: npm --prefix server start

# terminal 2 — client on http://localhost:5173
npm --prefix client run dev
```

**Demo credentials:** `demo@blastradius.dev` / `demo12345`. You can also register your own account (it starts empty).

---

## Tests

```bash
npm --prefix server test
```

Vitest runs each file in its own process, one file at a time, against an in-memory MongoDB. Tests set their own environment and never read `.env`, so they cannot reach Atlas. The first run downloads the mongod binary (~880 MB).

| File | Tests | Covers |
|---|---|---|
| `auth.test.js` | 19 | register, login, `/me`; validation; email trimmed and lowercased; identical errors for unknown email and wrong password; missing, malformed, foreign-secret, expired and deleted-user tokens; database failure → generic 500 |
| `app.test.js` | 4 | unknown route 404, malformed JSON 400, oversized body 413, unsupported charset 415 |
| `errorHandler.test.js` | 2 | Mongoose CastError / ValidationError → 400 with details |
| `graph.test.js` | 21 | direct, indirect, diamond (once, shortest depth), disconnected, no dependents, self, duplicate, 2- and 3-node cycles, the three §7 fixtures, dangling ids, cyclic data, unknown id |
| `services.test.js` | 39 | CRUD, ownership 404s, duplicate names 409, every dependency rule through the API, delete cascade, blast-radius endpoint fixtures, name length, deleted users' tokens |
| `incidentModel.test.js` | 6 | immutable fields unchanged by `save()` or `$set`, snapshot elements unchanged, one postmortem per incident, enum validation |
| `incidents.test.js` | 15 | create with snapshot, history unchanged after renaming / deleting services and editing edges, full lifecycle, every 409, ownership |
| `postmortem.test.js` | 11 | generated once from stored data, exact summary text (UTC times, incl. across midnight), get-or-create, edits, 409 / 404 / 400 |
| `analytics.test.js` | 8 | MTTR and its rounding, most fragile service and ties, UTC Monday weeks (incl. across a year), zero-filled weeks, totals, empty account, only the caller's data |
| **Total** | **125** | `Test Files 9 passed (9)  Tests 125 passed (125)` |

The client has no automated tests (out of scope per the spec); CI builds it on every push, and the full workflow was checked by hand in the browser at the end of each phase.

---

## API summary

All routes are under `/api`. Every route except register and login needs `Authorization: Bearer <token>`. Errors always have the shape `{ "error": { "code", "message", "details": [] } }`.

| Method | Path | Body | Success |
|---|---|---|---|
| POST | `/auth/register` | `{ email, password }` (password ≥ 8) | 201 `{ token, user: { id, email } }` |
| POST | `/auth/login` | `{ email, password }` | 200 `{ token, user }` |
| GET | `/auth/me` | | 200 `{ user: { id, email } }` |
| GET | `/services` | | 200 `{ services }` |
| POST | `/services` | `{ name, criticality, position? }` | 201 `{ service }` |
| PUT | `/services/:id` | `{ name?, criticality? }` | 200 `{ service }` |
| DELETE | `/services/:id` | | 204 (also removed from other services' dependencies) |
| PATCH | `/services/:id/position` | `{ x, y }` | 200 `{ service }` |
| POST | `/services/:id/dependencies` | `{ dependsOnId }` | 200 `{ service }` |
| DELETE | `/services/:id/dependencies/:depId` | | 200 `{ service }` |
| GET | `/services/:id/blast-radius` | | 200 `{ failed, impacted: [{ id, name, criticality, depth }], counts: { total, critical }, severity }` |
| GET | `/incidents` | | 200 `{ incidents }` (newest first) |
| POST | `/incidents` | `{ rootServiceId, title }` | 201 `{ incident }` |
| GET | `/incidents/:id` | | 200 `{ incident }` |
| POST | `/incidents/:id/updates` | `{ message }` | 201 `{ incident }` |
| PATCH | `/incidents/:id/status` | `{ status: "open" \| "investigating" }` | 200 `{ incident }` |
| PATCH | `/incidents/:id/resolve` | | 200 `{ incident }` |
| GET | `/incidents/:id/postmortem` | | 200 `{ postmortem }` (created on first call) |
| PUT | `/incidents/:id/postmortem` | `{ summary?, rootCause?, actionItems?: [{ text, done }] }` | 200 `{ postmortem }` |
| GET | `/analytics/summary` | | 200 `{ mttrMinutes, mostFragileService, incidentsPerWeek: [{ weekStart, count }], totals }` |

| Code | Status | When |
|---|---|---|
| `VALIDATION_ERROR` | 400 | invalid body or id, malformed JSON (with `details: [{ field, message }]`); 413 / 415 for an oversized body or unsupported charset |
| `SELF_DEPENDENCY`, `DUPLICATE_DEPENDENCY`, `CYCLE_DETECTED` | 400 | dependency rules |
| `INVALID_CREDENTIALS`, `UNAUTHORIZED` | 401 | bad login; missing, invalid or expired token, or the token's user no longer exists |
| `NOT_FOUND` | 404 | unknown route, or a resource that is not yours |
| `CONFLICT` | 409 | duplicate email or service name |
| `INVALID_STATE` | 409 | changing a resolved incident; postmortem of an unresolved incident |
| `INTERNAL_ERROR` | 500 | anything else (generic message; stack logged on the server only) |

---

## Design decisions and trade-offs

- **Snapshot, not live data, for incidents.** The root's name and criticality, the impacted services, the severity and the start time are copied into the incident when it is declared and marked `immutable` in Mongoose. History stays true after services are renamed, re-rated, re-wired or deleted; incident pages never `populate`. Trade-off: duplicated data, and fragility analytics group by the stored name.
- **Blast radius computed on demand, never stored.** The graph is small per user and changes often; the declare step recomputes it on the server rather than trusting the client's simulation.
- **Pure graph core.** `utils/graph.js` works on plain objects with string ids (no ObjectId `===` comparisons), so cycle detection, BFS and severity are unit-tested without a database.
- **`rootServiceCriticality` on the incident.** Severity counts the failed service too, but the snapshot lists impacted services only; storing the root's criticality lets the postmortem explain every severity ("Root service: Database (critical)").
- **Postmortem as get-or-create.** An upsert with `$setOnInsert` and a unique index on `incident` gives exactly one postmortem per incident, generated once from stored data and then owned by people. Its times are written in UTC with a hand-built formatter, so the stored text never depends on the server's locale.
- **Conditional writes for incidents.** Update, status and resolve are single `findOneAndUpdate`s whose filter includes the allowed status, so an update cannot slip in after a concurrent resolve; when the filter misses, a re-read decides 404 or 409.
- **Backdating without bypassing rules.** Incident service functions take an optional `now`; the seed and tests use it, so backdated data goes through the same code and immutability rules as the API.
- **404 for other users' resources**, so the API does not reveal what exists. `requireAuth` also checks that the token's user still exists (one indexed lookup per request), so a token outliving its user (e.g. after a reseed) gets 401.
- **Client shows the server's truth.** Changes appear only after the API accepts them, and the graph is refetched after every mutation and every error. The one exception is dragging: the node moves on screen first and snaps back on refetch if saving the position fails.
- **Vitest instead of Jest** (spec amendment C10): inside Jest's vm sandbox the MongoDB driver's handshake failed; the same code passed in plain Node and under Vitest's forks pool.
- **React Flow 13 instead of 12** (spec amendment C11): npm installed 13.1.0; every API the editor needs exists in 13, with two v13 differences handled (`forceColorMode`, the `NodeChangeset` passed to `onNodesChange`).

---

## Known limitations

| Limit | What's in place | What would come next |
|---|---|---|
| JWT stored in `localStorage` (readable by any script on the page) | 1-day expiry; a 401 clears the token and returns to `/login`; tokens of deleted users are rejected | httpOnly, Secure, SameSite cookie with CSRF protection |
| No rate limiting | bcrypt-hashed passwords; one message for unknown email and wrong password | Rate limits on login and register, per IP and per account |
| Concurrent edge additions can slip past the cycle check (both pass the check before either writes) | Every addition is checked; `$addToSet` stops concurrent duplicates | Check-and-write in a transaction, or a per-owner lock |
| Deleting a service is two writes without a transaction (delete, then `$pull` from other services) | Delete happens first; graph code and the service layer skip dangling ids | Both writes in one MongoDB transaction |
| "Most fragile service" groups by stored root name, so a rename splits the count | Names on incidents are immutable, so each record stays consistent | Group by root service id and show its latest name |
| No pagination; the incident list and analytics load once per visit | Newest-first list; one aggregate call for analytics | Cursor pagination and periodic refresh |
| No frontend tests | 125 backend tests and the client build in CI; browser workflow checked by hand each phase | Vitest + Testing Library for the editor, incident and postmortem flows |
| Postmortem edits are lost if the page is left before Save | "Unsaved changes" indicator next to the Save button | Prompt before leaving with unsaved changes |

Also:

- Analytics weeks are Monday-based in UTC, not the viewer's time zone.
- An incident's `rootService` keeps the id of a deleted service; display uses the stored name only.
- Mongoose `immutable` stops `save()` and `findOneAndUpdate`/`updateOne`, not writes through the raw MongoDB driver (the app uses none).
- The simulation shows the graph as it was when run; edits in another tab do not clear it (the incident snapshot is recomputed on declare).
- The client is one ~1 MB JavaScript bundle (no code splitting) and is laid out for screens 1280 px and wider.
- Postmortems generated before Phase 6 keep their original ISO timestamps (summaries are generated once and never regenerated).
- `npm audit` reports moderate warnings in the server's dev dependencies (deferred).

---

## Development with Code0

### How I worked

- **Spec first.** [`docs/SPEC.md`](docs/SPEC.md) is the single source of truth: Part A (product, models, API, phases), Part B (execution rules: plan first, no commits by the tool, evidence levels, honesty) and Part C (amendments, including C10 Vitest and C11 React Flow 13). Code0 re-read it and the log at the start of every phase.
- **Plan approval.** Each phase was planned in Code0's Plans & Tasks and run only after I approved it, usually after one revision with my changes. The approved plans are in [`docs/code0-plans/`](docs/code0-plans/).
- **Command allow-lists.** Code0 could only run commands I had approved. It could not, for example, start the servers or pin a package version on its own, so browser checks and those decisions stayed with me.
- **Per-phase branches and PRs.** One branch and one pull request per phase: [#1](https://github.com/SrivArchit/blast-radius/pull/1) auth, [#2](https://github.com/SrivArchit/blast-radius/pull/2) services, [#3](https://github.com/SrivArchit/blast-radius/pull/3) incidents, [#4](https://github.com/SrivArchit/blast-radius/pull/4) client, [#5](https://github.com/SrivArchit/blast-radius/pull/5) workflow.
- **My verification of each phase.** Code0 ran the tests and builds; I then checked each phase myself (Postman against Atlas for Phases 1–3, the browser for Phases 4–5) and recorded it in the "Verified by me" and "Changes I made to Code0's output" lines of [DEVELOPMENT_LOG.md](DEVELOPMENT_LOG.md).

**Which tool did what.** Phases 1–5 were implemented with Code0. Phase 6 (this restyle, readable UTC times, CI and this README) was done with Claude Code after the Code0 allowance ran out ([screenshot of the Code0 limit](docs/screenshots/code0-limit.png)). `server/src/utils/graph.js` was drafted with Claude outside Code0 and checked by me. As recorded in the developer's note in the Phase 6 entry of [DEVELOPMENT_LOG.md](DEVELOPMENT_LOG.md), I also used Claude (chat, outside Code0) to plan each phase, draft and review my Code0 prompts, review each pushed branch, draft `graph.js` and help word parts of the log.

### Five activities

#### 1. Phase 1: a test-runner failure, diagnosed before switching to Vitest

[PR #1](https://github.com/SrivArchit/blast-radius/pull/1) · [`08336aa`](https://github.com/SrivArchit/blast-radius/commit/08336aa) (Vitest tooling) · [`2c321c5`](https://github.com/SrivArchit/blast-radius/commit/2c321c5) (log and amendment C10)

- **What Code0 did:** built the server and auth with Jest as the spec said. Every database test then failed with `Missing required sub-document 'driver' in the client metadata document`. Code0 ran the diagnostics I asked for: a plain Node script pinged the in-memory MongoDB with both the driver and Mongoose successfully; a bare one-off Jest test with no setup files failed the same way; two capped Jest sandbox experiments did not fix it. It then proposed Vitest and checked the same ping under Vitest's forks pool before removing Jest.
- **What was wrong:** work started on Node 20 (the spec requires 22+); the first proposed fix was pinning MongoDB 8.0 before the cause was known; and a misdirected `npm uninstall` created a stray `server/server/` folder.
- **How I verified:** I declined the Node 20 run and the pin, asked for Atlas-first and outside-Jest diagnostics, and approved Vitest only after the bare Jest test reproduced the failure. In Postman against Atlas: register returned 201 with the email lowercased, `/me` returned 200, an empty body returned 400 `VALIDATION_ERROR`; in Atlas the user had a `$2` bcrypt hash and no password field.
- **Outcome:** 20/20 auth tests on Vitest; spec amendment C10 records the change and why.

#### 2. Phase 2: plan review and verifying the graph tests

[PR #2](https://github.com/SrivArchit/blast-radius/pull/2) · [`8952c2e`](https://github.com/SrivArchit/blast-radius/commit/8952c2e) (graph core) · [`5aa361f`](https://github.com/SrivArchit/blast-radius/commit/5aa361f) (graph tests G1–G18)

- **What Code0 did:** planned and built the services API, dependency rules, delete cascade, blast-radius endpoint and seed, and drafted the graph unit tests G1–G18 from the spec for `graph.js`, which it was not allowed to write or edit.
- **What was wrong / missing:** the plan had no test for another user's service on the blast-radius endpoint, did not fix the delete order, and did not lay out the seed positions.
- **How I verified:** before approving, I added those three requirements (blast-radius tests including another user's service → 404; delete the service first, then `$pull` its id, recorded as a known limitation; seed positions top-down). I checked every expected value in G1–G18 against spec C5 and the §7 fixtures (none changed), then in Postman: Database's blast radius returned SEV1 with Auth Service and Payments at depth 1, API Gateway at 2, Web App at 3 (total 5, critical 3), and "Database depends on Web App" returned 400 `CYCLE_DETECTED`.
- **Outcome:** 77 tests passing; later extended with G19–G21 (dangling ids, cyclic data, unknown id) in [`c5f0a5b`](https://github.com/SrivArchit/blast-radius/commit/c5f0a5b).

#### 3. Phase 3: a design change, `rootServiceCriticality`

[PR #3](https://github.com/SrivArchit/blast-radius/pull/3) · [`c8c79a2`](https://github.com/SrivArchit/blast-radius/commit/c8c79a2) (models) · [`f79a4d1`](https://github.com/SrivArchit/blast-radius/commit/f79a4d1) (incidents, postmortem, analytics API)

- **What Code0 did:** planned and built incidents with immutable snapshots, the timeline, resolve, postmortem get-or-create and analytics, with 39 new tests.
- **What was wrong:** severity counts the failed service as well as the impacted ones, but the snapshot holds impacted services only. A postmortem could therefore not explain its own severity (a Database incident is SEV1 partly because Database itself is critical).
- **How I verified:** I sent the plan back with one change: add `rootServiceCriticality` to Incident (required, immutable, set from the blast radius at creation), return it from the API and print "Root service: <name> (<criticality>)." in the summary, updating the affected tests. After a fresh seed, in Postman: analytics returned MTTR 55, most fragile Database (2), 1 open / 0 investigating / 4 resolved; two GETs of a postmortem returned the same id with "Root service: Database (critical)"; an update on a resolved incident returned 409 `INVALID_STATE`.
- **Outcome:** 122 tests passing; the schema addition is recorded in the log and the Phase 3 plan.

#### 4. Phase 4: browser bugs, including the React Flow 13 drag fix

[PR #4](https://github.com/SrivArchit/blast-radius/pull/4) · [`8b0d78e`](https://github.com/SrivArchit/blast-radius/commit/8b0d78e) (architecture editor)

- **What Code0 did:** wrote the Vite + React client and the architecture editor; the build passed, but Code0 could not run it in a browser. npm had installed `@xyflow/react` 13.1.0 rather than the spec's v12.
- **What was wrong:** my browser check found a dark canvas in a light app, zoom controls as solid blue blocks, and nodes that could not be dragged (no position request was sent). Code0 traced them to React Flow 13: `colorMode` became `forceColorMode`; the app's unlayered `button` styles beat React Flow's layered CSS; and `onNodesChange` now receives a `NodeChangeset` object with no `.filter`, so every change threw before it was applied. The handler had been written for v12.
- **How I verified:** I asked for a diagnosis before any change and the smallest fix. Then, in Chrome with DevTools open against Atlas: a drag sent one PATCH on drop and the position survived a reload; add, rename, re-rate, delete and connect worked; Database → Web App showed the cycle error with no edge; Delete/Backspace did nothing; with the server stopped the banner said "Cannot reach the API"; after a reseed, a reload sent me to `/login`.
- **Outcome:** I approved keeping React Flow 13 and wrote spec amendment C11.

#### 5. Process: Code0's auto-commits, and how I split them

[PR #2](https://github.com/SrivArchit/blast-radius/pull/2) · [PR #3](https://github.com/SrivArchit/blast-radius/pull/3) · [PR #4](https://github.com/SrivArchit/blast-radius/pull/4) · [PR #5](https://github.com/SrivArchit/blast-radius/pull/5)

- **What Code0 did:** the spec says the tool never commits, but Code0 committed completed tasks itself. Phases 2, 3 and 4 each became one large commit (Phase 2's included my `graph.js`). In Phase 5 it made one commit per task, but each commit held the *next* task's work under the previous task's name.
- **What was wrong:** commits that did not match their content, which would make the history useless for review.
- **How I handled and verified it:** for each phase I reset the branch to its starting commit (keeping every change in the working tree) and recommitted with the per-commit `git add` lists from the phase report, checking each commit's file list. For Phase 5 I changed the plan first so that every file belonged to exactly one commit and no `git add -p` was needed.
- **Outcome:** labelled, reviewable history: 7 commits in Phase 2, 6 in Phase 3, 5 in Phase 4 and 5 in Phase 5. Code0's original auto-commits are not in the published history; they are recorded in the "Git note" of each phase in the log.

---

## Repo map

```
blast-radius/
├── .github/workflows/ci.yml   CI: server tests + client build (Node 22)
├── docs/
│   ├── SPEC.md                specification (Parts A, B, C)
│   ├── code0-plans/           the approved Code0 plan of each phase
│   └── screenshots/
├── DEVELOPMENT_LOG.md         per-phase log: decisions, prompts, real test output, my verification
├── server/
│   ├── .env.example
│   ├── scripts/seed.js        npm run seed
│   ├── vitest.config.mjs
│   └── src/
│       ├── app.js             builds the Express app (no listen, no DB)
│       ├── server.js          validates config, connects, listens
│       ├── models/            User, Service, Incident, Postmortem
│       ├── routes/            endpoints + validation
│       ├── controllers/       thin: request → service → response
│       ├── services/          business rules (auth, services, incidents, postmortem, analytics)
│       ├── middleware/        requireAuth, validate, notFound, errorHandler
│       ├── utils/             graph.js, config, AppError
│       └── tests/             Vitest + supertest suites and helpers
└── client/
    ├── .env.example
    ├── index.html, vite.config.js
    └── src/
        ├── main.jsx, App.jsx  routes (protected: editor, incidents, incident, analytics)
        ├── api/               axios instance and one module per resource
        ├── hooks/             data loading and actions per page
        ├── components/        graph, panels, badges, tables, forms, chart
        ├── pages/             Login, Register, Editor, Incidents, IncidentDetail, Analytics
        ├── utils/format.js    date and duration display
        └── styles.css         the one stylesheet
```
