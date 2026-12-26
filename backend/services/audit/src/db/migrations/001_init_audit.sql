-- FirstGear Driving School - Audit, Analytics & Notifications Schema
-- Isolated PostgreSQL schema: audit
-- Enforces DB-level immutability on audit_logs (append-only).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE SCHEMA IF NOT EXISTS audit;
SET search_path TO audit, public;

CREATE OR REPLACE FUNCTION audit.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Guard function making audit.audit_logs strictly append-only
CREATE OR REPLACE FUNCTION audit.prevent_audit_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit.audit_logs is immutable: % is not permitted', TG_OP;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------------
-- 1. audit_logs (Immutable append-only domain event log)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit.audit_logs (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id       TEXT NOT NULL UNIQUE,
  event_type     TEXT NOT NULL,
  source_service TEXT NOT NULL,
  aggregate_type TEXT,
  aggregate_id   TEXT,
  actor_id       TEXT,
  actor_role     TEXT,
  payload        JSONB NOT NULL DEFAULT '{}'::jsonb,
  occurred_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  recorded_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_event_type ON audit.audit_logs (event_type);
CREATE INDEX IF NOT EXISTS idx_audit_logs_occurred_at ON audit.audit_logs (occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_source ON audit.audit_logs (source_service);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit.audit_logs (actor_id);

DROP TRIGGER IF EXISTS trg_audit_logs_no_update ON audit.audit_logs;
CREATE TRIGGER trg_audit_logs_no_update
  BEFORE UPDATE OR DELETE ON audit.audit_logs
  FOR EACH ROW EXECUTE FUNCTION audit.prevent_audit_mutation();

-- ---------------------------------------------------------------------------
-- 2. daily_metrics (Executive dashboard read-model)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit.daily_metrics (
  metric_date                   DATE PRIMARY KEY,
  total_enquiries               INTEGER NOT NULL DEFAULT 0,
  converted_enrollments         INTEGER NOT NULL DEFAULT 0,
  revenue_two_wheeler_inr       NUMERIC(12, 2) NOT NULL DEFAULT 0,
  revenue_car_learner_inr       NUMERIC(12, 2) NOT NULL DEFAULT 0,
  revenue_car_plus_licence_inr  NUMERIC(12, 2) NOT NULL DEFAULT 0,
  revenue_refresher_inr         NUMERIC(12, 2) NOT NULL DEFAULT 0,
  revenue_extra_lessons_inr     NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total_revenue_inr             NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total_govt_fees_inr           NUMERIC(12, 2) NOT NULL DEFAULT 0,
  pending_dues_inr              NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total_vehicle_cost_inr        NUMERIC(12, 2) NOT NULL DEFAULT 0,
  net_profit_inr                NUMERIC(12, 2) NOT NULL DEFAULT 0,
  lessons_completed             INTEGER NOT NULL DEFAULT 0,
  lessons_late_cancelled        INTEGER NOT NULL DEFAULT 0,
  breakdowns_count              INTEGER NOT NULL DEFAULT 0,
  rto_tests_taken               INTEGER NOT NULL DEFAULT 0,
  rto_tests_passed_first_try    INTEGER NOT NULL DEFAULT 0,
  no_of_failed_logins           INTEGER NOT NULL DEFAULT 0,
  updated_at                    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 3. vehicle_metric_rollups (Per-vehicle running cost & repeat breakdown stats)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit.vehicle_metric_rollups (
  metric_date          DATE NOT NULL,
  vehicle_id           TEXT NOT NULL,
  vehicle_label        TEXT,
  fuel_cost_inr        NUMERIC(12, 2) NOT NULL DEFAULT 0,
  maintenance_cost_inr NUMERIC(12, 2) NOT NULL DEFAULT 0,
  fine_cost_inr        NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total_cost_inr       NUMERIC(12, 2) NOT NULL DEFAULT 0,
  breakdown_count      INTEGER NOT NULL DEFAULT 0,
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (metric_date, vehicle_id)
);

CREATE INDEX IF NOT EXISTS idx_vehicle_rollups_vehicle ON audit.vehicle_metric_rollups (vehicle_id);

-- ---------------------------------------------------------------------------
-- 4. notification_queue (Async SMS / Email / WhatsApp delivery with retries)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit.notification_queue (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id          TEXT,
  channel           TEXT NOT NULL CHECK (channel IN ('SMS', 'EMAIL', 'WHATSAPP', 'IN_APP')),
  recipient_id      TEXT,
  recipient_contact TEXT NOT NULL,
  template_code     TEXT NOT NULL,
  subject           TEXT,
  body              TEXT NOT NULL,
  payload           JSONB NOT NULL DEFAULT '{}'::jsonb,
  status            TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SENT', 'RETRYING', 'FAILED')),
  attempts          INTEGER NOT NULL DEFAULT 0,
  max_attempts      INTEGER NOT NULL DEFAULT 5,
  next_retry_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_error        TEXT,
  sent_at           TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notification_queue_poll
  ON audit.notification_queue (status, next_retry_at)
  WHERE status IN ('PENDING', 'RETRYING');

-- ---------------------------------------------------------------------------
-- 5. processed_events (Idempotency guard)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit.processed_events (
  event_id     TEXT PRIMARY KEY,
  event_type   TEXT NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_daily_metrics_updated_at ON audit.daily_metrics;
CREATE TRIGGER trg_daily_metrics_updated_at
  BEFORE UPDATE ON audit.daily_metrics
  FOR EACH ROW EXECUTE FUNCTION audit.set_updated_at();

DROP TRIGGER IF EXISTS trg_vehicle_rollups_updated_at ON audit.vehicle_metric_rollups;
CREATE TRIGGER trg_vehicle_rollups_updated_at
  BEFORE UPDATE ON audit.vehicle_metric_rollups
  FOR EACH ROW EXECUTE FUNCTION audit.set_updated_at();

DROP TRIGGER IF EXISTS trg_notification_queue_updated_at ON audit.notification_queue;
CREATE TRIGGER trg_notification_queue_updated_at
  BEFORE UPDATE ON audit.notification_queue
  FOR EACH ROW EXECUTE FUNCTION audit.set_updated_at();
