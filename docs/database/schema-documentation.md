# ResQNet — Database Schema & Spatial Documentation

## 1. Engine & Extensions

- **PostgreSQL 16** with **PostGIS 3.4** (`CREATE EXTENSION IF NOT EXISTS postgis;`) and **pgcrypto** (`CREATE EXTENSION IF NOT EXISTS pgcrypto;`).
- Managed via **Prisma ORM** (`apps/api/prisma/schema.prisma`) plus explicit SQL migrations (`apps/api/prisma/migrations/`) for PostGIS GIST spatial indexes and concurrency-safe partial unique indexes.

## 2. Core Conventions

- **Primary Keys**: UUID v4 (`@db.Uuid`) on every table.
- **Timestamps**: `created_at` and `updated_at` (`TIMESTAMPTZ`) on all operational tables.
- **Soft Deletion**: `deleted_at TIMESTAMPTZ NULL` on `users`, `citizen_profiles`, `volunteer_profiles`, `incidents`, `disaster_zones`, `resources`, and `resource_inventory`.
- **Spatial Reference System**: WGS 84 (`SRID 4326`) stored in `geography` columns so distance calculations (`ST_Distance`, `ST_DWithin`) compute accurate great-circle meters directly without manual projection math.

## 3. Spatial Indexes (GIST)

- `idx_incident_locations_geom` on `incident_locations(geom)`
- `idx_volunteer_locations_geom` on `volunteer_locations(geom)`
- `idx_volunteer_profiles_base_geom` on `volunteer_profiles(base_geom)`
- `idx_disaster_zones_boundary` on `disaster_zones(boundary)`
- `idx_disaster_zones_center_geom` on `disaster_zones(center_geom)`
- `idx_resource_inventory_geom` on `resource_inventory(geom)`

## 4. Concurrency & Integrity Constraints

- **Idempotent Offline SOS Intake**: `incidents.idempotency_key` carries a `UNIQUE` index so offline draft retries never create duplicate SOS incidents.
- **Single Active Duty Assignment Guard**: Partial unique index `uidx_assignments_active_volunteer` on `assignments(volunteer_profile_id) WHERE status IN ('ACCEPTED', 'EN_ROUTE', 'ON_SCENE')` prevents concurrent conflicting assignments at the database level in addition to `SELECT ... FOR UPDATE` row locking in application transactions.
- **Refresh Token Reuse Detection**: `refresh_tokens(token_hash)` is unique and indexed by `family_id`, allowing instant revocation of an entire token lineage on replay detection.

## 5. Privacy & Data Classification

| Table / Column | Classification | Access Rule |
|---|---|---|
| `volunteer_verifications.document_storage_key` | Strictly Restricted | Coordinators/Admins only via short-lived signed API endpoint; never exposed publicly |
| `incident_locations.geom` (exact) | Operational Restricted | Reporter, assigned volunteer, Coordinators, Administrators; public map uses anonymized/rounded coordinates |
| `volunteer_locations.geom` | Operational Consent-Gated | Recorded only when `volunteer_profiles.location_sharing_consent = true`; visible only to authorized Coordinators/Admins |
| `audit_logs` | Immutable Compliance | Append-only via backend `AuditService`; readable only by Administrators |
