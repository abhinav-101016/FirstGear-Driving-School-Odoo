-- FirstGear Driving School - Normalized Vehicle Documents & Traffic Fines
-- Matches auth.user_documents format (no BullMQ/queue required; expiry alerts queried live from expiry_date)

CREATE TABLE IF NOT EXISTS fleet.vehicle_documents (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id      TEXT NOT NULL REFERENCES fleet.vehicles(vehicle_id) ON DELETE CASCADE,
  doc_type        TEXT NOT NULL CHECK (doc_type IN ('RC', 'INSURANCE', 'PUC', 'FITNESS', 'DUAL_CONTROL_PERMIT')),
  doc_number      TEXT,
  issue_date      DATE,
  expiry_date     DATE,
  file_name       TEXT NOT NULL,
  mime_type       TEXT NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 5242880),
  storage_path    TEXT NOT NULL,
  checksum_sha256 TEXT NOT NULL,
  verified        BOOLEAN NOT NULL DEFAULT FALSE,
  verified_by     TEXT,
  verified_at     TIMESTAMPTZ,
  uploaded_by     TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT vehicle_documents_unique_type UNIQUE (vehicle_id, doc_type),
  CONSTRAINT vehicle_documents_dates_valid CHECK (expiry_date IS NULL OR issue_date IS NULL OR expiry_date >= issue_date)
);

CREATE INDEX IF NOT EXISTS idx_vehicle_documents_vehicle ON fleet.vehicle_documents (vehicle_id);
CREATE INDEX IF NOT EXISTS idx_vehicle_documents_expiry ON fleet.vehicle_documents (expiry_date) WHERE expiry_date IS NOT NULL;

DROP TRIGGER IF EXISTS trg_vehicle_documents_updated_at ON fleet.vehicle_documents;
CREATE TRIGGER trg_vehicle_documents_updated_at
  BEFORE UPDATE ON fleet.vehicle_documents
  FOR EACH ROW EXECUTE FUNCTION fleet.set_updated_at();

-- Separate normalized traffic_fines table for challan tracking & attribution
CREATE TABLE IF NOT EXISTS fleet.traffic_fines (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id               TEXT NOT NULL REFERENCES fleet.vehicles(vehicle_id) ON DELETE CASCADE,
  challan_number           TEXT NOT NULL UNIQUE,
  violation_timestamp      TIMESTAMPTZ NOT NULL,
  amount_inr               NUMERIC(12, 2) NOT NULL CHECK (amount_inr >= 0),
  attributed_instructor_id TEXT,
  attributed_learner_id    TEXT,
  payment_status           TEXT NOT NULL DEFAULT 'UNPAID' CHECK (payment_status IN ('UNPAID', 'PAID')),
  notes                    TEXT,
  created_by               TEXT,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_traffic_fines_vehicle ON fleet.traffic_fines (vehicle_id, violation_timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_traffic_fines_status ON fleet.traffic_fines (payment_status);

DROP TRIGGER IF EXISTS trg_traffic_fines_updated_at ON fleet.traffic_fines;
CREATE TRIGGER trg_traffic_fines_updated_at
  BEFORE UPDATE ON fleet.traffic_fines
  FOR EACH ROW EXECUTE FUNCTION fleet.set_updated_at();
