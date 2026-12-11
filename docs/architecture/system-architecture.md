# ResQNet — System Architecture

## 1. Overview

**ResQNet** is an enterprise-grade community emergency response and disaster coordination platform built to connect disaster-affected citizens with verified local volunteers and emergency coordinators during floods, earthquakes, cyclones, heatwaves, landslides, fires, medical emergencies, and other community crises.

> **Important Safety Disclaimer**: ResQNet supplements official emergency services. It must never claim to guarantee rescue or replace government emergency response systems (such as 112, 911, or national disaster response authorities). All priority calculations use deterministic, auditable rule sets overseen by human coordinators; AI never makes autonomous life-critical decisions.

## 2. Architectural Principles

1. **Modular Monolith Backend (`apps/api`)**: Built on NestJS with clear bounded contexts (`auth`, `users`, `rbac`, `audit`, `health`, `realtime`, `notifications`, and domain boundaries for `incidents`, `volunteers`, `matching`, `resources`, `analytics`). Controllers stay thin; business logic lives in testable services.
2. **Database-First Integrity & Spatial Intelligence**: PostgreSQL 16 with PostGIS 3.4 manages all relational and geospatial records (`geography(Point/Polygon, 4326)`), backed by Prisma ORM and explicit SQL spatial migrations with GIST indexes.
3. **Zero-Trust Backend Authorization**: Every protected endpoint enforces JWT authentication (`JwtAuthGuard`), role enforcement (`RolesGuard`), fine-grained permissions (`PermissionsGuard`), and record-level ownership checks.
4. **Real-Time Persistence Guarantee**: Database transactions always commit before Socket.IO events are emitted. Clients recover missed state via TanStack Query refetching on reconnect.
5. **Cross-Platform Shared Contracts**: `packages/shared-types`, `packages/validation`, `packages/ui`, and `packages/config` enforce identical types, Zod schemas, and Red & White design tokens across Web (`apps/web`) and Mobile (`apps/mobile`, Phase 6).
6. **Privacy by Design**: Public map views and unauthenticated channels never expose exact citizen coordinates, personal phone numbers, or volunteer identity verification documents.

## 3. Architecture Diagram

```mermaid
flowchart TB
    subgraph Clients["Client Applications"]
        Web["Web App (apps/web)\nReact 19 + TypeScript + Vite + Tailwind\nCitizen / Volunteer / Coordinator / Admin"]
        Mobile["Mobile App (apps/mobile - Phase 6)\nReact Native + Expo Router + NativeWind\nOffline SOS Draft Queue + SecureStore"]
    end

    subgraph Edge["Edge Layer"]
        Nginx["Nginx Reverse Proxy\nSecurity Headers / Rate Burst / Static SPA"]
    end

    subgraph API["NestJS Backend (apps/api)"]
        Security["Security Middleware & Guards\nHelmet, CORS, Throttler, JwtAuthGuard,\nRolesGuard, PermissionsGuard, ZodValidationPipe"]
        Controllers["Thin REST Controllers (/api/v1)\nAuth, Users, Health, Notifications, Audit"]
        Services["Modular Domain Services\nAuthService, RbacService, AuditService,\nPriorityEngine, MatchingEngine, SpatialService"]
        WS["Socket.IO Gateway (/realtime)\nJWT Handshake Auth + Role/Incident Rooms"]
        Workers["BullMQ Queue Workers\nNotification Fan-Out, Escalation, Audit"]
    end

    subgraph Infra["Data & Infrastructure"]
        PG[("PostgreSQL 16 + PostGIS 3.4\nPrisma ORM + Spatial SQL + GIST Indexes")]
        Redis[("Redis 7\nBullMQ Queues, Session Revocation,\nRate Limit Store, Geo Cache")]
        Storage["Private Object Storage\nVerification Docs & SOS Attachments"]
        Push["External Delivery (Phase 5/6)\nFCM, Expo Push, SMTP Email, Sentry"]
    end

    Web -->|HTTPS + WSS| Nginx
    Mobile -->|HTTPS + WSS| Nginx
    Nginx -->|/api/* & /socket.io/*| Security
    Security --> Controllers
    Security --> WS
    Controllers --> Services
    WS --> Services
    Services --> PG
    Services --> Redis
    Services --> Workers
    Services --> Storage
    Workers --> Redis
    Workers --> WS
    Workers --> Push
```

## 4. Repository Structure

```text
resqnet/
├── apps/
│   ├── api/                        # NestJS backend + Prisma + PostGIS + Socket.IO + BullMQ
│   ├── web/                        # React + Vite + Tailwind + shadcn/ui web frontend
│   └── mobile/                     # Reserved for Phase 6 (Expo + React Native)
├── packages/
│   ├── shared-types/               # Domain enums, DTOs, Socket.IO contracts, API envelopes
│   ├── validation/                 # Shared Zod validation schemas
│   ├── ui/                         # Red & White emergency design tokens & Tailwind preset
│   └── config/                     # Shared TSConfig & ESLint base configurations
├── infrastructure/
│   ├── docker/                     # Dockerfiles, Postgres init SQL, automated backup script
│   ├── nginx/                      # Nginx reverse proxy configuration
│   └── monitoring/                 # Prometheus / observability configuration
├── docs/                           # Architecture, API, Database, Security, Deployment docs
├── scripts/                        # Developer bootstrap and DB migration helper scripts
├── .github/workflows/ci.yml        # CI pipeline (lint, typecheck, test, build)
├── docker-compose.yml              # Multi-container local & staging stack
├── pnpm-workspace.yaml
├── package.json
├── tsconfig.base.json
├── .env.example
└── README.md
```

## 5. Backend Module Breakdown

| Module | Responsibility | Phase |
|---|---|---|
| `ConfigModule` | Zod-validated environment config & typed getters | Phase 1 |
| `DatabaseModule` | Global `PrismaService` + parameterized PostGIS SQL helpers | Phase 1 |
| `RedisModule` | `ioredis` client, health ping, token/session revocation helpers | Phase 1 |
| `HealthModule` | `/health` liveness and `/health/ready` DB + PostGIS + Redis checks | Phase 1 |
| `AuditModule` | Immutable `audit_logs` writer & Admin query service | Phase 1 |
| `RbacModule` | Role/Permission guards, decorators, policy evaluation | Phase 1 |
| `AuthModule` | Register, login, Argon2id hashing, JWT access + rotating refresh tokens | Phase 1 |
| `UsersModule` | User profile management, Citizen profile, Admin user/role management | Phase 1 |
| `RealtimeModule` | Authenticated Socket.IO `/realtime` gateway & room authorization | Phase 1 |
| `NotificationsModule` | In-app notifications & BullMQ async queue foundation | Phase 1 (expanded Phase 5) |
| `IncidentsModule` | SOS intake, idempotency, deterministic priority engine, state machine | Phase 2 |
| `GeospatialModule` | PostGIS radius queries, clustering, density heatmap, disaster zones | Phase 3 |
| `VolunteersModule` | Onboarding, private ID docs, skills, availability, duty GPS updates | Phase 4 |
| `MatchingModule` | Weighted volunteer ranking & concurrency-safe DB assignments | Phase 4 |
| `ResourcesModule` | Relief supply inventory & spatial supply matching | Phase 5 |
| `AnalyticsModule` | Real DB operational metrics & audit-ready reporting | Phase 5 |

## 6. Real-Time Event Architecture (Socket.IO)

- **Namespace**: `/realtime`
- **Authentication**: Socket handshake extracts JWT from `socket.handshake.auth.token` or `Authorization: Bearer ...` header. Invalid or expired tokens are rejected before connection completes.
- **Room Topology**:
  - `user:<userId>` — Personal notifications and assignment updates
  - `role:COORDINATOR` / `role:ADMINISTRATOR` — Live operations stream (verified & unverified incidents, volunteer telemetry)
  - `role:VOLUNTEER` — Sanitized nearby incident alerts (exact citizen PII omitted until assigned/accepted)
  - `incident:<incidentId>` — Joined only after server verifies user is reporter, assigned volunteer, or Coordinator/Admin
  - `zone:<zoneId>` — Disaster zone broadcast room for authorized responders
- **Event Contracts** (defined in `@resqnet/shared-types`):
  - `incident.created`, `incident.updated`, `incident.priority_changed`, `incident.verified`, `incident.assigned`, `incident.resolved`
  - `assignment.accepted`, `assignment.declined`, `assignment.en_route`
  - `volunteer.location_updated`
  - `notification.created`

## 7. Red & White Emergency Visual Identity

All surfaces share the exact design system defined in `@resqnet/ui`:
- Primary Emergency Red: `#E53935` | Dark Hover/Active Red: `#C62828` | Soft Red Surface: `#FFF1F0`
- Primary Background: `#FFFFFF` | Secondary Background: `#F7F8FA`
- Primary Text: `#202124` | Secondary Text: `#667085`
- Priority & Semantic Palette: Critical `#DC2626`, High `#EA580C`, Warning/Medium `#EAB308`, Low `#2563EB`, Resolved/Success `#16A34A`, Unverified `#64748B`.
