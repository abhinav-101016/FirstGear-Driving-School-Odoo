# FirstGear — Fleet, Progress, Mock Tests & RTO Pipeline (`backend/services/fleet-rto`)

Module 5 microservice for **FirstGear Driving School (Pune)** built with **Node.js (ESM), Express, and PostgreSQL** (isolated `fleet` schema), plus optional **Redis/BullMQ** event bus with a transactional outbox fallback and loosely coupled HTTP integration with `scheduling` (`:4003`).

## Integration with `firstgear-auth-rbac`

- Verifies **HS256 JWTs** with `JWT_SECRET`, `JWT_ISSUER` (`firstgear-auth`), and `JWT_AUDIENCE` (`firstgear-api`).
- Supports the shared role contract: `ADMIN`, `FIELD_STAFF`, `OFFICE_STAFF`, `INSTRUCTOR`, `PARENT`, `CHILD`, `SELF` (plus aliases `LEARNER_CHILD` / `LEARNER_SELF`) and `linkedLearnerIds[]`.
- Strictly isolated to the PostgreSQL **`fleet`** schema — zero cross-schema SQL.

## Key Capabilities

1. **Fleet Management**: Unified records for 12 dual-control cars & 6 scooters, running cost rollups (fuel, service, repair, fines), insurance/PUC/fitness/service expiry alerts, and repeat-breakdown tracking.
2. **Breakdown Dispatch**: `POST /api/fleet/vehicles/:id/breakdown` increments `breakdown_count`, logs the event, persists `fleet.vehicle.breakdown` in `fleet.outbox_events`, and dispatches to Scheduling (`graceful degradation` if unreachable).
3. **Traffic Fine Attribution**: `GET /api/fleet/fines/trace?vehicleId=&timestamp=&record=true&costInr=` traces the exact instructor & learner via Scheduling and optionally logs the attributed fine.
4. **Shared Learner Progress**: `POST /api/progress/lessons/:slotId` upserts post-lesson skill ratings (steering, clutch/brake, reverse parking, hill start, etc.); `GET /api/progress/learners/:learnerId` exposes the summary to learners, parents, and any substitute instructor.
5. **Mock Tests & LL Readiness**: 15 seeded road-sign/traffic/RTO questions, server-side grading, and `NOT_READY` / `ALMOST_READY` / `READY` readiness scoring.
6. **RTO Pipeline**: Enforces the **30-day minimum wait** after LL issue and **6-month LL expiry**, defaults test-day car to `practiced_vehicle_id`, requests review + upsells next course on `PASS`, and recommends 3 extra lessons on `FAIL`.

## Quick Start

```bash
cd backend/services/fleet-rto
cp .env.example .env
npm install
npm run migrate
npm run seed
npm run dev
```

Runs on `http://localhost:4005` (health check: `GET /health`).

## Tests

```bash
npm test
```
