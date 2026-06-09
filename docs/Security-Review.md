# PWIP — Security Review

---

## Authentication

| Control | Status | Notes |
|---------|:------:|-------|
| Password hashing (bcrypt) | ✓ | bcrypt with default rounds |
| JWT Bearer token auth | ✓ | `passport-jwt`, `ExtractJwt.fromAuthHeaderAsBearerToken()` |
| Token expiry enforced | ✓ | `JWT_EXPIRES_IN=8h`; `ignoreExpiration: false` |
| DB-side user validation on each request | ✓ | `JwtStrategy.validate()` re-resolves from DB — deactivated accounts lose access before token expiry |
| Generic 401 on auth failure | ✓ | Unknown user / wrong password / inactive account are indistinguishable |
| Login audit log | ✓ | `AuditAction('USER_LOGIN')` recorded on success |
| HTTPS in transit | ⚠️ | **Not enforced at app level** — must be provided by a reverse proxy / TLS terminator in production |

---

## Authorization (RBAC)

| Control | Status | Notes |
|---------|:------:|-------|
| Per-route permission enforcement | ✓ | `PermissionsGuard` + `@RequirePermissions()` on every non-public route |
| Both guards required | ✓ | `@UseGuards(JwtAuthGuard, PermissionsGuard)` applied at controller level |
| Permission codes are explicit strings | ✓ | `resource.action` pattern; no implicit wildcard grants |
| Viewer cannot write | ✓ | VIEWER role has read-only permissions across all domains |
| Transfer approve/reject separated from initiate | ✓ | Separate permission codes; only CGM/DIRECTOR can approve/reject |

---

## Input Validation

| Control | Status | Notes |
|---------|:------:|-------|
| Global `ValidationPipe` | ✓ | `whitelist: true` strips unknown fields; `transform: true` coerces types |
| DTO class-validator decorators | ✓ | Used on all write-endpoint bodies (LoginDto, CreateEmployeeDto, etc.) |
| SQL injection prevention | ✓ | All queries go through Prisma's parameterized client; no raw SQL |
| Search term injection | ✓ | `q` param passed to Prisma `contains` — fully parameterized |

---

## CORS

| Control | Status | Notes |
|---------|:------:|-------|
| CORS restricted to known origins | ✓ | Only `localhost:4200`, `127.0.0.1:4200`, `:4173` allowed |
| Credentials flag | ✓ | `credentials: true` with explicit origin (not `*`) |
| Production origins | ⚠️ | **Must add production domain** to the CORS allow-list in `main.ts` before go-live |

---

## Secrets Management

| Control | Status | Notes |
|---------|:------:|-------|
| `.env` git-ignored | ✓ | `.gitignore` includes `.env` |
| `.env.example` provided | ✓ | Template in repo without real values |
| Dev JWT secret is hard-coded fallback | ⚠️ | `secretOrKey: process.env.JWT_SECRET \|\| 'pwip-dev-secret-change-me'` — **must override in production** |
| DB password not in source | ✓ | Only in `.env` / Docker env |

---

## Known Security Gaps & Recommendations

### Critical (must fix before production)

1. **JWT_SECRET must be a strong random string** (≥ 32 chars, high entropy).
   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```

2. **TLS/HTTPS** must be enforced. Terminate TLS at Nginx or a cloud load balancer. Redirect HTTP → HTTPS.

3. **CORS production origins** — add the real production domain to `app.enableCors()` in `main.ts`.

4. **Admin password** — change `admin123` before go-live. No self-service password change exists yet.

### High

5. **Rate limiting** — no rate limiting on `POST /api/auth/login`. Add `@nestjs/throttler` to prevent brute-force attacks.

6. **Refresh tokens** — current JWT lifetime is 8h with no refresh mechanism. Once expired, the user is logged out. Implement refresh token rotation for production UX.

7. **Password policy** — no minimum strength requirement on the current `LoginDto`. Add complexity rules.

8. **Security headers** — add `helmet` (`@nestjs/platform-express` + `helmet`) for `X-Frame-Options`, `Content-Security-Policy`, `X-Content-Type-Options`, `Strict-Transport-Security`.

### Medium

9. **Audit log tampering** — `AuditLog` entries can currently be deleted via Prisma Studio. In production, make audit logs append-only (Postgres row-level policy or a separate audit service).

10. **No account lockout** — repeated failed logins are not tracked or blocked. Add lockout after N failures.

11. **Session invalidation** — there is no token revocation mechanism. A stolen token is valid until expiry. Implement a token blocklist (Redis) for immediate revocation on logout.

12. **Docker image hardening** — API image runs as root. Add `USER node` and `--security-opt no-new-privileges` in the Dockerfile.

### Low / Future

13. **Sensitive data in logs** — ensure passwords, tokens, and PII are never logged (currently no redaction middleware).
14. **Dependency vulnerabilities** — run `pnpm audit` regularly; integrate into CI.
15. **PostgreSQL access** — in production, restrict the `pwip` DB user to the minimum required privileges; do not use a superuser.

---

## Data Privacy

- Passwords are hashed (bcrypt) and never stored in plaintext.
- JWTs contain user ID and username — no sensitive PII in the token payload.
- Employee records contain name, email, phone — ensure these are protected by access controls (they are: `employee.read` required).
- Audit logs may contain partial request context. Review for PII before enabling verbose logging.
