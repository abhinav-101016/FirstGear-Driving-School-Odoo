-- FirstGear Driving School - Instructor-Designed Course Curriculum & Day-wise Locking
-- Isolated PostgreSQL schema: scheduling

CREATE TABLE IF NOT EXISTS scheduling.course_plans (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  instructor_id   TEXT NOT NULL,
  instructor_name TEXT,
  title           TEXT NOT NULL,
  description     TEXT,
  course_type     TEXT NOT NULL CHECK (course_type IN ('TWO_WHEELER', 'CAR_LEARNER', 'CAR_PLUS_LICENCE', 'REFRESHER')),
  vehicle_type    TEXT NOT NULL CHECK (vehicle_type IN ('CAR', 'SCOOTER')),
  total_days      INTEGER NOT NULL CHECK (total_days >= 1 AND total_days <= 30),
  status          TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_course_plans_status ON scheduling.course_plans (status);
CREATE INDEX IF NOT EXISTS idx_course_plans_instructor ON scheduling.course_plans (instructor_id);

CREATE TABLE IF NOT EXISTS scheduling.course_plan_days (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_plan_id   UUID NOT NULL REFERENCES scheduling.course_plans(id) ON DELETE CASCADE,
  day_number       INTEGER NOT NULL CHECK (day_number >= 1 AND day_number <= 30),
  title            TEXT NOT NULL,
  focus_skills     TEXT,
  description      TEXT,
  session_type     TEXT NOT NULL DEFAULT 'PRACTICAL' CHECK (session_type IN ('PRACTICAL', 'SIMULATOR', 'THEORY', 'MOCK_TEST', 'RTO_PREP')),
  duration_minutes INTEGER NOT NULL DEFAULT 45 CHECK (duration_minutes IN (30, 45, 60)),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (course_plan_id, day_number)
);

CREATE INDEX IF NOT EXISTS idx_course_plan_days_plan ON scheduling.course_plan_days (course_plan_id, day_number);

CREATE TABLE IF NOT EXISTS scheduling.course_enrollments (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_plan_id  UUID NOT NULL REFERENCES scheduling.course_plans(id) ON DELETE RESTRICT,
  learner_id      TEXT NOT NULL,
  learner_name    TEXT NOT NULL,
  instructor_id   TEXT,
  status          TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'COMPLETED', 'PAUSED')),
  started_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (course_plan_id, learner_id)
);

CREATE INDEX IF NOT EXISTS idx_course_enrollments_learner ON scheduling.course_enrollments (learner_id);
CREATE INDEX IF NOT EXISTS idx_course_enrollments_plan ON scheduling.course_enrollments (course_plan_id);

CREATE TABLE IF NOT EXISTS scheduling.learner_day_progress (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_enrollment_id UUID NOT NULL REFERENCES scheduling.course_enrollments(id) ON DELETE CASCADE,
  course_plan_id       UUID NOT NULL REFERENCES scheduling.course_plans(id) ON DELETE CASCADE,
  learner_id           TEXT NOT NULL,
  day_number           INTEGER NOT NULL CHECK (day_number >= 1 AND day_number <= 30),
  status               TEXT NOT NULL DEFAULT 'LOCKED' CHECK (status IN ('LOCKED', 'UNLOCKED', 'COMPLETED')),
  instructor_notes     TEXT,
  unlocked_at          TIMESTAMPTZ,
  unlocked_by          TEXT,
  completed_at         TIMESTAMPTZ,
  completed_by         TEXT,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (course_enrollment_id, day_number)
);

CREATE INDEX IF NOT EXISTS idx_learner_day_progress_enroll ON scheduling.learner_day_progress (course_enrollment_id, day_number);
CREATE INDEX IF NOT EXISTS idx_learner_day_progress_learner ON scheduling.learner_day_progress (learner_id);

-- updated_at triggers
DROP TRIGGER IF EXISTS trg_course_plans_updated_at ON scheduling.course_plans;
CREATE TRIGGER trg_course_plans_updated_at
  BEFORE UPDATE ON scheduling.course_plans
  FOR EACH ROW EXECUTE FUNCTION scheduling.set_updated_at();

DROP TRIGGER IF EXISTS trg_course_plan_days_updated_at ON scheduling.course_plan_days;
CREATE TRIGGER trg_course_plan_days_updated_at
  BEFORE UPDATE ON scheduling.course_plan_days
  FOR EACH ROW EXECUTE FUNCTION scheduling.set_updated_at();

DROP TRIGGER IF EXISTS trg_course_enrollments_updated_at ON scheduling.course_enrollments;
CREATE TRIGGER trg_course_enrollments_updated_at
  BEFORE UPDATE ON scheduling.course_enrollments
  FOR EACH ROW EXECUTE FUNCTION scheduling.set_updated_at();

DROP TRIGGER IF EXISTS trg_learner_day_progress_updated_at ON scheduling.learner_day_progress;
CREATE TRIGGER trg_learner_day_progress_updated_at
  BEFORE UPDATE ON scheduling.learner_day_progress
  FOR EACH ROW EXECUTE FUNCTION scheduling.set_updated_at();
