# FirstGear — Scheduling, Quota & Conflict Engine (`backend/services/scheduling`)

Module 3 microservice for **FirstGear Driving School (Pune)** built with **Node.js (ESM), Express, and PostgreSQL** (isolated `scheduling` schema), plus optional **Redis/BullMQ** event bus with a transactional outbox fallback.

## Integration with `firstgear-auth-rbac`

- Verifies **HS256 JWTs** with `JWT_SECRET`, `JWT_ISSUER` (`firstgear-auth`), and `JWT_AUDIENCE` (`firstgear-api`).
- Supports the shared role contract: `ADMIN`, `FIELD_STAFF`, `OFFICE_STAFF`, `INSTRUCTOR`, `PARENT`, `CHILD`, `SELF` (plus backward-compatible aliases `LEARNER_CHILD` / `LEARNER_SELF`).
- Supports both `linkedLearnerId` and `linkedLearnerIds[]` for `PARENT` access checks.
- Strictly isolated to the PostgreSQL **`scheduling`** schema — zero cross-schema SQL.

## Hard Guarantees

1. **Double-Booking Prevention (Database-Level)**:
   - Partial `UNIQUE` indexes on `(instructor_id, slot_date, start_time)`, `(vehicle_id, slot_date, start_time)`, and `(learner_id, slot_date, start_time)` where `status IN ('SCHEDULED', 'NEEDS_SUBSTITUTE')`.
   - PostgreSQL `btree_gist` `EXCLUDE` constraints on `int4range(start_minute, end_minute, '[)')` so 45-min car lessons cannot overlap 30-min scooter or 60-min refresher slots.
   - PG codes `23505` / `23P01` automatically return HTTP `409 Conflict`.
2. **Operating Hours & Durations**: `06:00–20:00` enforced by service validation and DB `CHECK` constraints (`360..1200`). Car: `45 min`, Scooter: `30 min`, Refresher: `60 min`.
3. **Constant Instructor (10–30 Days)**: `POST /api/scheduling/enroll` atomically creates the enrollment and bulk-inserts all `COURSE` slots in one transaction.
4. **3-Hour Cancellation Rule**: `< 3h` before start → `LATE_CANCEL` (deducts 1 lesson); `>= 3h` → `CANCELLED` (frees slot, no deduction).
5. **Single-Day Exceptions**: `POST /api/scheduling/events/vehicle-breakdown` and `/instructor-leave` flag only the affected day as `NEEDS_SUBSTITUTE` and suggest free replacements. `PATCH /api/scheduling/slots/:id/reassign` swaps only one slot without breaking the remaining 19–29 days.
6. **Transactional Outbox**: Every state transition writes to `scheduling.outbox_events` in the same DB transaction so Redis outages never block scheduling.

## Quick Start

```bash
cd backend/services/scheduling
cp .env.example .env
npm install
npm run migrate
npm run seed
npm run dev
```

Runs on `http://localhost:4003` (health check: `GET /health`).

## API Endpoints (`/api/scheduling`)

| Method | Endpoint | Allowed Roles | Description |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | PostgreSQL & EventBus health status |
| `GET` | `/meta` | Public | Course catalog, operating hours, 3-hour rule |
| `POST` | `/dev/token` | Dev only | Issue HS256 JWT matching `firstgear-auth-rbac` claims |
| `GET` | `/availability` | Admin, Office, Self, Parent | Find constant `(instructor, vehicle)` pair(s) for 10–30 days |
| `POST` | `/enroll` | Admin, Office, Self | Atomic enrollment + bulk-insert `COURSE` slots |
| `GET` | `/extra/available` | Admin, Office, Self, Parent | List free instructors (primary floated to top) |
| `POST` | `/extra/book` | Admin, Office, Self, Parent | Book single `EXTRA` / `REFRESHER` / `TRIAL` slot |
| `PATCH` | `/slots/:id/complete` | Admin, Office, Instructor | Complete lesson & decrement `COURSE` quota |
| `PATCH` | `/slots/:id/cancel` | Admin, Office, Self, Parent | Apply 3-hour cancellation rule |
| `PATCH` | `/slots/:id/reschedule` | Admin, Office, Self, Parent | Move slot atomically (free ≥3h for learners) |
| `PATCH` | `/slots/:id/reassign` | Admin, Office | Swap substitute instructor/vehicle for 1 day only |
| `GET` | `/slots` | All except Field Staff | Query timetable (role-scoped) |
| `GET` | `/slots/:id` | All except Field Staff | Single slot details (role-scoped) |
| `GET` | `/enrollments` | All except Field Staff | Enrollments & remaining lesson quota |
| `GET` | `/enrollments/:id` | All except Field Staff | Enrollment + full slot timeline |
| `GET` | `/instructors` | Admin, Office, Instructor, Parent, Self | List instructor shifts |
| `POST` | `/instructors/shifts` | Admin, Office | Upsert instructor shift read-model |
| `GET` | `/vehicles` | Admin, Office, Instructor | List local vehicle read-model |
| `PATCH` | `/vehicles/:vehicleId/status` | Admin, Office | Update local vehicle availability |
| `POST` | `/events/vehicle-breakdown` | Admin, Office, Instructor | Flag single-day breakdown slots & suggest replacements |
| `POST` | `/events/instructor-leave` | Admin, Office | Flag single-day leave slots & suggest substitutes |
| `GET` | `/fines/trace?vehicleId=&timestamp=` | Admin, Office | Match traffic fine timestamp to driver & learner |
| `GET` | `/events/outbox` | Admin, Office | Inspect persisted domain events |

## Tests

```bash
npm test
```
