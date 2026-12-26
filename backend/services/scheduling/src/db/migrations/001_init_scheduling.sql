-- FirstGear Driving School - Scheduling Microservice Schema
-- Isolated PostgreSQL schema: scheduling
-- Hard guarantees:
--   1. Operating hours 06:00 - 20:00 enforced by CHECK constraints (360..1200 minutes)
--   2. Partial UNIQUE indexes prevent exact duplicate (instructor/vehicle/learner, date, start_time)
--   3. GiST EXCLUSION constraints prevent overlapping time ranges (e.g. 45-min car vs 30-min scooter vs 60-min refresher)
--   4. Non-negative remaining_lessons quota CHECK constraint
--   5. Transactional outbox for guaranteed async event delivery when Redis is down

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE SCHEMA IF NOT EXISTS scheduling;
SET search_path TO scheduling, public;

-- Helper trigger for automatic updated_at timestamps
CREATE OR REPLACE FUNCTION scheduling.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------------
-- 1. instructor_shifts (Local read-model owned by scheduling schema)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS scheduling.instructor_shifts (
  instructor_id          TEXT PRIMARY KEY,
  instructor_name        TEXT NOT NULL,
  phone                  TEXT,
  gender                 TEXT NOT NULL CHECK (gender IN ('MALE', 'FEMALE', 'OTHER')),
  vehicle_specialization TEXT NOT NULL CHECK (vehicle_specialization IN ('CAR', 'SCOOTER', 'BOTH')),
  shift_type             TEXT NOT NULL CHECK (shift_type IN ('MORNING', 'EVENING', 'FULL')),
  shift_start            TIME NOT NULL,
  shift_end              TIME NOT NULL,
  shift_start_minute     INTEGER NOT NULL CHECK (shift_start_minute >= 360 AND shift_start_minute < 1200),
  shift_end_minute       INTEGER NOT NULL CHECK (shift_end_minute > 360 AND shift_end_minute <= 1200),
  home_pickup_capable    BOOLEAN NOT NULL DEFAULT TRUE,
  is_active              BOOLEAN NOT NULL DEFAULT TRUE,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (shift_end_minute > shift_start_minute)
);

-- ---------------------------------------------------------------------------
-- 2. vehicles (Local read-model synced via Fleet events; no cross-schema query)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS scheduling.vehicles (
  vehicle_id       TEXT PRIMARY KEY,
  registration_no  TEXT NOT NULL UNIQUE,
  label            TEXT NOT NULL,
  vehicle_type     TEXT NOT NULL CHECK (vehicle_type IN ('CAR', 'SCOOTER')),
  transmission     TEXT NOT NULL DEFAULT 'MANUAL' CHECK (transmission IN ('MANUAL', 'AUTOMATIC')),
  dual_control     BOOLEAN NOT NULL DEFAULT TRUE,
  status           TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (status IN ('AVAILABLE', 'MAINTENANCE', 'BREAKDOWN', 'RETIRED')),
  is_active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 3. enrollments
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS scheduling.enrollments (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  learner_id               TEXT NOT NULL,
  learner_name             TEXT NOT NULL,
  course_type              TEXT NOT NULL CHECK (course_type IN ('TWO_WHEELER', 'CAR_LEARNER', 'CAR_PLUS_LICENCE', 'REFRESHER')),
  vehicle_type             TEXT NOT NULL CHECK (vehicle_type IN ('CAR', 'SCOOTER')),
  total_lessons            INTEGER NOT NULL CHECK (total_lessons > 0 AND total_lessons <= 60),
  completed_lessons        INTEGER NOT NULL DEFAULT 0 CHECK (completed_lessons >= 0),
  remaining_lessons        INTEGER NOT NULL CHECK (remaining_lessons >= 0),
  theory_sessions_total    INTEGER NOT NULL DEFAULT 0 CHECK (theory_sessions_total >= 0),
  theory_sessions_done     INTEGER NOT NULL DEFAULT 0 CHECK (theory_sessions_done >= 0),
  simulator_sessions_total INTEGER NOT NULL DEFAULT 0 CHECK (simulator_sessions_total >= 0),
  simulator_sessions_done  INTEGER NOT NULL DEFAULT 0 CHECK (simulator_sessions_done >= 0),
  primary_instructor_id    TEXT NOT NULL REFERENCES scheduling.instructor_shifts(instructor_id),
  primary_vehicle_id       TEXT NOT NULL REFERENCES scheduling.vehicles(vehicle_id),
  pickup_required          BOOLEAN NOT NULL DEFAULT FALSE,
  pickup_address           TEXT,
  prefer_female_instructor BOOLEAN NOT NULL DEFAULT FALSE,
  start_date               DATE NOT NULL,
  end_date                 DATE NOT NULL,
  preferred_start_time     TIME NOT NULL,
  status                   TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'COMPLETED', 'CANCELLED', 'PAUSED')),
  created_by               TEXT,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_date >= start_date),
  CHECK (completed_lessons + remaining_lessons <= total_lessons)
);

CREATE INDEX IF NOT EXISTS idx_enrollments_learner_id ON scheduling.enrollments (learner_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_primary_instructor ON scheduling.enrollments (primary_instructor_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_status ON scheduling.enrollments (status);

-- ---------------------------------------------------------------------------
-- 4. lesson_slots
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS scheduling.lesson_slots (
  id                           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enrollment_id                UUID REFERENCES scheduling.enrollments(id) ON DELETE SET NULL,
  learner_id                   TEXT NOT NULL,
  learner_name                 TEXT NOT NULL,
  instructor_id                TEXT NOT NULL REFERENCES scheduling.instructor_shifts(instructor_id),
  vehicle_id                   TEXT NOT NULL REFERENCES scheduling.vehicles(vehicle_id),
  slot_type                    TEXT NOT NULL CHECK (slot_type IN ('COURSE', 'EXTRA', 'TRIAL', 'REFRESHER')),
  vehicle_type                 TEXT NOT NULL CHECK (vehicle_type IN ('CAR', 'SCOOTER')),
  slot_date                    DATE NOT NULL,
  start_time                   TIME NOT NULL,
  end_time                     TIME NOT NULL,
  start_minute                 INTEGER NOT NULL CHECK (start_minute >= 360 AND start_minute < 1200),
  end_minute                   INTEGER NOT NULL CHECK (end_minute > 360 AND end_minute <= 1200),
  duration_minutes             INTEGER NOT NULL CHECK (duration_minutes IN (30, 45, 60)),
  lesson_number                INTEGER,
  status                       TEXT NOT NULL DEFAULT 'SCHEDULED' CHECK (
                                 status IN ('SCHEDULED', 'COMPLETED', 'CANCELLED', 'LATE_CANCEL', 'NEEDS_SUBSTITUTE', 'RESCHEDULED', 'NO_SHOW')
                               ),
  pickup_required              BOOLEAN NOT NULL DEFAULT FALSE,
  pickup_address               TEXT,
  notes                        TEXT,
  price_inr                    NUMERIC(10, 2) NOT NULL DEFAULT 0,
  quota_deducted               BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at                 TIMESTAMPTZ,
  cancelled_at                 TIMESTAMPTZ,
  cancellation_reason          TEXT,
  reassigned_from_instructor_id TEXT,
  reassigned_from_vehicle_id    TEXT,
  rescheduled_from_slot_id     UUID REFERENCES scheduling.lesson_slots(id) ON DELETE SET NULL,
  created_by                   TEXT,
  created_at                   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_minute = start_minute + duration_minutes)
);

-- Hard double-booking prevention: exact start_time partial UNIQUE indexes
CREATE UNIQUE INDEX IF NOT EXISTS uq_lesson_slots_instructor_active
  ON scheduling.lesson_slots (instructor_id, slot_date, start_time)
  WHERE status IN ('SCHEDULED', 'NEEDS_SUBSTITUTE');

CREATE UNIQUE INDEX IF NOT EXISTS uq_lesson_slots_vehicle_active
  ON scheduling.lesson_slots (vehicle_id, slot_date, start_time)
  WHERE status IN ('SCHEDULED', 'NEEDS_SUBSTITUTE');

CREATE UNIQUE INDEX IF NOT EXISTS uq_lesson_slots_learner_active
  ON scheduling.lesson_slots (learner_id, slot_date, start_time)
  WHERE status IN ('SCHEDULED', 'NEEDS_SUBSTITUTE');

-- Hard double-booking prevention: overlapping duration interval exclusion constraints
-- Prevents a 45-min car slot (07:00-07:45) colliding with a 30-min or 60-min slot at 07:30!
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'excl_lesson_slots_instructor_overlap'
  ) THEN
    ALTER TABLE scheduling.lesson_slots
      ADD CONSTRAINT excl_lesson_slots_instructor_overlap
      EXCLUDE USING gist (
        instructor_id WITH =,
        slot_date WITH =,
        int4range(start_minute, end_minute, '[)') WITH &&
      ) WHERE (status IN ('SCHEDULED', 'NEEDS_SUBSTITUTE'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'excl_lesson_slots_vehicle_overlap'
  ) THEN
    ALTER TABLE scheduling.lesson_slots
      ADD CONSTRAINT excl_lesson_slots_vehicle_overlap
      EXCLUDE USING gist (
        vehicle_id WITH =,
        slot_date WITH =,
        int4range(start_minute, end_minute, '[)') WITH &&
      ) WHERE (status IN ('SCHEDULED', 'NEEDS_SUBSTITUTE'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'excl_lesson_slots_learner_overlap'
  ) THEN
    ALTER TABLE scheduling.lesson_slots
      ADD CONSTRAINT excl_lesson_slots_learner_overlap
      EXCLUDE USING gist (
        learner_id WITH =,
        slot_date WITH =,
        int4range(start_minute, end_minute, '[)') WITH &&
      ) WHERE (status IN ('SCHEDULED', 'NEEDS_SUBSTITUTE'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_lesson_slots_date_status ON scheduling.lesson_slots (slot_date, status);
CREATE INDEX IF NOT EXISTS idx_lesson_slots_learner_date ON scheduling.lesson_slots (learner_id, slot_date);
CREATE INDEX IF NOT EXISTS idx_lesson_slots_enrollment ON scheduling.lesson_slots (enrollment_id);
CREATE INDEX IF NOT EXISTS idx_lesson_slots_vehicle_date ON scheduling.lesson_slots (vehicle_id, slot_date);

-- ---------------------------------------------------------------------------
-- 5. slot_audit_trail (local exception & state transition history)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS scheduling.slot_audit_trail (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slot_id     UUID NOT NULL REFERENCES scheduling.lesson_slots(id) ON DELETE CASCADE,
  action      TEXT NOT NULL,
  actor_id    TEXT,
  actor_role  TEXT,
  from_state  JSONB,
  to_state    JSONB,
  reason      TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_slot_audit_slot_id ON scheduling.slot_audit_trail (slot_id);

-- ---------------------------------------------------------------------------
-- 6. outbox_events (transactional outbox for guaranteed async event emission)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS scheduling.outbox_events (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type     TEXT NOT NULL,
  aggregate_type TEXT NOT NULL,
  aggregate_id   TEXT NOT NULL,
  payload        JSONB NOT NULL,
  status         TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PUBLISHED', 'FAILED')),
  attempts       INTEGER NOT NULL DEFAULT 0,
  last_error     TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  published_at   TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_outbox_events_status ON scheduling.outbox_events (status, created_at);

-- ---------------------------------------------------------------------------
-- 7. processed_events (idempotent consumer tracking)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS scheduling.processed_events (
  event_id     TEXT PRIMARY KEY,
  event_type   TEXT NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Attach updated_at triggers idempotently
DROP TRIGGER IF EXISTS trg_instructor_shifts_updated_at ON scheduling.instructor_shifts;
CREATE TRIGGER trg_instructor_shifts_updated_at
  BEFORE UPDATE ON scheduling.instructor_shifts
  FOR EACH ROW EXECUTE FUNCTION scheduling.set_updated_at();

DROP TRIGGER IF EXISTS trg_vehicles_updated_at ON scheduling.vehicles;
CREATE TRIGGER trg_vehicles_updated_at
  BEFORE UPDATE ON scheduling.vehicles
  FOR EACH ROW EXECUTE FUNCTION scheduling.set_updated_at();

DROP TRIGGER IF EXISTS trg_enrollments_updated_at ON scheduling.enrollments;
CREATE TRIGGER trg_enrollments_updated_at
  BEFORE UPDATE ON scheduling.enrollments
  FOR EACH ROW EXECUTE FUNCTION scheduling.set_updated_at();

DROP TRIGGER IF EXISTS trg_lesson_slots_updated_at ON scheduling.lesson_slots;
CREATE TRIGGER trg_lesson_slots_updated_at
  BEFORE UPDATE ON scheduling.lesson_slots
  FOR EACH ROW EXECUTE FUNCTION scheduling.set_updated_at();
