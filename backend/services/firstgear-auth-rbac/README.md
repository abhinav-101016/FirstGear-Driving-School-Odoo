# FirstGear Driving School — Auth & RBAC Service + API Gateway

Production-hardened **Module 1 (Auth & RBAC)** and **API Gateway RBAC Guards** for the FirstGear Driving School Management System, matching the 7-module, schema-isolated, event-driven architecture.

## Folder Structure

```text
├── migrations/
│   └── 001_auth_rbac.sql          # Schema-isolated PostgreSQL migration (auth.*)
├── src/
│   ├── config.js                  # Env-driven config with strict JWT secret validation
│   ├── app.js                     # Composes gateway, event bus, and all 7 modules
│   ├── server.js                  # HTTP entrypoint
│   ├── scripts/
│   │   └── seed.js                # Seeds initial ADMIN, FIELD_STAFF, OFFICE_STAFF
│   ├── utils/
│   │   └── errors.js              # Typed HTTP error hierarchy
│   ├── events/
│   │   └── eventBus.js            # Async retry + DLQ event bus & Redis/BullMQ adapter
│   ├── gateway/
│   │   ├── permissions.js         # Default-deny RBAC permission matrix (7 roles)
│   │   ├── rateLimiter.js         # Sliding-window rate limiter
│   │   ├── middleware.js          # JWT auth, password/profile gates, RBAC, IDOR & CHILD billing block
│   │   └── router.js              # Path-normalized Express-style router + safe error handler
│   └── modules/
│       ├── auth/                  # users, refresh_tokens, parent_child_links, reset tokens, idempotency
│       ├── onboarding/            # Evaluations (emits INSTRUCTOR_PASSED), profile completion, docs
│       ├── scheduling/            # Schedules, extra lessons, cancel, breakdown + assignment hook
│       ├── billing/               # /payments/* & /billing/* (hard-blocked for CHILD)
│       ├── fleet-rto/             # Vehicles, breakdowns, RTO, progress logs, mock tests
│       ├── audit/                 # Read-only event consumer (ADMIN-only, strips secrets)
│       └── notifications/         # Async worker queue for credentials & alerts
└── tests/
    ├── helpers.js
    ├── auth_flows.test.js         # Login, refresh rotation/reuse, lockout, reset, Flow B, Flow C
    ├── rbac_matrix.test.js        # Exhaustive 7-role RBAC matrix, IDOR, CHILD billing block
    └── security_and_resilience.test.js  # Forged JWTs, headers, rate limit, DLQ isolation, Pg adapter
```

## Quick Start

Zero external runtime dependencies required (Node.js 20+).

```bash
npm test      # Runs all 19 test suites covering Auth, RBAC, IDOR, Flow B/C, and resilience
npm run seed  # Bootstraps ADMIN, FIELD_STAFF, and OFFICE_STAFF
npm start     # Starts the HTTP gateway on PORT (default 3000)
```

## Key Security & RBAC Guarantees

- **Strict HS256 JWT** (`{ userId, role, linkedLearnerId?, linkedLearnerIds?, mustChangePassword, profileComplete, tokenVersion }`): rejects `alg: none`, wrong issuer/audience, tampered payloads, expired tokens, deactivated users, and revoked `tokenVersion`s immediately.
- **Rotating Refresh Tokens + Reuse Detection**: opaque CSPRNG tokens stored as SHA-256 hashes; replaying a revoked token revokes the entire token family and bumps `tokenVersion`.
- **scrypt Password Hashing + Brute-Force Lockout**: salted scrypt verified with `crypto.timingSafeEqual`, dummy-hash timing equalization, automatic temporary lockout (`423 Locked`), and anti-enumeration on login & forgot-password.
- **Default-Deny RBAC + Object-Level IDOR Protection**:
  - `ADMIN`: full access.
  - `FIELD_STAFF`: instructor evaluation routes only.
  - `OFFICE_STAFF`: learner/parent enrollment, documents, offline payments, RTO tracking, linking.
  - `INSTRUCTOR`: own schedule, assigned learners, progress logs, breakdown reports, own payouts (gated by `mustChangePassword` and `profileComplete`).
  - `PARENT`: payment routes & read-only schedule/progress/mock tests for linked child only.
  - `CHILD`: strictly read-only schedule/progress/mock tests; **hard `403 Forbidden`** on all `/payments/*`, `/billing/*`, `/api/v1/payments/*`, `/api/v1/billing/*` (including traversal/case/double-slash bypass attempts).
  - `SELF`: own schedule, extra lessons, mock tests, progress, and own payments.
- **Mass-Assignment Prevention**: public signup always forces `SELF` (or `PARENT` + `CHILD` atomically inside a transaction).
- **Schema Isolation & Failure Resilience**: Onboarding calls `authService.markProfileComplete(userId)` and emits `INSTRUCTOR_PASSED` (handled idempotently via `processed_events`). Audit and Notification failures retry and dead-letter without blocking Auth.

## PostgreSQL & Redis Integration

- Run [`migrations/001_auth_rbac.sql`](migrations/001_auth_rbac.sql) against PostgreSQL 14+ to create the schema-isolated `auth.*` tables.
- Pass `new PgAuthRepository(pgPool)` into `createApp({ repository })` and `RedisEventBusAdapter` into `createApp({ eventBus })`.
