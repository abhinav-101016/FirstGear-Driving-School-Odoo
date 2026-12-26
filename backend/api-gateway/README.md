# FirstGear — Unified API Gateway (`backend/api-gateway`)

Zero-dependency **Node.js API Gateway** (default port `8080`) connecting all **7 FirstGear Driving School microservices** with centralized JWT verification, edge RBAC guards, rate limiting, CORS, request correlation (`X-Request-Id`), aggregated health checks, and graceful degradation (`503` if one upstream goes down).

## Route Map

| Gateway Prefix | Upstream Microservice | Default Port | Edge Guard |
| --- | --- | --- | --- |
| `/api/v1/auth/*` | `firstgear-auth-rbac` | `3000` | Public / downstream auth |
| `/api/field/*`, `/api/instructors/*`, `/api/leads/*`, `/api/enrollments/*`, `/api/documents/*`, `/api/learners/*` | `onboarding` | `3002` | JWT required |
| `/api/scheduling/*` | `scheduling` | `4003` | JWT required (`/health`, `/meta`, `/dev/token` public) |
| `/api/v1/billing/*`, `/api/v1/payments/*`, `/api/billing/*`, `/api/payments/*`, `/billing/*`, `/payments/*`, `/api/admin/payroll/*` | `billing` | `3004` | JWT required + **Hard `403` for `CHILD`** |
| `/api/fleet/*`, `/api/progress/*`, `/api/mock-tests/*`, `/api/rto/*` | `fleet-rto` | `4005` | JWT required (`/health`, `/meta`, `/dev/token` public) |
| `/api/admin/analytics/*`, `/api/admin/audits/*` | `audit` | `4006` | JWT required + **`ADMIN` only (`403` otherwise)** |
| `/api/admin/notifications/*` | `audit` | `4006` | JWT required |
| `/api/notifications/*` | `notifications` | `4007` | JWT required (`/health`, `/dev/token` public) |

## Quick Start

```bash
cd backend/api-gateway
npm start
```

- Aggregated health: `GET http://localhost:8080/health`
- Route catalog: `GET http://localhost:8080/gateway/routes`

## Tests

```bash
npm test
```
