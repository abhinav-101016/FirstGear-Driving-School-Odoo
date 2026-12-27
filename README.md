# FirstGear Driving School — Full-Stack Microservices Platform

FirstGear is a full-stack driving school operations platform built as a **7-service schema-isolated microservices monorepo** behind a unified **API Gateway** and a **React + Vite** multi-role web application. It covers everything from lead CRM, KYC document uploads, instructor-designed 10–30 day course roadmaps, payment-gated enrollment, BookMyShow-style concurrent slot holds, fleet compliance, RTO licence pipelines, and post-test automation, to immutable audit logging and multi-channel notifications.

---

## Table of Contents

1. [Architecture Overview](#architecture-overview)
2. [Tech Stack](#tech-stack)
3. [Services & Ports](#services--ports)
4. [Role-Based Access Control (RBAC)](#role-based-access-control-rbac)
5. [Course Packages & GST Pricing](#course-packages--gst-pricing)
6. [Core Features & Business Rules](#core-features--business-rules)
7. [API Gateway Route Reference](#api-gateway-route-reference)
8. [Database & Migrations](#database--migrations)
9. [Environment Variables](#environment-variables)
10. [How to Run](#how-to-run)
11. [Frontend Dashboards & UI](#frontend-dashboards--ui)
12. [Project Structure](#project-structure)
13. [Team](#team)

---

## Architecture Overview

Every microservice owns its own **isolated PostgreSQL schema** (zero cross-schema foreign keys or direct cross-schema SQL queries). Synchronous cross-service checks (such as payment verification or vehicle sync) go over HTTP; asynchronous workflows propagate via **Redis / BullMQ** with transactional outbox fallback so requests keep working cleanly even if Redis is temporarily unavailable.

```mermaid
flowchart LR
  UI["React + Vite Frontend (:5173)"] --> GW["API Gateway (:8080)\nJWT Auth · RBAC · Rate Limit"]

  GW --> AUTH["auth (:3000)\nschema: auth"]
  GW --> ONB["onboarding (:3002)\nschema: onboarding"]
  GW --> SCH["scheduling (:4003)\nschema: scheduling"]
  GW --> BIL["billing (:3004)\nschema: billing"]
  GW --> FLT["fleet-rto (:4005)\nschema: fleet"]
  GW --> AUD["audit (:4006)\nschema: audit"]
  GW --> NOTIF["notifications (:4007)\nschema: notifications"]

  SCH -- "HTTP verify paid invoice" --> BIL
  FLT -- "HTTP sync vehicles" --> SCH
  SCH & BIL & FLT & ONB --> REDIS["Redis 7 / BullMQ Event Bus"]
  REDIS --> AUD & NOTIF

  AUTH & ONB & FLT --> CLD["Cloudinary (Signed Uploads)"]
  AUTH & ONB & SCH & BIL & FLT & AUD & NOTIF --> PG["PostgreSQL 16\n(7 Isolated Schemas)"]
```

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 18, Vite 6, `lucide-react`, custom responsive CSS tokens |
| API Gateway | Node.js HTTP proxy with HS256 JWT verification, RBAC guards, CORS & per-IP rate limiting |
| Backend Services | Node.js (Express / native HTTP), Zod validation |
| Database | PostgreSQL 16 (`pgcrypto`, `btree_gist` exclusion constraints, advisory locks, 7 isolated schemas) |
| Async Events & Queues | Redis 7 + BullMQ (`firstgear-domain-events`, `firstgear-notifications-events`) with transactional outbox fallback |
| Document Storage | Cloudinary signed uploads (images via `/image/upload`, PDFs via `/raw/upload`, graceful fallback if unset) |
| Containers | Docker Compose (PostgreSQL 16 Alpine, Redis 7 Alpine, optional containerized services) |

---

## Services & Ports

| Service | Folder | Port | DB Schema | Migrations | Primary Responsibilities |
| --- | --- | --- | --- | --- | --- |
| **API Gateway** | `backend/api-gateway` | `8080` | — | — | Single entrypoint, HS256 JWT check, role allow/block lists, hard `CHILD` billing block, rate limiting, aggregated `/health` |
| **Auth & RBAC** | `backend/services/firstgear-auth-rbac` | `3000` | `auth` | `001_auth_rbac.sql` | Login, JWT access + refresh token rotation, `SELF` & `PARENT+CHILD` signup, multi-child creation, staff provisioning (`FG-INS`, `FG-FLT`, `FG-STF`), password resets, user document uploads & verification |
| **Onboarding & CRM** | `backend/services/onboarding` | `3002` | `onboarding` | `001_init_onboarding_schema.sql` | Leads & enquiries pipeline, lead conversion, candidate evaluations, instructor profile completion, mobile e-signature & learner documents |
| **Scheduling** | `backend/services/scheduling` | `4003` | `scheduling` | `001_init_scheduling.sql`, `002_course_curriculum.sql`, `003_payment_gate.sql`, `004_slot_holds.sql` | Constant instructor+vehicle locking (10–30 days), payment-gated enrollment, **BookMyShow-style temporary slot holds**, instructor-designed course builder & day-wise lock/unlock, extra/trial/refresher lessons, 3-hour cancellation rule, breakdown/leave exceptions, fine driver tracing |
| **Billing & Payroll** | `backend/services/billing` | `3004` | `billing` | `001_billing.sql` | GST-compliant invoices (separating taxable school fees from 0% pass-through govt RTO fees), self-serve checkout invoice API, split payments (`CASH` / `UPI` / `CARD`) with idempotency & overpayment guard, refunds, voiding, instructor payouts & revenue reports |
| **Fleet, Progress & RTO** | `backend/services/fleet-rto` | `4005` | `fleet` | `001_init_fleet.sql`, `002_reviews.sql`, `003_vehicle_documents.sql` | Vehicle registry, RC/Insurance/PUC/Fitness/Dual-Control Permit vault & expiry alerts, fuel/service/repair logs, breakdown dispatch, traffic fine tracing, post-lesson skill progress, road-sign mock tests, RTO application pipeline (`30-day` wait & `6-month` LL expiry), post-test `PASSED`/`FAILED` automation & live verified reviews |
| **Audit & Analytics** | `backend/services/audit` | `4006` | `audit` | `001_init_audit.sql` | Immutable append-only audit trail (DB trigger protected), executive KPI dashboard (`daily`/`weekly`/`monthly`), cost & conversion rollups, downloadable CSV & PDF exports |
| **Notifications** | `backend/services/notifications` | `4007` | `notifications` | `001_init_notifications.sql` | Multi-channel delivery (In-App, SMS, WhatsApp, Email), editable templates with safe default fallbacks, channel preferences, scheduled reminders (day-before lessons, LL expiry 2 days prior & same day), retry attempts & replay |
| **Frontend** | `frontend` | `5173` | — | — | Landing page + role-specific dashboards with responsive mobile hamburger navigation |

---

## Role-Based Access Control (RBAC)

| Role | Access Scope |
| --- | --- |
| `ADMIN` | Full platform access: executive analytics, immutable audit logs, staff/user provisioning, package pricing, payroll approval/payouts, RTO & fleet oversight |
| `OFFICE_STAFF` | Enquiries/leads CRM, learner & instructor management, document verification, RTO pipeline updates, offline/cash fee collection, invoices, alerts & notifications |
| `FLEET_STAFF` | Vehicle manager portal: vehicle registry, deactivation/reactivation, RC/Insurance/PUC/Fitness/Permit document uploads, fuel/service logs, breakdown swap & traffic fine tracing (blocked from billing) |
| `FIELD_STAFF` | Field candidate evaluations and onboarding intake |
| `INSTRUCTOR` | Daily assigned schedule, **10–30 day Course Builder** & day-wise unlock/complete controls, post-lesson skill logger, breakdown reporting, own payouts & profile |
| `PARENT` | All self-serve actions **scoped strictly to linked children** (`parent_child_links`): multi-child switcher, `+ Add Another Child`, course checkout & dummy payment, constant instructor locking, slot holds, RTO status, inbox & reviews |
| `SELF` | Own schedule, course roadmap, checkout & dummy payment, constant instructor locking, slot holds, extra lessons, mock tests, documents, RTO tracking, inbox & reviews |
| `CHILD` | **Strictly read-only dependent learner.** Hard `403` on all billing/payment/checkout routes, course enrollments, and slot holds. Can view own roadmap, timetable, skill progress, mock tests, RTO status, documents & inbox |

---

## Course Packages & GST Pricing

Configured in [constants.js](file:///d:/FirstGear/backend/services/billing/src/modules/billing/constants.js). All monetary values are stored in integer **paise** inside PostgreSQL to eliminate floating-point drift.

| Code | Name | Duration | School Fee (Taxable) | GST (18%) | Govt RTO Fee (0% Pass-through) | Total Payable |
| --- | --- | --- | --- | --- | --- | --- |
| `TWO_WHEELER` | Two-Wheeler | 10 × 30 min | ₹3,500 | ₹630 | ₹0 | **₹4,130** |
| `CAR_LEARNER` | Car Learner | 20 × 45 min | ₹7,500 | ₹1,350 | ₹0 | **₹8,850** |
| `CAR_LICENCE` *(maps `CAR_PLUS_LICENCE`)* | Car + Licence | 20 × 45 min | ₹9,000 | ₹1,620 | ₹1,500 | **₹12,120** |
| `REFRESHER` | Refresher | 1 × 60 min | ₹700 / lesson | ₹126 | ₹0 | **₹826** |
| *Extra Lesson* | Extra Practice | Single slot | ₹450 | ₹81 | ₹0 | **₹531** |

---

## Core Features & Business Rules

### 1. Payment-Gated Course Enrollment
- `SELF` and `PARENT` users **cannot unlock a course roadmap or lock a 20–30 day schedule without completing payment first** (`402 PAYMENT_REQUIRED`).
- Clicking **`Pay & Unlock Day 1`** (`CoursePlanView.jsx`) or **`Pay & Lock Course`** (`UserDashboard.jsx`) calls `POST /api/v1/billing/learners/:learnerId/checkout`, reusing any existing open invoice for the same learner + package to prevent duplicates.
- The **Dummy / Sandbox Checkout Modal** (`CourseCheckoutModal.jsx`) displays the exact GST breakdown and supports **UPI (Dummy)** and **Card (Dummy)** payments with idempotency keys.
- `scheduling` verifies payment directly via HTTP against `billing` (`GET /api/v1/billing/invoices/:invoiceId`), checking learner ownership, `status === 'PAID'`, `balanceDuePaise === 0`, and matching package code. Partial unique indexes prevent reusing one paid invoice across two separate enrollments of the same type.
- `ADMIN`, `OFFICE_STAFF`, and `INSTRUCTOR` may still enroll learners directly (`payment_status = 'WAIVED'` if no invoice is provided).

### 2. BookMyShow-Style Concurrent Slot Holds
- Prevents multiple learners from simultaneously locking the same `(instructor, vehicle)` pair during checkout.
- Clicking **`Pay & Lock Course`** atomically calls `POST /api/scheduling/holds`, which:
  1. Acquires deterministic PostgreSQL advisory locks (`pg_advisory_xact_lock`) in sorted order on both `instructorId` and `vehicleId` (deadlock-free).
  2. Expires stale holds (`expires_at <= NOW()`).
  3. Rejects any overlapping booking or competing active hold with **`409 SLOT_HELD`**.
  4. Reserves the slot exclusively for **10 minutes** (`SLOT_HOLD_TTL_SECONDS=600`).
- **Availability view** hides held pairs from other users (`heldCount` shown as a soft-orange notice) while keeping them visible to the hold owner.
- **Checkout Modal** renders a live `MM:SS` countdown timer (green → orange under 60s → red on expiry). Clicking **Cancel & Release Slot** frees it immediately (`DELETE /api/scheduling/holds/:id`).
- Completing payment passes `holdId` into `POST /api/scheduling/enroll`, which atomically inserts the 20–30 `lesson_slots` and marks the hold **`CONVERTED`**.

### 3. Instructor-Designed 10–30 Day Course Builder & Day-Wise Locking
- Instructors create, edit, auto-fill from templates, publish, or archive structured 10–30 day syllabi (`THEORY`, `SIMULATOR`, `PRACTICAL`, `MOCK_TEST`, `RTO_PREP`).
- Enrolling unlocks **Day 1** immediately and keeps **Days 2..N locked**.
- When an instructor marks Day `k` as `COMPLETED` (with optional notes), Day `k + 1` **unlocks automatically**. Manual `UNLOCK`/`LOCK` overrides are also supported.

### 4. Constant Instructor & Double-Booking Guarantees
- Operating hours enforced in PostgreSQL CHECK constraints: **06:00–20:00 IST**.
- Partial `UNIQUE` indexes + `btree_gist` `EXCLUDE` constraints prevent overlapping time ranges (e.g., 45-min car slot vs 30-min scooter vs 60-min refresher) across instructors, vehicles, and learners.
- **3-hour cancellation rule:** cancelling ≥ 3h before start is free; < 3h counts as a late cancellation (`1` lesson consumed).
- Single-day breakdown / instructor-leave exceptions swap only the affected day without breaking the learner's constant instructor assignment.

### 5. Multi-Child Parent Accounts
- Parents can add multiple children from **Account → Add Another Child** (`POST /api/v1/auth/links/my-children`), creating independent child logins (using phone or optional email + password).
- A **linked child switcher** scopes the parent's schedule, course roadmap, checkout, billing, progress, mock tests, RTO status, and documents cleanly per child.

### 6. Cloudinary Document Vault
- Signed uploads (no extra npm SDK dependencies) for learner KYC, instructor driving licences, and vehicle papers (`RC`, `INSURANCE`, `PUC`, `FITNESS`, `DUAL_CONTROL_PERMIT`).
- Images upload to `/image/upload`; PDFs upload to `/raw/upload`. Gracefully falls back when Cloudinary env vars are not set.
- *Note for PDFs:* In Cloudinary Console, enable **Settings → Security → PDF and ZIP files delivery → Allow delivery of PDF and ZIP files** so browser PDF previews return `200 OK` instead of `401`.

### 7. Post-Test RTO Automation & LL Expiry Alerts
- Marking an RTO application **`FAILED`** emits `rto.test_failed`, queues automated alerts to learner + linked parent, and displays quick actions to book an extra lesson (`₹450`) or request a retest date.
- Marking an RTO application **`PASSED`** emits `rto.test_passed`, unlocks a **1–5 star review form** (`POST /api/v1/reviews` → live public `GET /api/v1/reviews/summary` powering the landing page rating widget), and suggests the next course (`TWO_WHEELER` → `CAR_LEARNER` / `CAR_LICENCE`; `CAR` → `REFRESHER`).
- **LL expiry alerts:** when `fleet.rto.stage_updated` contains `llExpiryDate` (and stage is not `TEST_PASSED` / `DL_ISSUED`), two reminders are scheduled at **09:00 IST**: **`RTO_LL_EXPIRY_2_DAYS`** (2 days prior) and **`RTO_LL_EXPIRY_TODAY`** (on the expiry date).

### 8. Immutable Audit Trail & Analytics
- `audit` schema records domain events in an append-only table protected by DB triggers.
- `ADMIN` dashboards expose real-time KPIs (`daily` / `weekly` / `monthly`), net profit, conversion rate, first-try pass rate, fleet running costs, repeat breakdowns, and downloadable **CSV** & **PDF** exports.

---

## API Gateway Route Reference

All frontend calls go through `http://localhost:8080`.

| Prefix | Target Service | Auth / Guard |
| --- | --- | --- |
| `/api/v1/auth/*` | `auth` (`:3000`) | Public for login/register/refresh; JWT for `/me`, `/admin/*`, `/users/:id/documents`, `/links/*` |
| `/api/field/*` | `onboarding` (`:3002`) | `ADMIN`, `OFFICE_STAFF`, `FIELD_STAFF` |
| `/api/instructors/*` | `onboarding` (`:3002`) | `ADMIN`, `OFFICE_STAFF`, `INSTRUCTOR` |
| `/api/leads/*`, `/api/enrollments/*` | `onboarding` (`:3002`) | `ADMIN`, `OFFICE_STAFF` |
| `/api/documents/*` | `onboarding` (`:3002`) | `ADMIN`, `OFFICE_STAFF`, `SELF`, `PARENT` |
| `/api/learners/*` | `onboarding` (`:3002`) | `ADMIN`, `OFFICE_STAFF`, `INSTRUCTOR`, `PARENT`, `SELF`, `CHILD` |
| `/api/scheduling/*` | `scheduling` (`:4003`) | Authenticated (role-scoped inside service; includes `/holds`, `/courses`, `/availability`, `/enroll`, `/slots`, `/extra/*`) |
| `/api/v1/billing/*`, `/api/v1/payments/*`, `/api/admin/payroll/*` | `billing` (`:3004`) | Authenticated; **hard `403` for `CHILD` and `FLEET_STAFF`** (includes `/billing/learners/:id/checkout`) |
| `/api/fleet/*` | `fleet-rto` (`:4005`) | `ADMIN`, `FLEET_STAFF`, `OFFICE_STAFF`, `INSTRUCTOR` |
| `/api/progress/*`, `/api/mock-tests/*`, `/api/rto/*` | `fleet-rto` (`:4005`) | Authenticated (role-scoped inside service) |
| `/api/v1/reviews/summary` | `fleet-rto` (`:4005`) | **Public** |
| `/api/v1/reviews` | `fleet-rto` (`:4005`) | Authenticated |
| `/api/admin/analytics/*`, `/api/admin/audits/*` | `audit` (`:4006`) | **`ADMIN` only** |
| `/api/admin/notifications/*` | `audit` (`:4006`) | Authenticated (`ADMIN`, `OFFICE_STAFF`) |
| `/api/notifications/*` | `notifications` (`:4007`) | Authenticated (inbox, preferences, reminders, templates, replay) |
| `/health`, `/gateway/routes` | `api-gateway` (`:8080`) | **Public** |

---

## Database & Migrations

All 7 schemas live inside a single PostgreSQL 16 database (`firstgear_db`) with strict logical isolation:

| Parameter | Local Docker Value |
| --- | --- |
| Container | `firstgear-postgres` |
| Host (from Windows) | `localhost` *(from pgAdmin4 Docker extension: `host.docker.internal`)* |
| Port | `5433` *(mapped `5433→5432` to avoid conflict with local Windows PostgreSQL on `5432`)* |
| Database | `firstgear_db` |
| Username | `firstgear` |
| Password | `firstgear_dev_pass` *(dev default — override in production)* |
| URL | `postgresql://firstgear:firstgear_dev_pass@localhost:5433/firstgear_db` |

Run all migrations in order using [init-all.js](file:///d:/FirstGear/backend/db/init-all.js):

```powershell
Set-Location D:\FirstGear\backend\db
$env:DATABASE_URL = "postgresql://firstgear:firstgear_dev_pass@localhost:5433/firstgear_db"
node init-all.js
```

> Pass `--reset` **only** when you intentionally want to wipe all 7 schemas and start from a blank database.

---

## Environment Variables

Configure these via your shell or `.env` files (**never commit real secrets**):

| Variable | Example / Default | Used By |
| --- | --- | --- |
| `DATABASE_URL` | `postgresql://firstgear:firstgear_dev_pass@localhost:5433/firstgear_db` | All backend services |
| `USE_POSTGRES` | `true` | `auth`, `onboarding`, `scheduling`, `billing`, `fleet-rto`, `audit`, `notifications` |
| `REDIS_URL` | `redis://localhost:6379` | All services using BullMQ |
| `REDIS_ENABLED` | `true` | Event bus toggle |
| `EVENT_BUS_ENABLED` | `true` | `scheduling`, `billing`, `fleet-rto`, `audit`, `notifications` |
| `EVENT_CONSUMER_ENABLED` | `true` | `scheduling`, `fleet-rto`, `audit`, `notifications` |
| `JWT_SECRET` | `<32+ char secret>` | Gateway + all 7 services (must match!) |
| `JWT_ISSUER` | `firstgear-auth` | Gateway + all 7 services |
| `JWT_AUDIENCE` | `firstgear-api` | Gateway + all 7 services |
| `INTERNAL_SERVICE_KEY` | `<shared internal key>` | Service-to-service calls |
| `BILLING_SERVICE_URL` | `http://localhost:3004` | `scheduling` (paid-invoice verification) |
| `SCHEDULING_SERVICE_URL` | `http://localhost:4003` | `fleet-rto` (vehicle sync & fine tracing) |
| `SLOT_HOLD_TTL_SECONDS` | `600` | `scheduling` (BookMyShow hold duration in seconds) |
| `CORS_ORIGIN` | `http://localhost:5173` | Gateway + services |
| `CLOUDINARY_CLOUD_NAME` | `<cloud_name>` | `auth`, `onboarding`, `fleet-rto` |
| `CLOUDINARY_API_KEY` | `<api_key>` | `auth`, `onboarding`, `fleet-rto` |
| `CLOUDINARY_API_SECRET` | `<api_secret>` | `auth`, `onboarding`, `fleet-rto` |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | `admin@firstgear.in` / `<password>` | `auth` (initial admin seed) |

---

## How to Run

### Prerequisites
- **Node.js 20+**
- **Docker Desktop** running PostgreSQL (`:5433`) and Redis (`:6379`)

### Option 1: Start Everything with One Script (Recommended on Windows)

[start-all.ps1](file:///d:/FirstGear/backend/start-all.ps1) launches all 7 microservices, the API Gateway, and the Vite frontend together:

```powershell
# Optional: set Cloudinary credentials in this shell for live document uploads
$env:CLOUDINARY_CLOUD_NAME = "<cloud_name>"
$env:CLOUDINARY_API_KEY = "<api_key>"
$env:CLOUDINARY_API_SECRET = "<api_secret>"
$env:INTERNAL_SERVICE_KEY = "<shared-internal-key>"

# Launch all 9 servers (Ctrl+C stops them)
D:\FirstGear\backend\start-all.ps1
```

- **Frontend:** `http://localhost:5173`
- **API Gateway Health:** `http://localhost:8080/health`

### Option 2: Start Individual Services Manually

From each service folder, set `PORT` + the shared env vars above and run `node src/server.js`:

```powershell
# Example: Scheduling service on :4003
$env:PORT = "4003"
$env:BILLING_SERVICE_URL = "http://localhost:3004"
$env:SLOT_HOLD_TTL_SECONDS = "600"
Set-Location D:\FirstGear\backend\services\scheduling
node src/server.js
```

```powershell
# Frontend dev server on :5173
Set-Location D:\FirstGear\frontend
npm install
npm run dev
```

### Option 3: Docker Compose

Using [docker-compose.yml](file:///d:/FirstGear/backend/docker-compose.yml):

```powershell
Set-Location D:\FirstGear\backend
$env:POSTGRES_PORT = "5433"
docker compose up -d --build
```

> Note: `db-init` in `docker-compose.yml` runs `node init-all.js --reset`. Do **not** run that service against a database whose data you want to preserve.

---

## Frontend Dashboards & UI

The UI uses the **Performance Cobalt & Signal Orange** theme (`#111827` charcoal sidebar/navbar, `#EA580C` primary accent, `#FB923C` stats highlight, off-white workspace canvas) with full mobile responsiveness and a collapsible hamburger sidebar drawer (`<= 900px`).

- **Public Landing Page:** Hero split, pricing transparency disclaimer, trust band with live verified ratings (`GET /api/v1/reviews/summary`), course cards, FAQ & responsive mobile menu.
- **Auth Modals:** Separate Login & Signup flows (`SELF` and `PARENT + CHILD` with optional child email and document upload), password visibility toggle, automatic JWT refresh via `/api/v1/auth/refresh`.
- **Admin Dashboard (`AdminDashboard.jsx`):** Executive KPIs, revenue & dues, staff & user management, instructor payroll payouts, immutable audit log viewer, CSV/PDF exports.
- **Office Staff Dashboard (`OfficeStaffDashboard.jsx`):** Enquiries/leads CRM, learner document viewer & verification, instructors & evaluations, RTO pipeline (`PASSED`/`FAILED` automation), offline fee collection, alerts queue, Account password settings.
- **Fleet Manager Dashboard (`FleetDashboard.jsx`):** Fleet registry with bold orange **`Missing`** badges for Insurance/PUC, RC/Insurance/PUC/Fitness/Permit vault, Manage drawer (update/deactivate/reactivate), fuel/service logs, breakdown swap & fine tracing.
- **Instructor Dashboard (`InstructorDashboard.jsx`):** Profile completion prompt, daily schedule, **Course Builder** (`CourseBuilderPanel.jsx`) for 10–30 day syllabi & day-wise locking, skill logger, breakdowns & payouts.
- **Learner / Parent / Child Dashboard (`UserDashboard.jsx`):** Schedule & constant-instructor booking with **slot holds**, **Course Plan** (`CoursePlanView.jsx`), **Dummy Checkout Modal** (`CourseCheckoutModal.jsx`) with live countdown timer, mock tests, RTO dates & post-test actions, document vault, **Billing & Pay** (hidden for `CHILD`), inbox & multi-child account management.

---

## Project Structure

```text
FirstGear/
├── backend/
│   ├── api-gateway/                 # Port 8080 — routing, JWT, RBAC, rate limits, /health
│   ├── db/
│   │   ├── init-all.js              # Ordered runner for all 7 isolated schemas
│   │   └── reset-schemas.sql        # Optional clean wipe script
│   ├── services/
│   │   ├── firstgear-auth-rbac/     # Port 3000 (schema: auth)
│   │   ├── onboarding/              # Port 3002 (schema: onboarding)
│   │   ├── scheduling/              # Port 4003 (schema: scheduling)
│   │   ├── billing/                 # Port 3004 (schema: billing)
│   │   ├── fleet-rto/               # Port 4005 (schema: fleet)
│   │   ├── audit/                   # Port 4006 (schema: audit)
│   │   └── notifications/           # Port 4007 (schema: notifications)
│   ├── docker-compose.yml           # Containerized stack definition
│   └── start-all.ps1                # One-command local launcher (9 processes)
├── frontend/
│   └── src/
│       ├── components/              # Dashboards, CourseBuilder, CoursePlan, CheckoutModal, EmptyState, Landing
│       ├── lib/                     # api.js (auto JWT refresh), data.js, roleConfig.js
│       └── styles/                  # tokens.css, global.css, admin.css, landing.css, modals.css, sections.css
└── README.md
```

---

## Team

1. Abhinav Singh
2. Ansh Sharma
3. Prajit Kumar Singh
4. Umang Rana
