# Task Tracker

A full-stack task tracker for teams to organize work across workspaces, projects,
and tasks. This repository currently contains **the project foundation only** —
see [Current status](#current-status) for exactly what is and isn't implemented.

## Architecture

```
React (frontend)
   ↓  HTTP / JSON (Axios)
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
│   │   ├── auth/             # module/controller/service scaffold — no logic yet
│   │   ├── users/            # module/controller/service scaffold — no logic yet
│   │   ├── workspaces/       # module/controller/service scaffold — no logic yet
│   │   ├── projects/         # module/controller/service scaffold — no logic yet
│   │   ├── tasks/            # module/controller/service scaffold — no logic yet
│   │   ├── common/           # decorators, filters, guards, interceptors, pipes
│   │   ├── prisma/           # PrismaModule / PrismaService
│   │   ├── config/           # env validation + typed configuration
│   │   ├── health/           # GET /health
│   │   ├── app.module.ts
│   │   └── main.ts
│   ├── prisma/schema.prisma
│   ├── test/
│   ├── Dockerfile
│   └── package.json
├── frontend/                 # React + TypeScript + Vite app
│   ├── src/
│   │   ├── app/               # App shell, router, providers
│   │   ├── components/ui/     # shared presentational components
│   │   ├── features/auth/     # login/register forms (placeholder — no real auth yet)
│   │   ├── features/{workspaces,projects,tasks}/  # empty, reserved for later stages
│   │   ├── pages/              # LoginPage, RegisterPage, DashboardPage
│   │   ├── services/api.ts     # centralized Axios instance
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
| `JWT_ACCESS_SECRET` / `JWT_ACCESS_EXPIRES_IN` | backend | Reserved for the auth stage — not yet used |
| `JWT_REFRESH_SECRET` / `JWT_REFRESH_EXPIRES_IN` | backend | Reserved for the auth stage — not yet used |
| `THROTTLE_TTL` / `THROTTLE_LIMIT` | backend | Rate limiting window/limit |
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

Swagger/OpenAPI is served at **`/api/docs`** (http://localhost:3000/api/docs)
once the backend is running. It currently only documents `GET /health`, since
no other routes are implemented yet.

## Current status

This is **Stage 1 — foundation only**. Nothing beyond project structure,
tooling, and scaffolding is implemented yet.

**Implemented:**
- Single-repo `backend/` + `frontend/` structure
- NestJS module layout: `auth`, `users`, `workspaces`, `projects`, `tasks`
  (module/controller/service scaffolding, no routes or business logic),
  `common` (filters/interceptors wired; decorators/guards/pipes reserved for
  later), `prisma`, `config`, `health`
- Prisma schema for `User`, `Workspace`, `WorkspaceMember`, `Project`, `Task`,
  `Comment`, `TaskHistory` with enums, relations, and indexes — migrations
  applied against PostgreSQL
- Global `ValidationPipe` (whitelist, forbidNonWhitelisted, transform), Helmet,
  CORS via `FRONTEND_URL`, `@nestjs/throttler` rate limiting, a global
  exception filter, and a request-logging interceptor
- Swagger at `/api/docs`
- `GET /health` (no auth required)
- React app with working routing between `/login`, `/register`, `/dashboard`,
  placeholder forms built with React Hook Form + Zod, and a centralized Axios
  client reading `VITE_API_URL`
- `docker-compose.yml` with `postgres` (named volume), `backend`, `frontend`,
  using `docker compose` (v2) syntax

**Intentionally NOT implemented yet:**
- Registration logic, login logic, JWT authentication flow, refresh-token logic
- Workspace CRUD, project CRUD, task CRUD
- Comments, task history
- WebSocket / Socket.IO functionality
- Kanban board / drag-and-drop functionality
- Redis
- CI/CD
- Optimistic updates
- Cursor pagination
- Storybook

These all belong to later stages and are deliberately left out so this stage
stays a clean, minimal foundation.

## Technical decisions

- **NestJS 10.x / Prisma 5.x** — pinned to these stable major versions rather
  than the newest majors available (NestJS 11/12, Prisma 7). Prisma 7 changes
  the datasource/config model (driver adapters + `prisma.config.ts`) in a way
  that adds real complexity with no benefit at this stage.
- **`Controller → Service → Prisma`** everywhere — no CQRS/DDD/Clean
  Architecture layers, per project constraints.
- **UUID primary keys** on every model, for merge-friendly, client-generatable
  IDs later.
- **Composite index `Task(projectId, status)`** in addition to the individual
  `projectId`/`status` indexes — the Kanban board's primary query is "this
  project's tasks, filtered/grouped by column (status)," and a composite index
  serves that combined filter directly instead of intersecting two
  single-column index scans.
- **JWT/bcrypt/passport packages are installed but unused** — `auth/` has no
  working authentication logic yet, but the packages and the `JWT_*` env vars
  are in place so the next stage can wire them up without a dependency change.
- **Feature-based frontend structure** (`features/auth`, `features/workspaces`,
  …) with shared primitives in `components/ui`, `hooks`, `lib`, `types`, so
  later stages can be dropped into existing empty feature folders without
  restructuring.
