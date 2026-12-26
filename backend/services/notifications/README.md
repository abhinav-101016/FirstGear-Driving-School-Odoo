# FirstGear — Multi-Channel Notifications & Reminders (`backend/services/notifications`)

Module 7 microservice for **FirstGear Driving School (Pune)** built with **Node.js (ESM), Express, and PostgreSQL** (isolated `notifications` schema), plus optional **Redis/BullMQ** worker consuming `firstgear-domain-events` (with HTTP ingestion fallback).

## Integration with `firstgear-auth-rbac`

- Verifies **HS256 JWTs** with `JWT_SECRET`, `JWT_ISSUER` (`firstgear-auth`), and `JWT_AUDIENCE` (`firstgear-api`).
- Supports the shared role contract: `ADMIN`, `FIELD_STAFF`, `OFFICE_STAFF`, `INSTRUCTOR`, `PARENT`, `CHILD`, `SELF` (plus aliases `LEARNER_CHILD` / `LEARNER_SELF` and `SYSTEM`).
- Strictly isolated to the PostgreSQL **`notifications`** schema — zero cross-schema SQL.

## Key Capabilities

1. **Multi-Channel Delivery**: Pluggable adapters for `SMS`, `EMAIL`, `WHATSAPP`, and `IN_APP` (`src/providers/index.js`).
2. **DB-Editable Templates**: 10 seeded templates (`INSTRUCTOR_CREDENTIALS`, `ENROLLMENT_CONFIRMED`, `DAY_BEFORE_LESSON_REMINDER`, `LESSON_DISRUPTION_ALERT`, `LESSON_REASSIGNED`, `LESSON_CANCELLED`, `PAYMENT_RECEIPT`, `VEHICLE_BREAKDOWN_OPS`, `RTO_PASS_REVIEW_UPSELL`, `RTO_FAIL_RETEST_PROMPT`).
3. **User Channel Preferences**: Opt-in/out per channel and quiet hours (`/api/notifications/preferences/:recipientId`).
4. **Scheduled Reminders**: Day-before lessons, RTO 30d/6m LL expiry, and vehicle insurance alerts promoted automatically by `reminderWorker`.
5. **Fault-Tolerant Delivery & Dead-Letter Queue**: `deliveryWorker` claims due rows with `FOR UPDATE SKIP LOCKED`, logs every attempt & latency in `delivery_attempts`, retries with exponential backoff, and moves exhausted jobs to `DEAD_LETTER` with manual replay (`POST /api/notifications/:id/retry`).

## Quick Start

```bash
cd backend/services/notifications
cp .env.example .env
npm install
npm run migrate
npm run seed
npm run dev
```

Runs on `http://localhost:4007` (health check: `GET /health`).

## Tests

```bash
npm test
```
