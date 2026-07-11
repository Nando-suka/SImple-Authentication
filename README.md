# SimpleAuth

A complete, production-style authentication system with an **Angular 17** frontend and a **Node.js + Express + TypeScript** backend, backed by **Prisma** (SQLite by default, swappable to PostgreSQL).

It implements the full auth flow: register, login, refresh, logout, and a protected dashboard, with JWT access/refresh tokens, bcrypt password hashing, rate limiting, CORS, input sanitization, route guards, and an HTTP interceptor that attaches the bearer token to every request.

Security features include **email verification** (send-link flow, blocked login until verified), **account lockout** (configurable max attempts + cooldown), **CSRF protection** (timing-safe double-submit cookie pattern), **timing-safe token comparisons**, and **concurrent refresh-token locking**.

---

## Project layout

```
SimpleAuth/
├── backend/                Express + Prisma API
│   ├── prisma/schema.prisma
│   └── src/
│       ├── config/         env + Prisma client
│       ├── controllers/    HTTP handlers
│       ├── middleware/     auth, error, rate limiter, CSRF, request ID
│       ├── routes/         /api/auth/*
│       ├── services/       authService, tokenService, emailService
│       ├── utils/          response, errors, sanitization, logger
│       ├── validators/     zod schemas
│       ├── types/          express augmentation
│       └── server.ts
└── frontend/               Angular 17 (standalone, signals)
    └── src/app/
        ├── core/           models, services, guards, interceptors
        ├── features/       auth (login/register/forgot/verify/unverified) + dashboard
        └── shared/         validators + components
```

---

## Quick start

### 1. Backend

```bash
cd backend
cp .env.example .env                  # then edit JWT secrets!
npm install
npx prisma generate
npx prisma migrate dev --name init    # creates dev.db
npm run dev                           # http://localhost:3000
```

The API will listen on `http://localhost:3000`. A health probe is available at `GET /api/health`.

### 2. Frontend

```bash
cd frontend
npm install
npm start                             # http://localhost:4200
```

The dev server proxies `/api/*` to `http://localhost:3000` (see `frontend/proxy.conf.json`), so the frontend and backend communicate as if they share an origin.

---

## Environment variables (backend)

| Variable                | Default                       | Notes                                            |
|-------------------------|-------------------------------|--------------------------------------------------|
| `PORT`                  | `3000`                        | HTTP port                                        |
| `CORS_ORIGIN`           | `http://localhost:4200`       | Comma-separated allowed origins                  |
| `APP_URL`               | `http://localhost:4200`       | Frontend URL used in verification emails          |
| `DATABASE_URL`          | `file:./dev.db`               | Swap to `postgresql://...` for Postgres          |
| `JWT_ACCESS_SECRET`     | (required, 32+ chars)         | Use a long random string in production           |
| `JWT_REFRESH_SECRET`    | (required, 32+ chars, distinct) | Different from access secret                   |
| `JWT_ACCESS_EXPIRES_IN` | `15m`                         | Access token TTL                                 |
| `JWT_REFRESH_EXPIRES_IN`| `7d`                          | Refresh token TTL                                |
| `BCRYPT_ROUNDS`         | `12`                          | Cost factor for bcrypt                           |
| `RATE_LIMIT_MAX`        | `100`                         | General API rate limit per window                |
| `AUTH_RATE_LIMIT_MAX`   | `10`                          | Auth-endpoint rate limit per window              |
| `RATE_LIMIT_WINDOW_MS`  | `900000` (15 min)             | Rate-limit window                                |
| `LOCKOUT_MAX_ATTEMPTS`  | `5`                           | Failed logins before account lock                |
| `LOCKOUT_DURATION_MS`   | `900000` (15 min)             | Account lock duration                            |
| `SMTP_HOST`             | `smtp.ethereal.email`         | SMTP server for verification emails              |
| `SMTP_PORT`             | `587`                         | SMTP port                                        |
| `SMTP_SECURE`           | `false`                       | Use TLS for SMTP                                 |
| `SMTP_USER`             | (empty = console log)         | SMTP username; if empty, emails are logged       |
| `SMTP_PASS`             | (empty)                       | SMTP password                                    |
| `SMTP_FROM`             | `"SimpleAuth <noreply@...>"`  | Sender address                                   |
| `VERIFICATION_EXPIRES_IN`| `86400000` (24h)              | Email verification link TTL                      |
| `RESET_EXPIRES_IN`      | `3600000` (1h)                | Password reset link TTL                          |
| `CSRF_SECRET`           | (required, 32+ chars)         | Secret for signing CSRF tokens                   |
| `CSRF_COOKIE_MAX_AGE`   | `3600000` (1h)                | XSRF-TOKEN cookie lifetime                       |

---

## API contract

All responses use the envelope `{ status, message, data }`. `status` is `"success"` or `"error"`.

| Method | Path                       | Auth     | Description                                          |
|--------|----------------------------|----------|------------------------------------------------------|
| GET    | `/api/auth/csrf-token`     | public   | Sets XSRF-TOKEN cookie, returns token value          |
| POST   | `/api/auth/register`       | public   | Create account (unverified), returns user + tokens   |
| POST   | `/api/auth/login`          | public   | Returns user + tokens (blocked if email not verified)|
| POST   | `/api/auth/refresh`        | public*  | Exchanges a refresh token for a new pair             |
| POST   | `/api/auth/forgot-password`| public   | Always returns 200; never reveals account existence  |
| POST   | `/api/auth/reset-password`| public   | Resets password with token from email link        |
| POST   | `/api/auth/verify-email`   | public   | Verifies email with token from verification link     |
| POST   | `/api/auth/resend-verification` | public | Resends verification email (silent if not registered)|
| POST   | `/api/auth/logout`         | bearer+CSRF | Revokes the user's current refresh token          |
| GET    | `/api/auth/me`             | bearer   | Returns the current user                             |
| GET    | `/api/health`              | public   | Liveness probe (DB ping + memory stats)              |

*\* Refresh requires the refresh token to match the one stored on the user record and to not be expired. Refresh tokens are rotated on every successful refresh.*

### Example: register

```http
POST /api/auth/register
Content-Type: application/json

{
  "name": "Jane Doe",
  "email": "jane@example.com",
  "password": "Secret123",
  "confirmPassword": "Secret123"
}
```

```json
{
  "status": "success",
  "message": "Registration successful",
  "data": {
    "user": {
      "id": "uuid",
      "name": "Jane Doe",
      "email": "jane@example.com",
      "createdAt": "2026-06-05T10:00:00.000Z"
    },
    "tokens": {
      "accessToken": "eyJ...",
      "refreshToken": "eyJ...",
      "expiresIn": 900
    }
  }
}
```

---

## Security

- **Email verification**: new accounts are created with `emailVerified = false`. A verification link (24-hour expiry) is emailed. Login is blocked until the user clicks the link. `POST /api/auth/verify-email` validates the token; `POST /api/auth/resend-verification` issues a fresh token.
- **Password reset**: `POST /api/auth/forgot-password` generates a time-limited reset token (1-hour expiry), stores it on the user, and emails a link. `POST /api/auth/reset-password` validates the token, hashes the new password, and **invalidates all existing refresh tokens** to force re-authentication on all devices.
- **Account lockout**: after N failed login attempts (`LOCKOUT_MAX_ATTEMPTS`, default 5), the account is locked for `LOCKOUT_DURATION_MS` (default 15 min). The login endpoint returns `429` with a remaining-time message. Successful login resets the counter. Lockout check is performed **before** bcrypt comparison to prevent timing-based account enumeration.
- **CSRF protection**: double-submit cookie pattern with **timing-safe comparison**. `GET /api/auth/csrf-token` sets a HMAC-signed `XSRF-TOKEN` cookie (httpOnly=false, SameSite=Strict). The Angular interceptor reads this cookie and sends its value as the `x-csrf-token` header on POST/PUT/PATCH/DELETE. The server verifies the cookie signature with `crypto.timingSafeEqual` and compares the raw token with `crypto.timingSafeEqual`. An **Origin/Referer header check** provides defence-in-depth against CSRF. Applied to the `/logout` endpoint.
- **Password hashing**: bcrypt with cost factor 12 (`BCRYPT_ROUNDS`). Plaintext passwords are never stored or logged.
- **Password strength**: minimum 8 characters, must include uppercase, lowercase, and a number (enforced on both frontend and backend).
- **JWT**: HS256, access token 15 min, refresh token 7 days, distinct secrets, `jti` for traceability.
- **Refresh-token rotation**: every successful `/refresh` issues a new refresh token and replaces the one stored on the user; the old one is invalidated. Uses a **DB-level atomic compare-and-swap** (`UPDATE ... WHERE refreshToken = <old>`) — no in-memory locks, works across multiple server instances. Token comparison uses **`crypto.timingSafeEqual`** with fixed-length padding to prevent timing attacks and length-leakage side channels.
- **Token storage**:
  - "Remember me" → `localStorage` (survives browser restart).
  - Default → `sessionStorage` (cleared when the tab closes).
- **Route guards**:
  - `authGuard` — blocks `/dashboard` and any future protected route for unauthenticated users; redirects to `/login?returnUrl=...`.
  - `guestGuard` — redirects authenticated users away from `/login`, `/register`, `/forgot-password`.
- **HTTP interceptors**:
  - `authInterceptor` — attaches `Authorization: Bearer <accessToken>` to every `/api/*` request when a token is available, plus `x-csrf-token` header on POST/PUT/PATCH/DELETE.
  - `errorInterceptor` — on a 401 with an invalid access token, deduplicates concurrent refresh attempts, attempts a single refresh, retries the original request, and forces logout if the refresh fails. On 403, redirects to the unverified-email page if the message indicates email verification is needed. On 429, shows a lockout toast. Returns typed `ApiError` objects.
- **Proactive token refresh**: the `AuthService` schedules a token refresh at 80% of the access token's lifetime (but no later than 60 s before expiry), preventing the user from hitting a 401 mid-session.
- **Rate limiting**: `express-rate-limit` on `/api/*` (100 req / 15 min) and on auth endpoints (10 / 15 min) with successful requests excluded from the auth counter.
- **CORS**: configurable allow-list, credentials enabled, only the documented HTTP methods allowed. In production, requests without a valid Origin or Referer are rejected.
- **Helmet**: standard security headers (CSP disabled in dev for an easier DX).
- **HPP**: HTTP parameter pollution protection.
- **Input sanitization**: `xss` library trims and sanitises all string body fields; `validator.ts` (zod) enforces types, lengths, regex, and structural rules. Prisma parameterises all queries — SQL injection is not possible.
- **Body size limit**: 10 KB per request to mitigate DoS via large payloads.
- **Request ID**: every request receives a UUID (`X-Request-Id` header) for distributed tracing. Logged in structured output and included in all error responses.
- **Structured logging**: all log output uses a structured format (`[LEVEL] [component] message {context}`). Console output in development; ready for JSON transport in production. Database queries are logged at debug level with duration.
- **Production secret enforcement**: `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `CSRF_SECRET` have dev-mode fallbacks for convenience, but the app **refuses to start in production** if any of them still use the default values.
- **Atomic registration**: user creation and token issuance happen inside a Prisma `$transaction`, ensuring no partial state on failure.
- **Graceful shutdown**: `SIGTERM`/`SIGINT` handlers drain the HTTP server and disconnect Prisma cleanly before exiting. Unhandled rejections and uncaught exceptions are caught and logged.
- **Health check**: `GET /api/health` pings the database (`SELECT 1`) and returns uptime, memory usage (RSS + heap), and DB connection status.
- **HTTPS**: terminate TLS at your reverse proxy (Nginx, Caddy, Cloudflare, etc.). In production, run the API behind a proxy that forces HTTPS and sets `Strict-Transport-Security` (helmet does this once HTTPS is detected via `trust proxy`).

---

## Database

Prisma schema (`backend/prisma/schema.prisma`):

```prisma
model User {
  id                   String    @id @default(uuid())
  name                 String
  email                String    @unique
  passwordHash         String    @map("password_hash")
  refreshToken         String?   @map("refresh_token")
  refreshTokenExp      DateTime? @map("refresh_token_exp")
  emailVerified        Boolean   @default(false) @map("email_verified")
  verificationToken    String?   @unique @map("verification_token")
  verificationExp      DateTime? @map("verification_exp")
  resetToken           String?   @unique @map("reset_token")
  resetTokenExp        DateTime? @map("reset_token_exp")
  failedLoginAttempts  Int       @default(0) @map("failed_login_attempts")
  lockedUntil          DateTime? @map("locked_until")
  createdAt            DateTime  @default(now()) @map("created_at")
  updatedAt            DateTime  @updatedAt @map("updated_at")

  @@index([email])
  @@map("users")
}
```

- `email` is **unique** and **indexed** for fast lookup.
- `verificationToken` is **unique** for `findUnique` lookups during email verification.
- `refreshToken` is stored on the user record for revocation; replaced on each refresh.
- `emailVerified` defaults to `false`; set to `true` via the verification link.
- `failedLoginAttempts` and `lockedUntil` implement the account lockout policy.

### Switch to PostgreSQL

1. Edit `prisma/schema.prisma`:

   ```prisma
   datasource db {
     provider = "postgresql"
     url      = env("DATABASE_URL")
   }
   ```

2. Set `DATABASE_URL=postgresql://user:pass@host:5432/db` in `.env`.
3. Re-run `npx prisma migrate dev --name init`.

---

## Frontend architecture

- **Angular 17**, standalone components, signals, new control-flow syntax (`@if`/`@for`).
- **Routing**: lazy-loaded feature components in `app.routes.ts`. Guards are wired per route. Pages: `/verify-email` (landing page for verification link), `/unverified-email` (shown when login is blocked pending email verification), and `/reset-password` (set new password from email link).
- **State**:
  - `AuthService` holds a `signal<User | null>` for the current user.
  - `StorageService` is the only abstraction over `localStorage` / `sessionStorage`.
  - `ToastService` exposes a `signal<Toast[]>` consumed by `<app-toast-container>`.
- **Forms**: reactive forms with cross-field validators (e.g. `confirmPassword` matches `password`).
- **Real-time validation**: the register form evaluates password rules on every keystroke and renders a strength meter.
- **Loading states**: each async form has a `loading` signal; the submit button swaps to a spinner.
- **Toast notifications**: success/error feedback for every auth action.
- **Proactive token refresh**: `AuthService` schedules a timer to refresh the access token before it expires, avoiding 401 errors mid-session. The timer is reset on every login, refresh, and cleared on logout.
- **Deduplication of refresh requests**: concurrent 401 errors share a single refresh call via `refreshInFlight`, preventing refresh-token race conditions.
- **Typed errors**: `ApiError { status, message }` is returned from the error interceptor instead of untyped objects.

### Frontend scripts

| Command            | What it does                                  |
|--------------------|-----------------------------------------------|
| `npm start`        | Dev server on `http://localhost:4200`         |
| `npm run build`    | Production build into `dist/simpleauth`       |
| `npm run watch`    | Dev build in watch mode                       |

---

## End-to-end test with curl

```bash
# 1. Register
curl -s -X POST http://localhost:3000/api/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"name":"Jane Doe","email":"jane@example.com","password":"Secret123","confirmPassword":"Secret123"}'

# 2. Check server log for the verification link (or use the token from the DB)
# The link looks like: http://localhost:4200/verify-email?token=<uuid>

# 3. Verify email
curl -s -X POST http://localhost:3000/api/auth/verify-email \
  -H 'Content-Type: application/json' \
  -d '{"token":"paste-token-from-email-or-db"}'

# 4. Login (now works after verification)
curl -s -X POST http://localhost:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"identifier":"jane@example.com","password":"Secret123"}'

# 5. Use the access token
TOKEN="paste-access-token-here"
curl -s http://localhost:3000/api/auth/me -H "Authorization: Bearer $TOKEN"

# 6. Get CSRF token (sets XSRF-TOKEN cookie)
curl -s http://localhost:3000/api/auth/csrf-token -c cookies.txt

# 7. Logout (requires both Bearer token and CSRF token)
CSRF=$(cat cookies.txt | grep XSRF | awk '{print $NF}')
curl -s -X POST http://localhost:3000/api/auth/logout \
  -H "Authorization: Bearer $TOKEN" \
  -H "x-csrf-token: $CSRF" \
  -b cookies.txt

# 8. Health check (returns DB status + memory usage)
curl -s http://localhost:3000/api/health

# 9. Forgot password (sends reset email)
curl -s -X POST http://localhost:3000/api/auth/forgot-password \
  -H 'Content-Type: application/json' \
  -d '{"email":"jane@example.com"}'

# 10. Reset password (use token from email)
curl -s -X POST http://localhost:3000/api/auth/reset-password \
  -H 'Content-Type: application/json' \
  -d '{"token":"paste-token-from-email","newPassword":"NewSecret123","confirmPassword":"NewSecret123"}'

# 11. Resend verification email
curl -s -X POST http://localhost:3000/api/auth/resend-verification \
  -H 'Content-Type: application/json' \
  -d '{"email":"jane@example.com"}'
```

---

## License

MIT
