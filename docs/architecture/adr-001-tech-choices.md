# ADR-001: Core Technology & Architecture Decisions

## Status
Accepted (Phase 1)

## Decisions

1. **Modular Monolith with NestJS (`apps/api`)**
   - Chosen over early microservices to keep transactional integrity (e.g., SOS intake + spatial insert + audit log + notification dispatch) atomic while preserving strict module boundaries.

2. **Prisma ORM + Explicit PostGIS SQL Migrations**
   - Prisma ORM provides end-to-end TypeScript safety and schema governance.
   - Explicit SQL migrations enable PostgreSQL `postgis` extension, `geography(Point/Polygon, 4326)` GIST spatial indexes, geography sync triggers, and partial unique indexes (`uidx_assignments_active_volunteer`).

3. **Dual-Token JWT + Rotating Refresh Token Families**
   - Web clients store refresh tokens in `HttpOnly` cookies; mobile clients (`X-Client-Type: mobile`) receive refresh tokens for `SecureStore`.
   - Replay of any revoked refresh token immediately invalidates the entire `family_id` lineage.

4. **Red & White Accessible Emergency Visual Identity**
   - Light surfaces (`#FFFFFF`, `#F7F8FA`) paired with Emergency Red (`#E53935`, `#C62828`) maximize legibility in high-stress outdoor/daylight emergency scenarios.

5. **Decoupled Map Tiles & Routing Providers**
   - Map tiles (`OSM_TILE_URL`) and routing engine (`ROUTING_PROVIDER_URL`) are independently configurable so OpenStreetMap tile servers are never misclassified as production routing APIs.
