-- Module 4: Billing & Payments (Schema-Isolated)
-- PostgreSQL 14+ migration
-- All monetary values are stored in integer PAISE (1 INR = 100 paise) to eliminate float drift.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE SCHEMA IF NOT EXISTS billing;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE t.typname = 'invoice_type' AND n.nspname = 'billing') THEN
    CREATE TYPE billing.invoice_type AS ENUM ('COURSE', 'EXTRA_LESSON', 'REFRESHER', 'RTO_SERVICE');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE t.typname = 'invoice_status' AND n.nspname = 'billing') THEN
    CREATE TYPE billing.invoice_status AS ENUM ('ISSUED', 'PARTIALLY_PAID', 'PAID', 'VOID');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE t.typname = 'payment_method' AND n.nspname = 'billing') THEN
    CREATE TYPE billing.payment_method AS ENUM ('CASH', 'UPI', 'CARD');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE t.typname = 'payment_status' AND n.nspname = 'billing') THEN
    CREATE TYPE billing.payment_status AS ENUM ('COMPLETED', 'REFUNDED');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE t.typname = 'payout_status' AND n.nspname = 'billing') THEN
    CREATE TYPE billing.payout_status AS ENUM ('PENDING', 'APPROVED', 'PAID');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE t.typname = 'gst_mode' AND n.nspname = 'billing') THEN
    CREATE TYPE billing.gst_mode AS ENUM ('EXCLUSIVE', 'INCLUSIVE');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS billing.packages (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code                     TEXT NOT NULL UNIQUE,
  name                     TEXT NOT NULL,
  description              TEXT,
  vehicle_type             TEXT NOT NULL CHECK (vehicle_type IN ('SCOOTER', 'CAR')),
  lesson_count             INTEGER NOT NULL CHECK (lesson_count > 0),
  lesson_duration_min      INTEGER NOT NULL CHECK (lesson_duration_min > 0),
  is_per_lesson            BOOLEAN NOT NULL DEFAULT FALSE,
  school_fee_paise         BIGINT NOT NULL CHECK (school_fee_paise >= 0),
  rto_fee_paise            BIGINT NOT NULL DEFAULT 0 CHECK (rto_fee_paise >= 0),
  extra_lesson_fee_paise   BIGINT NOT NULL DEFAULT 45000 CHECK (extra_lesson_fee_paise >= 0),
  gst_rate_bps             INTEGER NOT NULL DEFAULT 1800 CHECK (gst_rate_bps >= 0 AND gst_rate_bps <= 2800),
  gst_mode                 billing.gst_mode NOT NULL DEFAULT 'EXCLUSIVE',
  is_active                BOOLEAN NOT NULL DEFAULT TRUE,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS billing.invoices (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number       TEXT NOT NULL UNIQUE,
  learner_id           UUID NOT NULL,          -- logical ref to auth.users(id) (no cross-schema FK)
  payer_user_id        UUID,                   -- optional PARENT or SELF userId
  package_id           UUID REFERENCES billing.packages(id) ON DELETE RESTRICT,
  enrollment_id        UUID,                   -- logical ref to scheduling.enrollments(id)
  slot_id              UUID,                   -- logical ref to scheduling.lesson_slots(id)
  invoice_type         billing.invoice_type NOT NULL,
  status               billing.invoice_status NOT NULL DEFAULT 'ISSUED',
  description          TEXT NOT NULL,
  line_items           JSONB NOT NULL DEFAULT '[]'::jsonb,
  billing_name         TEXT,
  billing_phone        TEXT,
  billing_email        TEXT,
  billing_gstin        TEXT,
  place_of_supply      TEXT NOT NULL DEFAULT '27',
  is_interstate        BOOLEAN NOT NULL DEFAULT FALSE,
  sac_code             TEXT NOT NULL DEFAULT '999293',
  gst_mode             billing.gst_mode NOT NULL DEFAULT 'EXCLUSIVE',
  gst_rate_bps         INTEGER NOT NULL DEFAULT 1800 CHECK (gst_rate_bps >= 0 AND gst_rate_bps <= 2800),
  school_fee_paise     BIGINT NOT NULL CHECK (school_fee_paise >= 0),
  cgst_paise           BIGINT NOT NULL DEFAULT 0 CHECK (cgst_paise >= 0),
  sgst_paise           BIGINT NOT NULL DEFAULT 0 CHECK (sgst_paise >= 0),
  igst_paise           BIGINT NOT NULL DEFAULT 0 CHECK (igst_paise >= 0),
  gst_total_paise      BIGINT NOT NULL DEFAULT 0 CHECK (gst_total_paise >= 0),
  rto_fee_paise        BIGINT NOT NULL DEFAULT 0 CHECK (rto_fee_paise >= 0),
  total_paise          BIGINT NOT NULL CHECK (total_paise >= 0),
  paid_paise           BIGINT NOT NULL DEFAULT 0 CHECK (paid_paise >= 0 AND paid_paise <= total_paise),
  balance_due_paise    BIGINT NOT NULL CHECK (balance_due_paise >= 0),
  due_date             DATE,
  void_reason          TEXT,
  voided_by            UUID,
  voided_at            TIMESTAMPTZ,
  created_by           UUID,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT invoice_totals_consistent CHECK (total_paise = school_fee_paise + gst_total_paise + rto_fee_paise),
  CONSTRAINT invoice_gst_consistent CHECK (gst_total_paise = cgst_paise + sgst_paise + igst_paise),
  CONSTRAINT invoice_balance_consistent CHECK (balance_due_paise = total_paise - paid_paise)
);

CREATE INDEX IF NOT EXISTS idx_billing_invoices_learner ON billing.invoices (learner_id);
CREATE INDEX IF NOT EXISTS idx_billing_invoices_status ON billing.invoices (status);
CREATE INDEX IF NOT EXISTS idx_billing_invoices_type ON billing.invoices (invoice_type);
CREATE INDEX IF NOT EXISTS idx_billing_invoices_created ON billing.invoices (created_at);

CREATE TABLE IF NOT EXISTS billing.payments (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id        UUID NOT NULL REFERENCES billing.invoices(id) ON DELETE RESTRICT,
  learner_id        UUID NOT NULL,
  recorded_by       UUID,
  payer_role        TEXT,
  method            billing.payment_method NOT NULL,
  amount_paise      BIGINT NOT NULL CHECK (amount_paise > 0),
  reference         TEXT,
  notes             TEXT,
  idempotency_key   TEXT UNIQUE,
  status            billing.payment_status NOT NULL DEFAULT 'COMPLETED',
  refund_reason     TEXT,
  refunded_by       UUID,
  refunded_at       TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_billing_payments_invoice ON billing.payments (invoice_id);
CREATE INDEX IF NOT EXISTS idx_billing_payments_learner ON billing.payments (learner_id);
CREATE INDEX IF NOT EXISTS idx_billing_payments_method ON billing.payments (method);
CREATE INDEX IF NOT EXISTS idx_billing_payments_created ON billing.payments (created_at);

CREATE TABLE IF NOT EXISTS billing.instructor_payouts (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  instructor_id      UUID NOT NULL,
  period_start       DATE NOT NULL,
  period_end         DATE NOT NULL,
  lessons_taught     INTEGER NOT NULL DEFAULT 0 CHECK (lessons_taught >= 0),
  total_minutes      INTEGER NOT NULL CHECK (total_minutes > 0),
  hourly_rate_paise  BIGINT NOT NULL CHECK (hourly_rate_paise > 0),
  gross_paise        BIGINT NOT NULL CHECK (gross_paise >= 0),
  deductions_paise   BIGINT NOT NULL DEFAULT 0 CHECK (deductions_paise >= 0),
  net_paise          BIGINT NOT NULL CHECK (net_paise >= 0),
  status             billing.payout_status NOT NULL DEFAULT 'PENDING',
  payment_method     billing.payment_method,
  payment_ref        TEXT,
  notes              TEXT,
  created_by         UUID,
  approved_by        UUID,
  approved_at        TIMESTAMPTZ,
  paid_by            UUID,
  paid_at            TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT payout_period_valid CHECK (period_end >= period_start),
  CONSTRAINT payout_net_consistent CHECK (net_paise = gross_paise - deductions_paise),
  CONSTRAINT payout_unique_period UNIQUE (instructor_id, period_start, period_end)
);

CREATE INDEX IF NOT EXISTS idx_billing_payouts_instructor ON billing.instructor_payouts (instructor_id);
CREATE INDEX IF NOT EXISTS idx_billing_payouts_status ON billing.instructor_payouts (status);

-- Consumer idempotency ledger (e.g. EXTRA_LESSON_BOOKED from Scheduling)
CREATE TABLE IF NOT EXISTS billing.processed_events (
  event_id     TEXT PRIMARY KEY,
  event_type   TEXT NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed FirstGear default courses (idempotent)
INSERT INTO billing.packages
  (code, name, description, vehicle_type, lesson_count, lesson_duration_min, is_per_lesson, school_fee_paise, rto_fee_paise, extra_lesson_fee_paise, gst_rate_bps, gst_mode)
VALUES
  ('TWO_WHEELER', 'Two-Wheeler', '10 riding lessons of 30 minutes on a scooter and a road signs class', 'SCOOTER', 10, 30, FALSE, 350000, 0, 45000, 1800, 'EXCLUSIVE'),
  ('CAR_LEARNER', 'Car Learner', '20 driving lessons of 45 minutes in a dual-control car, pick-up from home, theory classes and 4 simulator sessions', 'CAR', 20, 45, FALSE, 750000, 0, 45000, 1800, 'EXCLUSIVE'),
  ('CAR_LICENCE', 'Car + Licence', 'Everything in Car Learner plus licence forms, RTO test booking and school car on test day (govt RTO fee separated)', 'CAR', 20, 45, FALSE, 900000, 150000, 45000, 1800, 'EXCLUSIVE'),
  ('REFRESHER', 'Refresher', 'One-hour lesson for licence holders who want their confidence back', 'CAR', 1, 60, TRUE, 70000, 0, 70000, 1800, 'EXCLUSIVE')
ON CONFLICT (code) DO NOTHING;

-- updated_at trigger
CREATE OR REPLACE FUNCTION billing.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_billing_packages_updated_at ON billing.packages;
CREATE TRIGGER trg_billing_packages_updated_at
  BEFORE UPDATE ON billing.packages
  FOR EACH ROW EXECUTE FUNCTION billing.set_updated_at();

DROP TRIGGER IF EXISTS trg_billing_invoices_updated_at ON billing.invoices;
CREATE TRIGGER trg_billing_invoices_updated_at
  BEFORE UPDATE ON billing.invoices
  FOR EACH ROW EXECUTE FUNCTION billing.set_updated_at();

DROP TRIGGER IF EXISTS trg_billing_payouts_updated_at ON billing.instructor_payouts;
CREATE TRIGGER trg_billing_payouts_updated_at
  BEFORE UPDATE ON billing.instructor_payouts
  FOR EACH ROW EXECUTE FUNCTION billing.set_updated_at();
