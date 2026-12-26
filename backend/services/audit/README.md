# FirstGear — Immutable Audit, Executive Analytics & Notifications (`backend/services/audit`)

Module 6 microservice for **FirstGear Driving School (Pune)** built with **Node.js (ESM), Express, and PostgreSQL** (isolated `audit` schema), plus optional **Redis/BullMQ** worker consuming `firstgear-domain-events` (with HTTP ingestion fallback).

## Integration with `firstgear-auth-rbac`

- Verifies **HS256 JWTs** with `JWT_SECRET`, `JWT_ISSUER` (`firstgear-auth`), and `JWT_AUDIENCE` (`firstgear-api`).
- Supports the shared role contract: `ADMIN`, `FIELD_STAFF`, `OFFICE_STAFF`, `INSTRUCTOR`, `PARENT`, `CHILD`, `SELF` (plus aliases `LEARNER_CHILD` / `LEARNER_SELF` and `SYSTEM`).
- Strictly enforces **`ADMIN`-only** RBAC on profit analytics, CSV/PDF exports, and immutable audit logs (`OFFICE_STAFF` receives `403 Forbidden`).
- Strictly isolated to the PostgreSQL **`audit`** schema — zero cross-schema SQL.

## Key Capabilities

1. **Immutable Audit Trail**: `audit.audit_logs` is protected by a PostgreSQL `BEFORE UPDATE OR DELETE` trigger (`prevent_audit_mutation()`).
2. **Idempotent Event Ingestion**: Consumes BullMQ jobs or `POST /api/admin/audits/ingest`, atomically appending to `audit_logs`, projecting rollups to `daily_metrics` / `vehicle_metric_rollups`, and enqueuing templated notifications.
3. **Owner Executive Dashboard**: `GET /api/admin/analytics/dashboard?range=daily|weekly|monthly` returns revenue per course, pass-through govt fees, net profit/margin, latest pending dues snapshot, conversion %, first-try pass rate %, running cost per vehicle, repeat-breakdown vehicles, and daily trend series.
4. **CSV & PDF Exports**: `GET /api/admin/analytics/export?format=csv|pdf` streams downloadable RFC-4180 CSV or zero-dependency valid `%PDF-1.4` reports.
5. **Async Notification Queue**: `notification_queue` worker with exponential backoff retries and manual retry endpoint (`POST /api/admin/notifications/:id/retry`).

## Quick Start

```bash
cd backend/services/audit
cp .env.example .env
npm install
npm run migrate
npm run seed
npm run dev
```

Runs on `http://localhost:4006` (health check: `GET /health`).

## Tests

```bash
npm test
```
