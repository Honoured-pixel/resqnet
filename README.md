# ResQNet — Community Emergency Response Platform

ResQNet connects disaster-affected citizens with verified local volunteers and emergency coordinators during floods, earthquakes, cyclones, heatwaves, landslides, fires, and medical emergencies.

> **Important Disclaimer**: ResQNet supplements official emergency services and never guarantees rescue or replaces government emergency response systems (e.g., 112 / 911).

## Repository Layout

- `apps/api`: NestJS REST API, Socket.IO real-time gateway, Prisma ORM (PostgreSQL + PostGIS), BullMQ workers
- `apps/web`: React + TypeScript + Vite + Tailwind CSS Red-and-White emergency web client
- `apps/mobile`: Reserved for Phase 6 React Native + Expo mobile app
- `packages/shared-types`: Shared enums, API contracts, Socket.IO event payloads
- `packages/validation`: Shared Zod validation schemas
- `packages/ui`: Shared Red & White emergency design tokens and helpers
- `packages/config`: Shared TypeScript, ESLint, and Tailwind preset configs
- `infrastructure/`: Dockerfiles, PostGIS init SQL, Nginx reverse proxy, backup scripts, monitoring
- `docs/`: System architecture, ER diagram, schema docs, API specification, security & deployment guides

## Quick Start (Phase 1)

```bash
cp .env.example .env
docker compose up -d postgres redis
pnpm install
pnpm build:packages
pnpm --filter @resqnet/api prisma:generate
pnpm --filter @resqnet/api prisma:migrate:dev
pnpm --filter @resqnet/api prisma:seed
pnpm dev
```

See [docs/deployment/docker-and-local-dev.md](docs/deployment/docker-and-local-dev.md) for full details.
