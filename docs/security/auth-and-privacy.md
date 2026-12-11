# ResQNet — Security, Authentication & Privacy Architecture

## 1. Authentication Flow

1. **Password Hashing**: Argon2id (`argon2`) with memory-hard parameters; plaintext passwords are never logged or persisted.
2. **Access Token (JWT)**:
   - Short-lived (`15m` default via `JWT_ACCESS_EXPIRES_IN`).
   - Payload claims: `sub` (user UUID), `email`, `roles` (`RoleCode[]`), `permissions` (`string[]`), `jti`.
3. **Refresh Token Rotation**:
   - Cryptographically random opaque token (`48` bytes hex) hashed via SHA-256 before persistence in `refresh_tokens`.
   - Linked via `family_id` to detect replay attacks: if a revoked token is presented, the entire token family is revoked immediately and logged to `audit_logs` (`auth.refresh_token_reuse_detected`).
   - **Web Clients**: Stored in `HttpOnly`, `SameSite=Lax`, `Secure` (in production) cookie scoped to `/api/v1/auth`.
   - **Mobile Clients**: Clients identifying with `X-Client-Type: mobile` receive `refreshToken` in the JSON body for storage in Expo `SecureStore`.

## 2. Backend RBAC Matrix

Backend routes enforce `JwtAuthGuard` globally (explicit `@Public()` opt-out), plus `RolesGuard` (`@Roles(...)`) and `PermissionsGuard` (`@RequirePermissions(...)`).

| Capability | CITIZEN | VOLUNTEER | COORDINATOR | ADMINISTRATOR |
|---|---|---|---|---|
| Submit / Cancel Own SOS | Yes | Yes | Yes | Yes |
| View Public Sanitized Map | Yes | Yes | Yes | Yes |
| Manage Volunteer Skills & Duty | No | Yes | No | Yes |
| View Nearby Incident Requirements | No | Verified Only | Yes | Yes |
| Verify / Escalate / Assign Incidents | No | No | Yes | Yes |
| View Exact Citizen & Volunteer Locations | Own Only | Assigned Only | Yes | Yes |
| Manage Resources & Zones | No | No | Yes | Yes |
| Verify Volunteer Credentials | No | No | Yes | Yes |
| Manage Roles, Config & Audit Logs | No | No | No | Yes |

## 3. OWASP & Hardening Controls

- **Helmet** security headers (`X-Content-Type-Options`, `X-Frame-Options`, HSTS in production).
- **Rate Limiting** (`@nestjs/throttler`) backed by Redis on auth and SOS intake endpoints.
- **Strict Validation** via Zod schemas shared between client and server (`@resqnet/validation`).
- **CORS** allowlist configured via `CORS_ORIGINS` environment variable with `credentials: true`.
- **Audit Logging**: Authentication anomalies, role modifications, volunteer verification updates, priority overrides, and state transitions are written to `audit_logs`.
