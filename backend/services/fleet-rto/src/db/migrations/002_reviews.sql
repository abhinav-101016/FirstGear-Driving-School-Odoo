-- FirstGear Driving School - Post-Test Verified Learner Reviews
-- Isolated PostgreSQL schema: fleet

CREATE TABLE IF NOT EXISTS fleet.reviews (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id       UUID REFERENCES fleet.rto_applications(id) ON DELETE SET NULL,
  learner_id           TEXT NOT NULL,
  learner_name         TEXT NOT NULL,
  course_type          TEXT NOT NULL,
  rating               INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment              TEXT,
  submitted_by_user_id TEXT NOT NULL,
  submitted_by_role    TEXT NOT NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_reviews_learner_course UNIQUE (learner_id, course_type)
);

CREATE INDEX IF NOT EXISTS idx_fleet_reviews_created ON fleet.reviews (created_at DESC);

DROP TRIGGER IF EXISTS trg_fleet_reviews_updated_at ON fleet.reviews;
CREATE TRIGGER trg_fleet_reviews_updated_at
  BEFORE UPDATE ON fleet.reviews
  FOR EACH ROW EXECUTE FUNCTION fleet.set_updated_at();
