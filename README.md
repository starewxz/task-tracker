# Task Tracker

A full-stack task tracker for teams to organize work across workspaces, projects,
and tasks. See [Current status](#current-status) for exactly what is and isn't
implemented yet.

## Architecture

```
React (frontend)
   ↓  HTTP / JSON (Axios, withCredentials)
NestJS (backend)
   ↓
Prisma (ORM)
   ↓
PostgreSQL
```

The frontend never talks to the database directly. All access goes through the
NestJS API, and all database access inside the API goes through Prisma —
controllers never query the database directly (`Controller → Service → Prisma`).

## Repository structure

This is **one Git repository** containing two independent applications:

```
task-tracker/
├── backend/                  # NestJS + TypeScript API
│   ├── src/
│   │   ├── auth/              # register/login/refresh/logout, JWT strategy, password hashing
│   │   ├── users/              # GET /users/me + response DTO/mapper
│   │   ├── workspaces/         # module/controller/service scaffold — no logic yet
│   │   ├── projects/           # module/controller/service scaffold — no logic yet
│   │   ├── tasks/               # module/controller/service scaffold — no logic yet
│   │   ├── common/             # decorators, filters, guards, interceptors, utils
│   │   ├── prisma/              # PrismaModule / PrismaService
│   │   ├── config/              # env validation + typed configuration
│   │   ├── health/              # GET /health
│   │   ├── app.module.ts
│   │   └── main.ts
│   ├── prisma/schema.prisma
│   ├── test/                    # e2e tests (health + full auth flow)
│   ├── Dockerfile
│   └── package.json
├── frontend/                 # React + TypeScript + Vite app
│   ├── src/
│   │   ├── app/                 # App shell, router, providers
│   │   ├── components/ui/       # shared presentational components
│   │   ├── features/auth/       # auth API, context/provider, forms, route guards
│   │   ├── features/{workspaces,projects,tasks}/  # empty, reserved for later stages
│   │   ├── pages/                # LoginPage, RegisterPage, DashboardPage
│   │   ├── services/api.ts       # centralized Axios instance + 401-refresh interceptor
│   │   ├── hooks/, lib/, types/
│   │   └── main.tsx
│   ├── public/
│   ├── Dockerfile
│   └── package.json
├── docker-compose.yml
├── .env.example
├── .gitignore
└── README.md
```

Frontend and backend are deployed and versioned together but stay fully
independent apps — each has its own `package.json`, `tsconfig.json`, and
`Dockerfile`.

## Requirements

- Node.js 22+
- npm 10+
- Docker and Docker Compose v2 (the `docker compose` subcommand)
- PostgreSQL 16 (only if you want to run it outside Docker)

## Environment setup

Copy `.env.example` to `.env` at the repo root and adjust values — this file is
read by `docker-compose.yml`. **Never commit a real `.env` file**; only
`.env.example` is tracked in Git.

| Variable | Used by | Purpose |
|---|---|---|
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | docker-compose | PostgreSQL credentials/database name |
| `DATABASE_URL` | backend (local, non-Docker use) | Prisma connection string |
| `PORT` | backend | Port the NestJS API listens on |
| `FRONTEND_URL` | backend | Allowed CORS origin |
| `JWT_ACCESS_SECRET` / `JWT_ACCESS_EXPIRES_IN` | backend | Access-token signing key/lifetime |
| `JWT_REFRESH_SECRET` / `JWT_REFRESH_EXPIRES_IN` | backend | Refresh-token signing key/lifetime |
| `THROTTLE_TTL` / `THROTTLE_LIMIT` | backend | Default rate-limit window/limit |
| `VITE_API_URL` | frontend | Base URL the frontend calls |

When running docker-compose, the backend's `DATABASE_URL` is built internally
from `POSTGRES_*` so it can reach the `postgres` service by container hostname
— you don't need to edit it by hand for Docker use.

## Local development

**Backend:**

```bash
cd backend
cp ../.env.example .env   # then point DATABASE_URL at localhost:5432
npm install
npx prisma migrate dev     # applies the schema to your local Postgres
npm run start:dev
```

- API: http://localhost:3000
- Health check: http://localhost:3000/health
- Swagger: http://localhost:3000/api/docs

**Frontend:**

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

- App: http://localhost:5173 — routes: `/login`, `/register`, `/dashboard`

## Docker

```bash
cp .env.example .env   # edit values as needed
docker compose up --build
```

This starts three services: `postgres` (named volume, so data survives
restarts), `backend`, and `frontend`. The backend runs `prisma migrate deploy`
before starting so the schema is applied automatically, and reaches Postgres
over the Docker network at hostname `postgres`.

- Backend: http://localhost:3000
- Swagger: http://localhost:3000/api/docs
- Frontend: http://localhost:5173
- PostgreSQL: localhost:5432

## API documentation

Swagger/OpenAPI is served at **`/api/docs`** (http://localhost:3000/api/docs).
It documents `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`,
`POST /auth/logout`, `GET /users/me`, and `GET /health`, with request/response
schemas. No secrets or token hashes appear in the documented schemas or
examples — only the bearer-auth scheme itself is declared.

## Realtime (WebSocket) API

A Socket.IO gateway (`backend/src/realtime/realtime.gateway.ts`) broadcasts
task changes to connected clients. It handles connections, authentication,
and room membership only — no business logic lives in the gateway; task
mutations (and their authorization/history/transaction behavior) stay in
`TasksService`, which calls `RealtimeGateway.emitTaskUpdated()` once its
transaction has committed.

**Connecting**: clients connect to the same origin/port as the HTTP API and
authenticate with the same JWT access token used for REST calls — either as
`{ auth: { token } }` in the Socket.IO handshake (preferred) or an
`Authorization: Bearer <token>` header. A connection with a missing or
invalid token is disconnected immediately; no unauthenticated socket is ever
left connected.

```js
const socket = io('http://localhost:3000', { auth: { token: accessToken } });
```

**Rooms**: one room per project, named `project:<projectId>`. A client must
explicitly join:

```js
socket.emit('project:join', { projectId });
socket.once('project:joined', ({ projectId }) => { /* joined */ });
socket.once('project:join:error', ({ message }) => { /* rejected */ });
```

The join is authorized the same way the REST API authorizes project access:
the gateway resolves the project's `workspaceId` and calls the existing
`WorkspaceAccessService.requireMember()` — a user who isn't a member of that
workspace gets `project:join:error`, never a joined room. A nonexistent
project id gets the same generic error as an existing-but-inaccessible one,
so joining can't be used to probe which project ids exist.

**Events emitted by the server**:

| Event | When | Payload |
|---|---|---|
| `task.updated` | `PATCH /projects/:projectId/tasks/:taskId` changes `status` and/or `assigneeId` | `{ taskId, projectId, changes: { status?, assigneeId? }, updatedBy }` |

Broadcast only to `project:<projectId>` — never globally. Only fired when
`status`/`assigneeId` actually changed (re-sending the same value emits
nothing), and only after the update's database transaction has committed, so
a broadcast never fires for a change that got rolled back. `updatedBy` is a
user id only — no name, email, or other user data is included in the event.

## Authentication architecture

**Access tokens** are short-lived JWTs (`JWT_ACCESS_EXPIRES_IN`, default 15m),
signed with `JWT_ACCESS_SECRET`, carrying only `{ sub: userId }` — no email,
roles, or other data, so nothing sensitive is exposed if a token is decoded
client-side. They're sent as `Authorization: Bearer <token>` and verified by a
Passport `JwtStrategy` (`backend/src/auth/strategies/jwt.strategy.ts`) that
**does not query the database** on every request — it trusts the signature and
attaches `{ id: sub }` to the request. Routes that need fresh user data (like
`GET /users/me`) query explicitly instead.

**Refresh tokens** are longer-lived JWTs (`JWT_REFRESH_EXPIRES_IN`, default
7d), signed with a *separate* secret (`JWT_REFRESH_SECRET`) so an access-token
leak can't be used to mint refresh tokens or vice versa. Unlike access tokens,
refresh tokens are also checked against a database record on every use — the
JWT signature alone isn't enough to accept one.

**Refresh-token storage**: a `RefreshToken` table (not a single field on
`User`), one row per issued token, so a user can hold multiple concurrent
sessions/devices, each independently revocable:

```prisma
model RefreshToken {
  id        String    @id @default(uuid())
  userId    String
  tokenHash String    @unique   // SHA-256 of the token — never the raw token
  expiresAt DateTime
  createdAt DateTime  @default(now())
  revokedAt DateTime?
  user      User      @relation(fields: [userId], references: [id], onDelete: Cascade)
}
```

Only a SHA-256 hash of the token is stored, never the raw value. A fast hash
is deliberate here (unlike passwords): refresh tokens are already
high-entropy signed JWTs, not user-chosen low-entropy secrets, so there's no
brute-force risk to defend against — the hash is a lookup key, not a barrier.

**Rotation**: every `POST /auth/refresh` call revokes the presented token and
issues a brand new one (`AuthService.refresh`, `backend/src/auth/auth.service.ts`).
If a *revoked* token is presented again — meaning it was already used once
before, or possibly stolen and replayed — every active session for that user
is immediately revoked as a theft-detection response, not just the one token.

**Cookie strategy**: the refresh token is delivered exclusively as an
`HttpOnly` cookie (name `refresh_token`, path `/auth`), never in a JSON
response body and never read by frontend JavaScript:

```ts
res.cookie('refresh_token', refreshToken, {
  httpOnly: true,
  secure: NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/auth',
  maxAge: <parsed from JWT_REFRESH_EXPIRES_IN>,
});
```

`secure` is derived from `NODE_ENV` rather than a separate env var — it's
always on in production and off in local HTTP development, with one thing to
control instead of two that could drift out of sync. `sameSite: 'lax'` is
enough for the frontend/backend pair here (different ports, same registrable
domain `localhost`, so the cookie is still sent on `fetch`/XHR); a genuinely
cross-domain deployment would need `sameSite: 'none'` + `secure: true`.
`path: '/auth'` keeps the cookie out of every unrelated request instead of
being sent with the entire API surface.

**Password hashing**: [Argon2](https://github.com/ranisalt/node-argon2)
(`argon2id`, the library's default), via a small `PasswordService`
abstraction (`backend/src/auth/password.service.ts`) — nothing else in the
codebase calls the hashing library directly or compares passwords manually.
Chosen over bcrypt per the stage's stated preference; it has no 72-byte input
cap and is the current OWASP-recommended default.

**Login privacy**: invalid email and invalid password both return the same
`401 Invalid credentials` — the service never reveals which one was wrong.
When the email doesn't exist, a hash verification still runs (against a
lazily-generated dummy hash) so a timing difference doesn't leak whether an
account exists.

**Access-token/refresh-token relationship**: on the frontend, the access
token is held **in memory only** (`frontend/src/lib/accessTokenStore.ts` — a
plain module variable), never in `localStorage`/`sessionStorage`. On a full
page reload that memory is gone, so `AuthProvider` calls `POST /auth/refresh`
on startup (the cookie survives the reload) to get a fresh access token
before rendering anything that needs auth state — this is what keeps the user
logged in across reloads without ever putting a token in persistent storage.

## Security decisions

- Argon2id password hashing; passwords are validated (min 8 chars, upper +
  lower + digit) before ever reaching the hasher.
- JWT secrets, expiries, and the frontend origin all come from environment
  variables — nothing is hardcoded, and `ConfigModule` fails fast at startup
  if `DATABASE_URL`/`JWT_ACCESS_SECRET`/`JWT_REFRESH_SECRET` are missing.
- Short-lived access tokens (15m default) limit the damage window if one
  leaks; refresh tokens are rotated on every use and can't be replayed once
  rotated away.
- `passwordHash` and `tokenHash` are never serialized in any API response —
  `users/dto/user-response.dto.ts` + `user.mapper.ts` define the only shape
  that ever leaves the API for user data; nothing returns a raw Prisma object.
- `class-validator` DTOs + the global `ValidationPipe`
  (`whitelist`/`forbidNonWhitelisted`/`transform`) reject unexpected fields
  and malformed input before it reaches any service.
- `/auth/register` and `/auth/login` are throttled to 5 requests/minute,
  `/auth/refresh` to 20/minute — tighter than the app-wide default of
  100/minute, since these are the endpoints most attractive to credential
  stuffing and brute force.
- Helmet sets standard security headers on every response.

## Session/refresh-token storage

Refresh sessions live in the `refresh_tokens` table described above — this is
the deliberate choice over a single `refreshToken` column on `User`, since a
single column can't represent "logged in from two devices" or let one device
be revoked without logging out every other one.

## Test commands

```bash
cd backend
npm test           # unit tests — AuthService register/login/refresh/logout
npm run test:e2e    # e2e — health check + full register→login→me→refresh→logout→me(401) flow
npm run build        # TypeScript build
```

Unit tests mock Prisma/JWT/PasswordService and cover: successful registration,
duplicate-email rejection, password hashing (never stored/compared raw),
successful login, invalid email and invalid password (identical generic
error), refresh-token rotation, expired tokens, revoked-token reuse
(and that it revokes the whole session set), and logout as a safe no-op with
no active session. The e2e suite drives the real HTTP layer — including
cookies — through the full register → login → `GET /users/me` → refresh →
logout → `GET /users/me` (expects `401`) flow, plus duplicate-registration
and invalid-credential checks.

## Known limitations

- **No browser-driven UI test was run this stage** — no browser automation
  tool was available in this environment. The flow was verified thoroughly
  at the HTTP/cookie level (curl, and the e2e suite above) against both the
  local dev server and the Dockerized backend; the frontend's build,
  typecheck, and lint all pass, and the code paths were reviewed manually.
  A manual click-through per the stage's step list is still worth doing
  before shipping.
- No account lockout after repeated failed logins beyond the rate limiter —
  the throttler slows brute force but doesn't lock an account.
- No "forgot password" / email verification flow yet.
- Refresh-token rows are never garbage-collected; an expired/revoked row just
  stops being usable. A cleanup job is a later-stage concern.
- `sameSite: 'lax'` assumes frontend and backend share a registrable domain
  in production (e.g. `app.example.com` + `api.example.com`) or sit behind
  the same reverse-proxy origin. A split-domain deployment needs
  `sameSite: 'none'` and `secure: true`.

## Current status

**Stage 1 (foundation) and Stage 2 (authentication & users) are complete.**

**Implemented in Stage 2:**
- `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`,
  `POST /auth/logout`, `GET /users/me` — fully working, not scaffolding
- Argon2 password hashing via `PasswordService`
- JWT access tokens (`{ sub }` payload only) + rotating, DB-backed,
  HttpOnly-cookie refresh tokens with theft detection on reuse
- `RefreshToken` Prisma model + migration
- `JwtStrategy`, `JwtAuthGuard`, `@CurrentUser()` decorator
- `RegisterDto`, `LoginDto` with `class-validator` rules; no request-body
  refresh DTO since the refresh token travels exclusively via cookie
- Stricter throttling on auth endpoints than the app-wide default
- Swagger documentation for every auth/user endpoint
- 13 unit tests (`auth.service.spec.ts`) + e2e tests covering the full
  register → login → me → refresh → logout → me(401) flow
- Frontend: `features/auth/` (API calls, Zod schemas, context/provider,
  forms), in-memory-only access token, `withCredentials` Axios client with a
  single-flight 401-refresh-and-retry interceptor, `ProtectedRoute` /
  `GuestRoute` route guards, startup session restore via refresh

**Intentionally NOT implemented yet** (belongs to later stages):
- Workspace CRUD, project CRUD, task CRUD
- Comments, task history
- WebSocket / Socket.IO functionality
- Kanban board / drag-and-drop functionality
- Redis
- CI/CD
- Optimistic updates
- Cursor pagination
- Storybook

## Technical decisions

- **NestJS 10.x / Prisma 5.x** — pinned to these stable major versions rather
  than the newest majors available (NestJS 11/12, Prisma 7). Prisma 7 changes
  the datasource/config model (driver adapters + `prisma.config.ts`) in a way
  that adds real complexity with no benefit at this stage.
- **`Controller → Service → Prisma`** everywhere — no CQRS/DDD/Clean
  Architecture layers, per project constraints. Cookie construction lives in
  the controller (an HTTP-transport concern); `AuthService` only ever deals
  in plain token strings and Prisma calls.
- **UUID primary keys** on every model, for merge-friendly, client-generatable
  IDs later.
- **Composite index `Task(projectId, status)`** in addition to the individual
  `projectId`/`status` indexes — the Kanban board's primary query is "this
  project's tasks, filtered/grouped by column (status)," and a composite index
  serves that combined filter directly instead of intersecting two
  single-column index scans.
- **Argon2 over bcrypt** per the stage's stated preference — see
  [Authentication architecture](#authentication-architecture).
- **Feature-based frontend structure** (`features/auth`, `features/workspaces`,
  …) with shared primitives in `components/ui`, `hooks`, `lib`, `types`, so
  later stages can be dropped into existing empty feature folders without
  restructuring.
