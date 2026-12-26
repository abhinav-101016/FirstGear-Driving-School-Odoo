-- FirstGear Driving School - Fleet, Progress, Mock Tests & RTO Pipeline Schema
-- Isolated PostgreSQL schema: fleet
-- Zero cross-schema queries; communicates with Scheduling via events/HTTP.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE SCHEMA IF NOT EXISTS fleet;
SET search_path TO fleet, public;

CREATE OR REPLACE FUNCTION fleet.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------------
-- 1. vehicles (12 dual-control cars + 6 scooters)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS fleet.vehicles (
  vehicle_id            TEXT PRIMARY KEY,
  registration_no       TEXT NOT NULL UNIQUE,
  label                 TEXT NOT NULL,
  vehicle_type          TEXT NOT NULL CHECK (vehicle_type IN ('CAR', 'SCOOTER')),
  make_model            TEXT,
  transmission          TEXT NOT NULL DEFAULT 'MANUAL' CHECK (transmission IN ('MANUAL', 'AUTOMATIC')),
  dual_control          BOOLEAN NOT NULL DEFAULT TRUE,
  status                TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (status IN ('AVAILABLE', 'MAINTENANCE', 'BREAKDOWN', 'RETIRED')),
  insurance_policy_no   TEXT,
  insurance_expiry_date DATE,
  puc_expiry_date       DATE,
  fitness_expiry_date   DATE,
  last_service_date     DATE,
  next_service_due_date DATE,
  odometer_km           INTEGER NOT NULL DEFAULT 0 CHECK (odometer_km >= 0),
  next_service_due_km   INTEGER,
  breakdown_count       INTEGER NOT NULL DEFAULT 0 CHECK (breakdown_count >= 0),
  is_active             BOOLEAN NOT NULL DEFAULT TRUE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 2. vehicle_logs (Fuel, Service, Repair, Breakdown, Insurance, Fines)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS fleet.vehicle_logs (
  id                         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id                 TEXT NOT NULL REFERENCES fleet.vehicles(vehicle_id) ON DELETE CASCADE,
  log_type                   TEXT NOT NULL CHECK (log_type IN ('FUEL', 'SERVICE', 'REPAIR', 'BREAKDOWN', 'INSURANCE', 'FINE', 'INSPECTION')),
  log_date                   DATE NOT NULL,
  odometer_km                INTEGER CHECK (odometer_km IS NULL OR odometer_km >= 0),
  fuel_liters                NUMERIC(8, 2) CHECK (fuel_liters IS NULL OR fuel_liters >= 0),
  cost_inr                   NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (cost_inr >= 0),
  vendor_or_station          TEXT,
  description                TEXT,
  fine_timestamp             TIMESTAMPTZ,
  attributed_instructor_id   TEXT,
  attributed_instructor_name TEXT,
  attributed_learner_id      TEXT,
  attributed_learner_name    TEXT,
  created_by                 TEXT,
  created_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vehicle_logs_vehicle_date ON fleet.vehicle_logs (vehicle_id, log_date DESC);
CREATE INDEX IF NOT EXISTS idx_vehicle_logs_type ON fleet.vehicle_logs (log_type);

-- ---------------------------------------------------------------------------
-- 3. lesson_progress (Post-lesson mobile skill ratings & notes)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS fleet.lesson_progress (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slot_id          TEXT NOT NULL UNIQUE,
  learner_id       TEXT NOT NULL,
  learner_name     TEXT NOT NULL,
  instructor_id    TEXT NOT NULL,
  instructor_name  TEXT NOT NULL,
  lesson_date      DATE NOT NULL,
  lesson_number    INTEGER,
  skills           JSONB NOT NULL DEFAULT '[]'::jsonb,
  overall_rating   INTEGER NOT NULL CHECK (overall_rating BETWEEN 1 AND 5),
  notes            TEXT,
  next_focus_areas TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lesson_progress_learner ON fleet.lesson_progress (learner_id, lesson_date DESC);
CREATE INDEX IF NOT EXISTS idx_lesson_progress_instructor ON fleet.lesson_progress (instructor_id);

-- ---------------------------------------------------------------------------
-- 4. mock_test_questions (Road signs & traffic rules bank for LL exam prep)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS fleet.mock_test_questions (
  id             SERIAL PRIMARY KEY,
  category       TEXT NOT NULL CHECK (category IN ('ROAD_SIGNS', 'TRAFFIC_RULES', 'SAFETY', 'RTO_RULES')),
  question_text  TEXT NOT NULL,
  options        JSONB NOT NULL,
  correct_index  INTEGER NOT NULL CHECK (correct_index >= 0 AND correct_index <= 3),
  explanation    TEXT,
  is_active      BOOLEAN NOT NULL DEFAULT TRUE
);

-- ---------------------------------------------------------------------------
-- 5. mock_tests (Learner mock test attempts & scores)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS fleet.mock_tests (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  learner_id      TEXT NOT NULL,
  learner_name    TEXT NOT NULL,
  total_questions INTEGER NOT NULL CHECK (total_questions > 0),
  correct_answers INTEGER NOT NULL CHECK (correct_answers >= 0),
  score_percent   NUMERIC(5, 2) NOT NULL CHECK (score_percent >= 0 AND score_percent <= 100),
  passed          BOOLEAN NOT NULL,
  answers         JSONB NOT NULL DEFAULT '[]'::jsonb,
  taken_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mock_tests_learner ON fleet.mock_tests (learner_id, taken_at DESC);

-- ---------------------------------------------------------------------------
-- 6. rto_applications (Full lifecycle: DOCS -> LL -> 30d wait -> TEST -> DL)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS fleet.rto_applications (
  id                         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  learner_id                 TEXT NOT NULL UNIQUE,
  learner_name               TEXT NOT NULL,
  course_type                TEXT NOT NULL CHECK (course_type IN ('TWO_WHEELER', 'CAR_LEARNER', 'CAR_PLUS_LICENCE', 'REFRESHER')),
  vehicle_type               TEXT NOT NULL CHECK (vehicle_type IN ('CAR', 'SCOOTER')),
  stage                      TEXT NOT NULL DEFAULT 'DOCS_COLLECTED' CHECK (
                               stage IN ('DOCS_COLLECTED', 'LL_APPLIED', 'LL_ISSUED', 'WAITING_30_DAYS', 'TEST_BOOKED', 'TEST_PASSED', 'TEST_FAILED', 'DL_ISSUED')
                             ),
  docs_verified              BOOLEAN NOT NULL DEFAULT FALSE,
  ll_number                  TEXT,
  ll_issued_date             DATE,
  earliest_test_date         DATE,
  ll_expiry_date             DATE,
  test_date                  DATE,
  test_attempt_count         INTEGER NOT NULL DEFAULT 0 CHECK (test_attempt_count >= 0),
  practiced_vehicle_id       TEXT REFERENCES fleet.vehicles(vehicle_id) ON DELETE SET NULL,
  test_day_vehicle_id        TEXT REFERENCES fleet.vehicles(vehicle_id) ON DELETE SET NULL,
  test_result                TEXT NOT NULL DEFAULT 'PENDING' CHECK (test_result IN ('PENDING', 'PASS', 'FAIL')),
  fail_reason                TEXT,
  dl_number                  TEXT,
  dl_issued_date             DATE,
  review_requested           BOOLEAN NOT NULL DEFAULT FALSE,
  next_course_offered        TEXT,
  extra_lessons_recommended  INTEGER NOT NULL DEFAULT 0 CHECK (extra_lessons_recommended >= 0),
  notes                      TEXT,
  created_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rto_applications_stage ON fleet.rto_applications (stage);
CREATE INDEX IF NOT EXISTS idx_rto_applications_ll_expiry ON fleet.rto_applications (ll_expiry_date);

-- ---------------------------------------------------------------------------
-- 7. outbox_events & processed_events
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS fleet.outbox_events (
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

CREATE INDEX IF NOT EXISTS idx_fleet_outbox_status ON fleet.outbox_events (status, created_at);

CREATE TABLE IF NOT EXISTS fleet.processed_events (
  event_id     TEXT PRIMARY KEY,
  event_type   TEXT NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- updated_at triggers
DROP TRIGGER IF EXISTS trg_fleet_vehicles_updated_at ON fleet.vehicles;
CREATE TRIGGER trg_fleet_vehicles_updated_at
  BEFORE UPDATE ON fleet.vehicles
  FOR EACH ROW EXECUTE FUNCTION fleet.set_updated_at();

DROP TRIGGER IF EXISTS trg_fleet_progress_updated_at ON fleet.lesson_progress;
CREATE TRIGGER trg_fleet_progress_updated_at
  BEFORE UPDATE ON fleet.lesson_progress
  FOR EACH ROW EXECUTE FUNCTION fleet.set_updated_at();

DROP TRIGGER IF EXISTS trg_fleet_rto_updated_at ON fleet.rto_applications;
CREATE TRIGGER trg_fleet_rto_updated_at
  BEFORE UPDATE ON fleet.rto_applications
  FOR EACH ROW EXECUTE FUNCTION fleet.set_updated_at();
