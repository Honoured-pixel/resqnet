# ResQNet — API Specification (`/api/v1`)

Swagger / OpenAPI interactive documentation is served at `/api/docs` when `SWAGGER_ENABLED=true`.

## 1. Response Envelopes

### Success Envelope
```json
{
  "success": true,
  "data": {},
  "meta": {
    "requestId": "req_01J..."
  },
  "timestamp": "2026-12-11T16:00:00.000Z"
}
```

### Error Envelope
```json
{
  "success": false,
  "error": {
    "code": "AUTH_INVALID_CREDENTIALS",
    "message": "Invalid email or password",
    "details": [],
    "requestId": "req_01J...",
    "timestamp": "2026-12-11T16:00:00.000Z"
  }
}
```

## 2. Phase 1 Endpoints (Implemented)

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/health` | Public | API liveness & metadata |
| `GET` | `/api/v1/health/ready` | Public | PostgreSQL, PostGIS & Redis readiness check |
| `POST` | `/api/v1/auth/register` | Public | Register a citizen or volunteer user account |
| `POST` | `/api/v1/auth/login` | Public | Issue access token + rotating refresh token |
| `POST` | `/api/v1/auth/refresh` | Cookie / Body | Rotate refresh token & issue new access token |
| `POST` | `/api/v1/auth/logout` | Cookie / JWT | Revoke current refresh token family |
| `POST` | `/api/v1/auth/logout-all` | JWT | Revoke all refresh token sessions for user |
| `GET` | `/api/v1/auth/me` | JWT | Current authenticated user, roles, permissions, profile summary |
| `GET` | `/api/v1/users/profile` | JWT | Get authenticated user & citizen/volunteer profile |
| `PATCH` | `/api/v1/users/profile` | JWT | Update personal info & citizen emergency contact |
| `GET` | `/api/v1/admin/users` | Admin | Paginated user directory with roles |
| `PATCH` | `/api/v1/admin/users/:id/roles` | Admin | Assign/revoke roles with audit trail |
| `GET` | `/api/v1/admin/audit-logs` | Admin | Query audit log trail |
| `GET` | `/api/v1/notifications` | JWT | List user's in-app notifications |
| `PATCH` | `/api/v1/notifications/:id/read` | JWT | Mark notification as read |

## 3. Planned Endpoints (Phases 2–5)

- **Phase 2 (`IncidentsModule`)**: `POST /api/v1/incidents`, `GET /api/v1/incidents/my`, `GET /api/v1/incidents/:id`, `PATCH /api/v1/incidents/:id`, `POST /api/v1/incidents/:id/cancel`
- **Phase 3 (`GeospatialModule`)**: `GET /api/v1/map/incidents`, `GET /api/v1/map/heatmap`, `GET /api/v1/map/zones`
- **Phase 4 (`VolunteersModule`, `MatchingModule`)**: `POST /api/v1/volunteers/onboarding`, `PATCH /api/v1/volunteers/availability`, `POST /api/v1/volunteers/location`, `GET /api/v1/incidents/:id/matches`, `POST /api/v1/assignments`, `PATCH /api/v1/assignments/:id/respond`
- **Phase 5 (`ResourcesModule`, `AnalyticsModule`)**: `GET/POST/PATCH /api/v1/resources`, `GET /api/v1/analytics/overview`, `POST /api/v1/incidents/:id/verify`, `PATCH /api/v1/incidents/:id/priority`
