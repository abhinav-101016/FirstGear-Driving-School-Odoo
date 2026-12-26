-- FirstGear Driving School - Dedicated Notifications Microservice Schema
-- Isolated PostgreSQL schema: notifications
-- Supports multi-channel delivery (SMS/EMAIL/WHATSAPP/IN_APP), templates,
-- user preferences, scheduled reminders, attempt history, and dead-letter queue.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE SCHEMA IF NOT EXISTS notifications;
SET search_path TO notifications, public;

CREATE OR REPLACE FUNCTION notifications.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------------
-- 1. notification_templates (Editable message templates stored in DB)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notifications.notification_templates (
  template_code  TEXT PRIMARY KEY,
  channel        TEXT NOT NULL CHECK (channel IN ('SMS', 'EMAIL', 'WHATSAPP', 'IN_APP')),
  subject        TEXT,
  body_template  TEXT NOT NULL,
  variables      TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 2. notification_preferences (Per-user opt-in/out & quiet hours)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notifications.notification_preferences (
  recipient_id      TEXT PRIMARY KEY,
  contact_phone     TEXT,
  contact_email     TEXT,
  sms_opt_in        BOOLEAN NOT NULL DEFAULT TRUE,
  email_opt_in      BOOLEAN NOT NULL DEFAULT TRUE,
  whatsapp_opt_in   BOOLEAN NOT NULL DEFAULT TRUE,
  in_app_opt_in     BOOLEAN NOT NULL DEFAULT TRUE,
  quiet_hours_start TIME,
  quiet_hours_end   TIME,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 3. notifications (Primary delivery queue & in-app inbox)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notifications.notifications (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id            TEXT,
  idempotency_key     TEXT UNIQUE,
  channel             TEXT NOT NULL CHECK (channel IN ('SMS', 'EMAIL', 'WHATSAPP', 'IN_APP')),
  priority            TEXT NOT NULL DEFAULT 'NORMAL' CHECK (priority IN ('HIGH', 'NORMAL', 'LOW')),
  recipient_id        TEXT,
  recipient_role      TEXT,
  recipient_contact   TEXT NOT NULL,
  template_code       TEXT,
  subject             TEXT,
  body                TEXT NOT NULL,
  payload             JSONB NOT NULL DEFAULT '{}'::jsonb,
  status              TEXT NOT NULL DEFAULT 'PENDING' CHECK (
                        status IN ('PENDING', 'PROCESSING', 'SENT', 'RETRYING', 'FAILED', 'DEAD_LETTER', 'READ')
                      ),
  attempts            INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts        INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts >= 1),
  next_retry_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  provider_name       TEXT,
  provider_message_id TEXT,
  last_error          TEXT,
  sent_at             TIMESTAMPTZ,
  read_at             TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notif_poll
  ON notifications.notifications (priority, next_retry_at)
  WHERE status IN ('PENDING', 'RETRYING');
CREATE INDEX IF NOT EXISTS idx_notif_recipient_inbox
  ON notifications.notifications (recipient_id, channel, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notif_status ON notifications.notifications (status);

-- ---------------------------------------------------------------------------
-- 4. delivery_attempts (Append-only provider attempt & latency audit trail)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notifications.delivery_attempts (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id   UUID NOT NULL REFERENCES notifications.notifications(id) ON DELETE CASCADE,
  attempt_number    INTEGER NOT NULL,
  channel           TEXT NOT NULL,
  provider_name     TEXT NOT NULL,
  status            TEXT NOT NULL CHECK (status IN ('SUCCESS', 'FAILURE')),
  provider_response JSONB,
  error_message     TEXT,
  latency_ms        INTEGER NOT NULL DEFAULT 0,
  attempted_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_delivery_attempts_notif
  ON notifications.delivery_attempts (notification_id, attempted_at DESC);

-- ---------------------------------------------------------------------------
-- 5. scheduled_reminders (Day-before lessons, RTO 30d/6m, insurance/service)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notifications.scheduled_reminders (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reminder_type     TEXT NOT NULL,
  reference_id      TEXT,
  recipient_id      TEXT,
  recipient_contact TEXT NOT NULL,
  channel           TEXT NOT NULL CHECK (channel IN ('SMS', 'EMAIL', 'WHATSAPP', 'IN_APP')),
  template_code     TEXT,
  subject           TEXT,
  body              TEXT NOT NULL,
  payload           JSONB NOT NULL DEFAULT '{}'::jsonb,
  send_at           TIMESTAMPTZ NOT NULL,
  status            TEXT NOT NULL DEFAULT 'SCHEDULED' CHECK (status IN ('SCHEDULED', 'DISPATCHED', 'CANCELLED')),
  dispatched_at     TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reminders_due
  ON notifications.scheduled_reminders (send_at)
  WHERE status = 'SCHEDULED';

-- ---------------------------------------------------------------------------
-- 6. processed_events (Idempotency guard)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notifications.processed_events (
  event_id     TEXT PRIMARY KEY,
  event_type   TEXT NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_notif_templates_updated_at ON notifications.notification_templates;
CREATE TRIGGER trg_notif_templates_updated_at
  BEFORE UPDATE ON notifications.notification_templates
  FOR EACH ROW EXECUTE FUNCTION notifications.set_updated_at();

DROP TRIGGER IF EXISTS trg_notif_prefs_updated_at ON notifications.notification_preferences;
CREATE TRIGGER trg_notif_prefs_updated_at
  BEFORE UPDATE ON notifications.notification_preferences
  FOR EACH ROW EXECUTE FUNCTION notifications.set_updated_at();

DROP TRIGGER IF EXISTS trg_notif_updated_at ON notifications.notifications;
CREATE TRIGGER trg_notif_updated_at
  BEFORE UPDATE ON notifications.notifications
  FOR EACH ROW EXECUTE FUNCTION notifications.set_updated_at();
