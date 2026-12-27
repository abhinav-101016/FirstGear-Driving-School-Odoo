-- FirstGear Driving School - BookMyShow-style Temporary Slot Hold Locks
-- Prevents concurrent learners from booking the same instructor+vehicle while checking out.

CREATE TABLE IF NOT EXISTS scheduling.slot_holds (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  learner_id            TEXT NOT NULL,
  held_by_user_id       TEXT NOT NULL,
  instructor_id         TEXT NOT NULL REFERENCES scheduling.instructor_shifts(instructor_id),
  vehicle_id            TEXT NOT NULL REFERENCES scheduling.vehicles(vehicle_id),
  vehicle_type          TEXT NOT NULL CHECK (vehicle_type IN ('CAR', 'SCOOTER')),
  course_type           TEXT NOT NULL CHECK (course_type IN ('TWO_WHEELER', 'CAR_LEARNER', 'CAR_PLUS_LICENCE', 'REFRESHER')),
  start_date            DATE NOT NULL,
  end_date              DATE NOT NULL,
  hold_dates            DATE[] NOT NULL,
  start_time            TIME NOT NULL,
  end_time              TIME NOT NULL,
  start_minute          INTEGER NOT NULL CHECK (start_minute >= 360 AND start_minute < 1200),
  end_minute            INTEGER NOT NULL CHECK (end_minute > 360 AND end_minute <= 1200),
  status                TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'CONVERTED', 'RELEASED', 'EXPIRED')),
  expires_at            TIMESTAMPTZ NOT NULL,
  converted_enrollment_id UUID REFERENCES scheduling.enrollments(id) ON DELETE SET NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_date >= start_date),
  CHECK (end_minute > start_minute)
);

CREATE INDEX IF NOT EXISTS idx_slot_holds_active_expiry
  ON scheduling.slot_holds (status, expires_at)
  WHERE status = 'ACTIVE';

CREATE INDEX IF NOT EXISTS idx_slot_holds_instructor_active
  ON scheduling.slot_holds (instructor_id, status, expires_at)
  WHERE status = 'ACTIVE';

CREATE INDEX IF NOT EXISTS idx_slot_holds_vehicle_active
  ON scheduling.slot_holds (vehicle_id, status, expires_at)
  WHERE status = 'ACTIVE';

CREATE INDEX IF NOT EXISTS idx_slot_holds_dates_gin
  ON scheduling.slot_holds USING gin (hold_dates)
  WHERE status = 'ACTIVE';

CREATE INDEX IF NOT EXISTS idx_slot_holds_learner
  ON scheduling.slot_holds (learner_id, status);

DROP TRIGGER IF EXISTS trg_slot_holds_updated_at ON scheduling.slot_holds;
CREATE TRIGGER trg_slot_holds_updated_at
  BEFORE UPDATE ON scheduling.slot_holds
  FOR EACH ROW EXECUTE FUNCTION scheduling.set_updated_at();
