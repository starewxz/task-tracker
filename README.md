# Task Tracker

## Overview

A full-stack, Jira/Trello-style task tracker: teams organize work in
**workspaces**, each workspace holds **projects**, and each project has a
**Kanban board** of **tasks** with comments, activity history, and live
multi-user updates over WebSocket. Built as a full-stack technical
assignment with a NestJS + PostgreSQL backend and a React + TypeScript
frontend, both fully implemented and tested end to end.

```bash
docker compose up --build
```

- Frontend: http://localhost:5173
- Backend API: http://localhost:3000
- Swagger: http://localhost:3000/api/docs
- Health check: http://localhost:3000/health

## Features

**Accounts & access**
- Register / log in / log out, with short-lived JWT access tokens and
  rotating, `HttpOnly`-cookie refresh tokens
- Protected routes on the frontend; session restored automatically on reload
- Workspaces with **Owner** / **Member** roles; owners manage membership,
  projects, and moderate any comment

**Work management**
- Workspaces → Projects → Tasks, each scoped and authorized against its
  parent
- Kanban board (To do / In progress / Done) with drag-and-drop status changes
- Task filtering (status, priority, assignee) and pagination
- Task detail panel: title, description, status, priority, assignee, due
  date, created date
- Comments: add / edit-own / delete-own, with workspace owners able to
  moderate any comment
- Task activity/history: every tracked field change (status, priority,
  assignee, title, due date) recorded with who/what/when

**Realtime & UX**
- WebSocket (Socket.IO) broadcasts task status/assignee changes to everyone
  viewing that project's board, live, without a page refresh
- Loading/empty/error states throughout, with retry actions on failures
- Toast notifications for successful actions
- Responsive layout (desktop/tablet/mobile), with the Kanban board scrolling
  horizontally instead of squeezing columns on small screens
- A small design-token-based UI system (spacing/color/radius/shadow/type
  scale) shared by every screen

**Platform**
- Swagger/OpenAPI docs for the whole API
- `/health` endpoint reporting both process liveness and database
  connectivity
- Structured request logging with response times
- Dockerized end to end, with migration-based database setup
- CI pipeline (lint + build + tests) on every push/PR

## Tech Stack

**Backend**
- NestJS + TypeScript
- Prisma + PostgreSQL
- JWT (access + refresh) via `@nestjs/jwt` / `passport-jwt`
- Argon2 password hashing
- Socket.IO (`@nestjs/websockets`) for realtime updates
- `class-validator` / `class-transformer` for DTO validation
- Helmet, `@nestjs/throttler` for rate limiting
- `@nestjs/swagger` for API docs
- Jest (unit) + Jest/Supertest (e2e)

**Frontend**
- React 19 + TypeScript + Vite
- React Router
- TanStack React Query (server state, caching, optimistic updates)
- React Hook Form + Zod (forms/validation)
- Axios (with a single-flight 401-refresh-and-retry interceptor)
- `@dnd-kit/core` (drag and drop)
- `socket.io-client` (realtime)
- Vitest + React Testing Library

**Infrastructure**
- Docker + Docker Compose (three services: `postgres`, `backend`, `frontend`)
- GitHub Actions CI

## Architecture

### Backend: Controller → Service → Prisma → PostgreSQL

Every backend feature follows the same layering, with no exceptions:

```
HTTP request
   ↓
Controller        — routing, @UseGuards(JwtAuthGuard), DTO binding, Swagger
   ↓
Service           — business rules, authorization checks, transactions
   ↓
Prisma             — typed queries, the only thing that touches SQL
   ↓
PostgreSQL
```

Controllers never call Prisma directly, and services never read the raw
`Request`/`Response` — HTTP concerns (guards, status codes, cookies) stay in
the controller layer.

**Modules** (`backend/src/`):

| Module | Responsibility |
|---|---|
| `auth/` | register/login/refresh/logout, JWT strategy, Argon2 password hashing, refresh-token rotation |
| `users/` | `GET /users/me` |
| `workspaces/` | workspace CRUD, membership, `WorkspaceAccessService` (the shared owner/member authorization gate every other module reuses) |
| `projects/` | project CRUD, scoped to a workspace |
| `tasks/` | task CRUD, filtering, pagination, `TaskAccessService` (resolves task → project → workspace for modules that only have a `taskId`), task-history recording, realtime emission |
| `comments/` | comment CRUD, author-or-owner permission checks |
| `task-history/` | read-only activity feed per task |
| `realtime/` | the Socket.IO gateway — connection auth, room membership; **no business logic** lives here |
| `health/` | liveness + DB connectivity check |
| `common/` | global guard, exception filter, logging interceptor, `@CurrentUser()` decorator |
| `config/` | typed configuration + startup env validation |
| `prisma/` | `PrismaService` (a `@Global()` module — injected anywhere without re-importing) |

### Frontend structure

```
frontend/src/
├── api/            # one file per resource — the only place axios is called
├── app/            # router, providers (React Query, Auth, Toast), error boundary
├── components/
│   ├── ui/         # design-system primitives (Button, Modal, TextField, EmptyState, …)
│   └── layout/     # AppLayout (sidebar/header shell)
├── features/
│   ├── auth/       # login/register forms, AuthContext, route guards
│   ├── workspaces/ # workspace creation form
│   ├── projects/   # project creation form
│   └── tasks/      # KanbanBoard, TaskCard, TaskModal, TaskComments, TaskActivity, useProjectRealtime
├── hooks/          # useAuth, useToast
├── lib/            # accessTokenStore, error-message mapping
├── pages/          # DashboardPage, ProjectBoardPage, Login/RegisterPage
└── types/          # shared TypeScript types, mirrored from backend DTOs
```

Data fetching is centralized through TanStack Query: every screen calls a
typed function from `api/`, never `axios`/`fetch` directly, and mutations
invalidate the relevant query keys (or apply an optimistic update, as the
Kanban drag-and-drop does) rather than each component managing its own
loading/error state by hand.

### WebSocket communication

A single Socket.IO gateway (`realtime/realtime.gateway.ts`) handles
connections and room membership only; it has no business logic. Task
mutations — and their authorization, history recording, and transaction —
stay entirely in `TasksService`, which calls `gateway.emitTaskUpdated()`
once (and only once) its database transaction has committed.

1. The frontend connects with the same JWT access token used for REST calls
   (`{ auth: { token } }` in the handshake); an invalid/missing token is
   disconnected immediately.
2. The client joins a per-project room (`project:<projectId>`) via
   `project:join`, authorized the same way REST access is — the gateway
   resolves the project's workspace and requires membership.
3. On `PATCH /projects/:projectId/tasks/:taskId`, if `status` and/or
   `assigneeId` actually changed, `TasksService` emits `task.updated`
   (`{ taskId, projectId, changes, updatedBy }`) to that project's room —
   never globally, and never for a change that got rolled back.
4. The frontend (`useProjectRealtime`) joins the room for the board the user
   has open, invalidates the task list query on `task.updated`, and skips
   events where `updatedBy` is the current user (the backend broadcasts to
   the whole room including the sender, so the client is what dedupes a
   user's own change from redundantly re-processing itself). It also tracks
   and surfaces connection status (connecting/live/reconnecting/offline) in
   the UI.

## Database

**PostgreSQL** was chosen because the domain is inherently relational:
workspaces own projects, projects own tasks, tasks have assignees/creators/
comments/history — all foreign-key relationships with real referential
integrity requirements (e.g. deleting a workspace should cascade to its
projects and tasks; a task's assignee must actually be a workspace member).
A document store would just push that integrity checking into application
code for no benefit here.

**Schema** (`backend/prisma/schema.prisma`), applied via **versioned Prisma
migrations** (`backend/prisma/migrations/`) — never `db push` against a
shared environment:

```
User ──< WorkspaceMember >── Workspace ──< Project ──< Task >── Comment
  │                              │(owner)                 │
  └──< RefreshToken              │                         └──< TaskHistory
                                  └── (cascade: delete workspace → members, projects, tasks, …)
```

- **Foreign keys** everywhere, with explicit `onDelete` behavior chosen per
  relationship: `Cascade` for ownership chains (delete a workspace → its
  members/projects/tasks/comments/history go with it), `SetNull` for a
  task's assignee (removing a member shouldn't delete their assigned
  tasks), `Restrict` for a task's creator (a user row can't be deleted out
  from under tasks they created).
- **Transactions** (`prisma.$transaction`) wherever multiple writes must
  succeed or fail together: a task update and its `TaskHistory` rows commit
  atomically (a history-write failure rolls the task change back with it),
  and `findAll` batches `findMany` + `count` into one round trip for
  pagination.
- **Indexes**: every foreign key is indexed (`workspaceId`, `projectId`,
  `taskId`, `assigneeId`, …), plus a composite `Task(projectId, status)`
  index for the Kanban board's primary query — a project's tasks grouped by
  column — and a unique compound index on `WorkspaceMember(workspaceId,
  userId)` so membership lookups and the "already a member" check are both
  single index hits.
- **UUID primary keys** throughout, so ids are client-generatable and merge
  -friendly.

## Authentication

- **Access tokens**: short-lived JWTs (`JWT_ACCESS_EXPIRES_IN`, default
  15m), signed with `JWT_ACCESS_SECRET`, carrying only `{ sub: userId }`.
  Sent as `Authorization: Bearer <token>` and verified by a Passport
  `JwtStrategy` that trusts the signature rather than hitting the database
  on every request.
- **Refresh tokens**: longer-lived JWTs (`JWT_REFRESH_EXPIRES_IN`, default
  7d), signed with a **separate** secret (`JWT_REFRESH_SECRET`) so leaking
  one token type can't be used to mint the other. Delivered exclusively as
  an **`HttpOnly` cookie** (`refresh_token`, path `/auth`) — never in a JSON
  body, never readable by frontend JavaScript.
- **Hashed refresh tokens**: only a SHA-256 hash of each issued refresh
  token is stored in the `refresh_tokens` table, never the raw value — one
  row per token (not one field on `User`), so a user can hold multiple
  independently-revocable sessions/devices at once.
- **Rotation**: every `POST /auth/refresh` revokes the presented token and
  issues a new one. If an already-*revoked* token is presented again (reuse
  of a stolen/replayed token), every active session for that user is
  revoked immediately as a theft-detection response — not just the one
  token.
- On the frontend, the access token lives **in memory only**
  (`lib/accessTokenStore.ts`) — never `localStorage`. A page reload loses it
  by design; `AuthProvider` calls `POST /auth/refresh` on startup (the
  cookie survives the reload) before rendering anything that needs auth
  state, and a single-flight interceptor coalesces concurrent 401s into one
  refresh call instead of one per failed request.

Real secrets are never in this repo — see [Environment configuration](#environment-configuration).

## Authorization

- **Workspace roles**: `OWNER` / `MEMBER`, checked by a single shared
  `WorkspaceAccessService.requireMember()` / `.requireOwner()` that every
  other module (projects, tasks, comments, realtime) calls rather than
  re-implementing the check. Owners can manage membership, create/delete
  projects, and delete tasks; members can do everything else (create/edit
  tasks, comment) within workspaces they belong to.
- **IDOR protection**: nested resources are looked up *scoped to their
  parent* in a single query — e.g. a task fetch is
  `findFirst({ id: taskId, projectId })`, not `findUnique({ id: taskId })`
  followed by a separate ownership check. A task that exists but belongs to
  a different project resolves to the same 404 as one that doesn't exist at
  all, so IDs can't be probed to distinguish "wrong project" from
  "nonexistent." The same pattern is used for projects-in-workspace and
  comments-in-task. Non-membership consistently returns 403 (workspace
  confirmed to exist, caller just isn't in it) while a nonexistent parent
  returns 404 — the two are never conflated in a way that would leak
  existence.
- **Comment permissions**: a comment's author can always edit/delete it;
  anyone else must be the workspace `OWNER`. This is checked in
  `CommentsService` itself (comment ownership isn't a workspace-role
  concept), not folded into `WorkspaceAccessService`.
- **Cross-module access resolution**: `TaskAccessService` mirrors
  `WorkspaceAccessService` one level down for `Comments`/`TaskHistory`,
  whose routes only carry a `taskId` (not `:projectId`) — it resolves
  task → project → workspace, then defers to the same
  `WorkspaceAccessService` for the actual decision, so there's exactly one
  place the owner/member rule is implemented.
- **Realtime authorization**: joining a project's Socket.IO room runs the
  identical `WorkspaceAccessService.requireMember()` check as the REST API
  — a non-member gets a rejection event, never a joined room.

## Security

- **DTO validation**: every mutating endpoint validates its body with
  `class-validator` decorators on a typed DTO.
- **Global whitelist validation**: `ValidationPipe({ whitelist: true,
  forbidNonWhitelisted: true, transform: true })` — unexpected fields are
  rejected outright, not silently dropped or passed through.
- **Helmet** sets standard security headers on every response.
- **CORS**: locked to a single configured origin (`FRONTEND_URL`), with
  `credentials: true` for the refresh cookie — no wildcard `origin: '*'`
  anywhere in the codebase (verified by repo-wide search).
- **Rate limiting**: `@nestjs/throttler`, app-wide default from
  `THROTTLE_TTL`/`THROTTLE_LIMIT` (env-configured, 60s / 100 requests by
  default), with `/auth/register` and `/auth/login` tightened to 5/min and
  `/auth/refresh` to 20/min — the endpoints most attractive to credential
  stuffing and brute force.
- **Password hashing**: Argon2id (via a small `PasswordService`
  abstraction — nothing else calls the hashing library directly), with
  server-side password rules (min 8 chars, upper + lower + digit) enforced
  before a password ever reaches the hasher.
- **Refresh-token hashing**: see [Authentication](#authentication) — only a
  SHA-256 hash is ever persisted.
- **JWT validation**: access and refresh tokens are signed with separate
  secrets; both are validated by signature and expiry, and refresh tokens
  are additionally checked against their (unexpired, unrevoked) database
  row on every use.
- **Authorization guards**: `JwtAuthGuard` on every controller that isn't
  `auth`/`health`, plus the service-level ownership/membership checks
  described above — a valid token alone is never sufficient to access
  another user's data.
- **No secrets in responses**: `passwordHash` and refresh-token hashes are
  never serialized — every response goes through an explicit response DTO
  (`user.mapper.ts`, `task.mapper.ts`, etc.), never a raw Prisma object.
- **Consistent error responses**: a global `HttpExceptionFilter` shapes
  every error the same way (`statusCode`, `timestamp`, `path`, `message`)
  and only logs 5xx failures at error severity with a stack trace — 4xx
  (bad input, failed auth) is normal traffic, logged at `warn` without a
  trace, so real failures aren't buried in routine-rejection noise.
- Audited for hardcoded secrets, leftover debug logging, and `TODO`/`FIXME`
  markers before submission — see [Security audit](#security-audit-summary)
  below.

## Realtime

Covered in detail under [Architecture → WebSocket communication](#websocket-communication).
In short: Socket.IO, JWT-authenticated handshake, one room per project,
`task.updated` broadcast only for status/assignee changes, only after the
triggering transaction commits, scoped to that project's room only.

## Testing

**Backend** (`cd backend`):

```bash
npm run lint       # ESLint
npm run build       # TypeScript build (nest build)
npm test             # unit tests (Jest) — 118 tests across 11 suites
npm run test:e2e     # e2e tests (Jest + Supertest, real HTTP + real Postgres) — 15 tests across 8 suites
```

Unit tests mock Prisma/JWT/the realtime gateway and cover service-level
business rules: registration/login/refresh/logout (including rotation and
theft-detection on reuse), workspace/project/task authorization (member vs.
owner, IDOR-safe scoped lookups), task-history diffing, comment
author-or-owner permissions, and realtime room-join authorization.

E2e tests drive the real HTTP layer (cookies included) against a real
PostgreSQL database end to end: full register → login → `GET /users/me` →
refresh → logout → `GET /users/me` (expects `401`); workspace creation →
member invitation → member-vs-owner access; project and task CRUD with
cross-workspace/cross-project IDOR checks; the full comment
create/edit/delete authorization flow; and a real Socket.IO client
connecting, joining a room, and receiving a broadcast `task.updated` event.

**Frontend** (`cd frontend`):

```bash
npm run lint       # ESLint
npm run build       # tsc -b && vite build
npm test              # Vitest — 15 tests across 3 files
```

Frontend tests cover the token-refresh interceptor's single-flight
deduplication (the historically trickiest part of this codebase — see
`api/client.test.ts`), `AuthProvider`'s session-restore/logout behavior
including under React StrictMode's double-invoked effects
(`AuthContext.test.tsx`), and an integration regression test mounting the
real `TaskModal`/`TaskComments` tree to guard against a previously-fixed
nested-`<form>` bug (`TaskComments.integration.test.tsx`).

There is no browser-driven (Cypress/Playwright) end-to-end suite — see
[Trade-offs / Future improvements](#trade-offs--future-improvements).

## Running the project

The primary, intended way to run this project:

```bash
git clone <this-repo>
cd task-tracker
cp .env.example .env      # edit values if you want (safe defaults work as-is)
docker compose up --build
```

This starts three services:

1. **`postgres`** — starts first; the other services wait for its
   healthcheck (`pg_isready`) before starting.
2. **`backend`** — runs `npx prisma migrate deploy` (applying every
   committed migration) and *then* starts the API. No manual migration step
   is required, and nothing depends on a pre-existing local database — a
   completely clean `docker compose down -v && docker compose up --build`
   reproduces the full schema from scratch.
3. **`frontend`** — a static production build served on port 5173.

No further setup is required. See [Environment configuration](#environment-configuration)
for what each variable does.

**Running without Docker** (optional, for local development):

```bash
# Backend
cd backend
cp ../.env.example .env   # point DATABASE_URL at your local Postgres
npm install
npx prisma migrate deploy
npm run start:dev

# Frontend (separate terminal)
cd frontend
cp .env.example .env
npm install
npm run dev
```

## Environment configuration

Copy `.env.example` (repo root) to `.env` and adjust as needed — this is
what `docker-compose.yml` reads. **Never commit a real `.env` file**; only
`.env.example` is tracked (enforced by `.gitignore`).

| Variable | Used by | Purpose |
|---|---|---|
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | docker-compose, `postgres` | Database credentials/name |
| `DATABASE_URL` | backend (non-Docker use only) | Prisma connection string — under Docker this is built internally from the `POSTGRES_*` values so the backend reaches Postgres by container hostname |
| `PORT` | backend | Port the NestJS API listens on |
| `FRONTEND_URL` | backend | Allowed CORS origin, and the realtime gateway's allowed origin |
| `JWT_ACCESS_SECRET` / `JWT_ACCESS_EXPIRES_IN` | backend | Access-token signing key/lifetime |
| `JWT_REFRESH_SECRET` / `JWT_REFRESH_EXPIRES_IN` | backend | Refresh-token signing key/lifetime |
| `THROTTLE_TTL` / `THROTTLE_LIMIT` | backend | Default rate-limit window (seconds) / request count |
| `VITE_API_URL` | frontend | Base URL the frontend calls for both the REST API and the WebSocket connection (`socket.io-client` connects to the same origin — there is no separate `WEBSOCKET_URL`, since the Socket.IO gateway is served from the same NestJS process/port as the HTTP API) |

Generate real secrets for anything beyond local/CI use, e.g.:

```bash
openssl rand -base64 48
```

`.env.example` contains only placeholder values (`changeme-access-secret`,
etc.) — never real ones.

## API Documentation

Swagger/OpenAPI is served at **`/api/docs`** (http://localhost:3000/api/docs)
once the backend is running, documenting every endpoint below with request/
response schemas and the bearer-auth scheme. No secrets or token hashes
appear in any documented schema or example.

| Resource | Endpoints |
|---|---|
| Auth | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout` |
| Users | `GET /users/me` |
| Workspaces | `POST /workspaces`, `GET /workspaces`, `GET /workspaces/:id`, `PATCH /workspaces/:id`, `DELETE /workspaces/:id` |
| Workspace members | `POST /workspaces/:id/members`, `GET /workspaces/:id/members`, `DELETE /workspaces/:id/members/:userId` |
| Projects | `POST /workspaces/:workspaceId/projects`, `GET /workspaces/:workspaceId/projects`, `GET .../:projectId`, `PATCH .../:projectId`, `DELETE .../:projectId` |
| Tasks | `POST /projects/:projectId/tasks`, `GET /projects/:projectId/tasks` (filter/paginate), `GET .../:taskId`, `PATCH .../:taskId`, `DELETE .../:taskId` |
| Comments | `POST /tasks/:taskId/comments`, `GET /tasks/:taskId/comments`, `PATCH .../:commentId`, `DELETE .../:commentId` |
| Task history | `GET /tasks/:taskId/history` |
| Health | `GET /health` |

## Project structure

```
task-tracker/
├── backend/
│   ├── src/
│   │   ├── auth/ users/ workspaces/ projects/ tasks/ comments/ task-history/
│   │   ├── realtime/          # Socket.IO gateway
│   │   ├── health/            # GET /health (liveness + DB check)
│   │   ├── common/            # guards, filters, interceptors, decorators
│   │   ├── config/            # env validation + typed configuration
│   │   ├── prisma/            # PrismaService
│   │   └── main.ts
│   ├── prisma/
│   │   ├── schema.prisma
│   │   └── migrations/        # versioned, applied via `prisma migrate deploy`
│   ├── test/                  # e2e (Jest + Supertest)
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── api/ app/ components/ features/ hooks/ lib/ pages/ types/
│   │   └── main.tsx
│   └── Dockerfile
├── .github/workflows/ci.yml
├── docker-compose.yml
├── .env.example
└── README.md
```

## Security audit summary

Before submission, the full repository (excluding `node_modules`/`dist`)
was searched for: hardcoded passwords/secrets/API keys/tokens, leftover
`console.log`/debug statements, `TODO`/`FIXME` markers, unnecessary
`localhost` references, and CORS wildcards.

Results: no hardcoded secrets, no `TODO`/`FIXME` markers, no CORS
wildcards. The only `console.*` call in application code is a deliberate
`console.error` inside the top-level React `ErrorBoundary`
(`frontend/src/components/ErrorBoundary.tsx`) — standard practice for
surfacing an unhandled render error in DevTools; it never reaches the
rendered UI and logs no sensitive data. Every `localhost` reference is a
local-dev fallback default (e.g. `process.env.FRONTEND_URL ??
'http://localhost:5173'`) that's overridden by the real environment
variable in Docker/CI/production — none are hardcoded production values.
`.env` is git-ignored and was confirmed not tracked; `.env.example`
contains placeholder values only.

## Trade-offs / Future improvements

Deliberately out of scope for this assignment, in the interest of a
focused, stable submission over checking every possible box:

- **Redis** — not needed at this scale; the Socket.IO gateway runs on a
  single Nest instance, so no cross-instance pub/sub adapter is required
  yet. Would become necessary the moment the backend runs as more than one
  replica.
- **Cursor-based pagination** — task lists use offset/limit pagination,
  which is simple and sufficient at this data volume; cursor pagination
  would matter at a much larger scale where `OFFSET` gets expensive.
- **Email queue / notifications** — no email sending exists (no
  verification, no password reset, no digest emails).
- **More extensive frontend tests** — the current suite covers the
  highest-risk logic (token refresh, auth session restore, the nested-form
  regression) rather than full component coverage; there's no
  browser-driven Cypress/Playwright suite in this environment.
- **Code splitting** — the frontend ships as a single JS bundle (~525KB
  minified); route-based `import()` splitting would reduce initial load but
  wasn't necessary for an app this size.
- **Advanced CI/CD** — the GitHub Actions workflow runs lint/build/tests on
  every push and PR; it doesn't build/push Docker images, deploy, or run
  security scanning. Deliberately kept simple per the assignment's scope.
- **Refresh-token cleanup job** — expired/revoked `refresh_tokens` rows are
  never garbage-collected; they just stop being usable. A scheduled cleanup
  is a reasonable follow-up, not a correctness issue.
- **Account lockout** — repeated failed logins are slowed by the rate
  limiter but don't lock the account after N attempts.
