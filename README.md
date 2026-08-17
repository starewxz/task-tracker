# Task Tracker

A full-stack task tracker: NestJS + PostgreSQL/Prisma backend, React + Vite frontend.
This repository currently contains **the project foundation only** — see
[Implementation status](#implementation-status) for what is and isn't built yet.

## Tech stack

| Layer     | Technology |
|-----------|------------|
| Backend   | NestJS, TypeScript, Prisma ORM, PostgreSQL |
| Auth      | JWT (access + refresh tokens), Passport |
| Realtime  | Socket.IO / NestJS WebSockets (dependency installed, not yet wired up) |
| Frontend  | React, TypeScript, Vite |
| Routing   | React Router |
| Data      | TanStack Query, Axios |
| Forms     | React Hook Form + Zod |
| Drag & drop | dnd-kit (installed, not yet used) |
| Docs      | Swagger / OpenAPI (`@nestjs/swagger`) |
| Infra     | Docker, docker-compose |

## Folder structure

```
task-tracker/
├── backend/
│   ├── src/
│   │   ├── auth/            # register/login/refresh/logout + JWT strategy & guard
│   │   ├── users/           # current-user lookup
│   │   ├── workspaces/      # read-only foundation
│   │   ├── projects/        # read-only foundation
│   │   ├── tasks/           # read-only foundation
│   │   ├── common/          # decorators, guards, filters, interceptors, pipes
│   │   ├── prisma/          # PrismaModule / PrismaService
│   │   ├── config/          # env validation + typed configuration
│   │   ├── health/          # GET /health
│   │   ├── app.module.ts
│   │   └── main.ts
│   ├── prisma/schema.prisma
│   ├── test/                # e2e test scaffold
│   ├── Dockerfile
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── app/              # App shell, router, providers
│   │   ├── components/ui/    # shared presentational components
│   │   ├── features/auth/    # login/register forms, auth context, protected route
│   │   ├── features/{workspaces,projects,tasks}/  # empty, reserved for later steps
│   │   ├── pages/             # LoginPage, RegisterPage, DashboardPage
│   │   ├── services/api.ts    # Axios instance + 401 refresh interceptor
│   │   ├── hooks/, lib/, types/
│   │   └── main.tsx
│   ├── Dockerfile
│   └── package.json
├── docker-compose.yml
├── .env.example
└── README.md
```

## Environment variables

Copy `.env.example` to `.env` at the repo root before using Docker Compose, and
copy `backend/.env.example` / `frontend/.env.example` when running services
locally without Docker. **Never commit a real `.env` file.**

| Variable | Used by | Purpose |
|---|---|---|
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | docker-compose, backend | PostgreSQL credentials/database name |
| `DATABASE_URL` | backend (local only; compose derives it) | Prisma connection string |
| `JWT_ACCESS_SECRET` / `JWT_ACCESS_EXPIRES_IN` | backend | Access token signing |
| `JWT_REFRESH_SECRET` / `JWT_REFRESH_EXPIRES_IN` | backend | Refresh token signing |
| `CORS_ORIGIN` | backend | Allowed frontend origin |
| `THROTTLE_TTL` / `THROTTLE_LIMIT` | backend | Rate limiting window/limit |
| `VITE_API_URL` | frontend | Base URL the frontend calls |

## Running with Docker

```bash
cp .env.example .env   # then edit JWT secrets
docker compose up --build
```

- Backend: http://localhost:3000
- Swagger: http://localhost:3000/api/docs
- Frontend: http://localhost:5173
- PostgreSQL: localhost:5432

The backend container runs `prisma migrate deploy` before starting, so the schema
is applied automatically against the `postgres` service.

## Running the backend locally

```bash
cd backend
cp .env.example .env   # point DATABASE_URL at a local/dockerized Postgres
npm install
npx prisma migrate dev   # creates the database schema
npm run start:dev
```

- API: http://localhost:3000
- Swagger: http://localhost:3000/api/docs
- Health check: http://localhost:3000/health

## Running the frontend locally

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

- App: http://localhost:5173 (routes: `/login`, `/register`, `/dashboard`)

## Implementation status

**Implemented (foundation only):**
- Project restructured into `backend/` + `frontend/` in a single git repository
- NestJS module layout: `auth`, `users`, `workspaces`, `projects`, `tasks`, `common`, `prisma`, `config`, `health`
- Prisma schema for `User`, `Workspace`, `WorkspaceMember`, `Project`, `Task`, `Comment`, `TaskHistory` with enums, foreign keys, and indexes; initial migration applied
- Global `ValidationPipe` (whitelist + transform), Helmet, CORS, basic rate limiting, global exception filter, request logging interceptor
- Swagger at `/api/docs`
- Working `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout` (logout is a client-side no-op — see below), `JwtStrategy` + `JwtAuthGuard` + `CurrentUser` decorator, demonstrated on `GET /users/me`
- `GET /health`
- React app with routing (`/login`, `/register`, `/dashboard`), a `ProtectedRoute` foundation, React Hook Form + Zod forms, and a centralized Axios client with a 401 → refresh → retry interceptor
- Dockerfiles for both apps + root `docker-compose.yml` (postgres, backend, frontend)

**Intentionally NOT implemented yet** (per project scope for this step):
- Full CRUD for workspaces/projects/tasks (only minimal read endpoints exist, to prove the Controller → Service → Prisma pattern)
- Kanban board, drag-and-drop (dnd-kit is installed but unused)
- Comments and task history business logic (tables exist, no endpoints)
- WebSocket/Socket.IO gateway (dependencies installed, no gateway yet)
- Server-side refresh-token storage/rotation/revocation and session invalidation on logout
- Redis, CI/CD, complex authorization/roles beyond the `WorkspaceRole` enum on the schema

## Technical decisions

- **NestJS 10.x / Prisma 5.x** — pinned to these stable major versions rather than the newest majors available at the time of writing (NestJS 11/12, Prisma 7). Prisma 7 in particular changes the datasource/config model (driver adapters + `prisma.config.ts`) in a way that would add real complexity for no benefit at the foundation stage.
- **`Controller → Service → Prisma`** everywhere — no CQRS/DDD/Clean Architecture layers, per project constraints.
- **UUID primary keys** on every model for easier client-side ID generation and merge-friendly seed data later.
- **`AuthService.refresh` verifies the refresh token's signature only** — there is no refresh-token table yet, so tokens cannot currently be revoked server-side. This is the right amount of scaffolding for "prepare the architecture" without building the full session-management system that's explicitly out of scope for this step.
- **Feature-based frontend structure** (`features/auth`, `features/workspaces`, …) with shared primitives in `components/ui`, `hooks`, `lib`, and `types`, so later steps can be dropped into existing empty feature folders without restructuring.
