# ResQNet — Docker & Local Development Guide

## 1. Docker Services (`docker-compose.yml`)

| Service | Image / Build | Port | Purpose |
|---|---|---|---|
| `postgres` | `postgis/postgis:16-3.4-alpine` | `5432` | Relational + PostGIS geospatial database |
| `redis` | `redis:7-alpine` | `6379` | BullMQ queues, session revocation, cache, throttling |
| `api` | `infrastructure/docker/api.Dockerfile` | `4000` | NestJS REST API & Socket.IO server |
| `web` | `infrastructure/docker/web.Dockerfile` | `5173` | React + Vite frontend |
| `nginx` | `nginx:1.27-alpine` | `80` | Reverse proxy unifying `/api`, `/socket.io`, and `/` |
| `backup` | `postgis/postgis:16-3.4-alpine` (`backup` profile) | — | Automated `pg_dump` backup service |

## 2. Environment Setup

1. Copy `.env.example` to `.env` and populate secure random secrets (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `POSTGRES_PASSWORD`).
2. Never commit `.env` files to source control.

## 3. Running with Docker Compose

```bash
# Start PostgreSQL (PostGIS) and Redis
docker compose up -d postgres redis

# Run Prisma migrations and seed initial roles/permissions
pnpm --filter @resqnet/api prisma:migrate:deploy
pnpm --filter @resqnet/api prisma:seed

# Start full stack (Nginx + Web + API + Postgres + Redis)
docker compose up --build
```

## 4. Running Locally Without Containerized Apps

```bash
# 1. Start backing services in Docker
docker compose up -d postgres redis

# 2. Install monorepo dependencies and build shared packages
pnpm install
pnpm build:packages

# 3. Generate Prisma client, apply migrations, and seed RBAC + dev data
pnpm --filter @resqnet/api prisma:generate
pnpm --filter @resqnet/api prisma:migrate:dev
pnpm --filter @resqnet/api prisma:seed

# 4. Run API and Web concurrently
pnpm dev
```

## 5. Automated Backups

```bash
docker compose --profile backup run --rm backup
```
Backups are written as compressed `.sql.gz` dumps into `./backups/` with configurable retention (`BACKUP_RETENTION_DAYS`).
