# FirstGear Driving School — Billing & Payments Service (Module 4)

Schema-isolated Billing & Payments service (`billing.*`) implementing GST invoicing (separating school fees from pass-through government RTO fees), split payments (`Cash` / `UPI` / `Card`), extra lesson charges (`₹450`), instructor payouts by hours taught, owner revenue/dues reporting, and strict RBAC sharing the same HS256 JWT contract as `firstgear-auth-rbac`.

## Quick Start

Zero external runtime dependencies required (Node.js 20+).

```powershell
cd C:\FirstGear\backend\services\billing
npm test
npm run seed
npm start
```

## Key Features

- **Integer-Paise Money Math**: all calculations use integer paise (no floating-point drift).
- **GST Separation**: CGST/SGST (intrastate) or IGST (interstate) applies **only** to FirstGear's taxable fee; pass-through government RTO licence fees are **0% GST**. Supports both `EXCLUSIVE` and `INCLUSIVE` modes and gapless FY invoice numbers (`FG/2026-27/000001`).
- **Default FirstGear Courses**:
  - `TWO_WHEELER`: ₹3,500 (10 × 30 min scooter)
  - `CAR_LEARNER`: ₹7,500 (20 × 45 min dual-control car)
  - `CAR_LICENCE`: ₹9,000 school fee + ₹1,500 govt RTO fee (0% GST)
  - `REFRESHER`: ₹700 / lesson (60 min)
  - Extra lessons: ₹450 default (API + idempotent `EXTRA_LESSON_BOOKED` consumer)
- **Split Payments, Idempotency & Refunds**: Cash / UPI / Card splits auto-transition `ISSUED` → `PARTIALLY_PAID` → `PAID`, prevent overpayment (`409`), replay duplicate `idempotency-key` requests safely, and support `ADMIN`-only refunds and voiding.
- **Instructor Payouts**: calculated from `totalMinutes / 60 * hourlyRate`, unique per `(instructor_id, period_start, period_end)`, lifecycle `PENDING` → `APPROVED` → `PAID`.
- **RBAC**: verifies Auth & RBAC JWTs; **hard-blocks `CHILD` with `403 CHILD_BILLING_FORBIDDEN`** on all `/billing/*` and `/payments/*` routes (including traversal/double-slash/case bypasses), scopes `PARENT` to linked child(ren), `SELF` to self, `INSTRUCTOR` to own payouts, restricts `CASH` to `OFFICE_STAFF`/`ADMIN`, and locks refunds, voids, packages, payout approval, and revenue reports to `ADMIN`.

## PostgreSQL Schema

Run [`migrations/001_billing.sql`](migrations/001_billing.sql) on PostgreSQL 14+ to create `billing.packages`, `billing.invoices`, `billing.payments`, `billing.instructor_payouts`, and `billing.processed_events`.
