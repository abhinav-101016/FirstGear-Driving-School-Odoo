-- =============================================================================
-- FirstGear Driving School - Onboarding & CRM Microservice
-- Isolated PostgreSQL Schema: `onboarding`
-- NOTE: No cross-schema foreign keys. References to `auth.users` are logical UUIDs.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE SCHEMA IF NOT EXISTS onboarding;

-- Auto-update trigger for updated_at columns
CREATE OR REPLACE FUNCTION onboarding.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Sequence for human-friendly learner codes (e.g. FG-2026-0001)
CREATE SEQUENCE IF NOT EXISTS onboarding.learner_code_seq START 1;

-- 1. Instructor Evaluations (Field Staff PASS/FAIL skill tests)
CREATE TABLE IF NOT EXISTS onboarding.instructor_evaluations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  candidate_name VARCHAR(150) NOT NULL,
  candidate_phone VARCHAR(20) NOT NULL,
  candidate_email VARCHAR(150) NOT NULL,
  vehicle_specialization VARCHAR(20) NOT NULL
    CHECK (vehicle_specialization IN ('CAR', 'SCOOTER', 'BOTH')),
  driving_skill_score INT NOT NULL CHECK (driving_skill_score BETWEEN 0 AND 100),
  teaching_skill_score INT NOT NULL CHECK (teaching_skill_score BETWEEN 0 AND 100),
  traffic_rules_score INT NOT NULL CHECK (traffic_rules_score BETWEEN 0 AND 100),
  overall_score NUMERIC(5,2) NOT NULL CHECK (overall_score BETWEEN 0 AND 100),
  result VARCHAR(10) NOT NULL CHECK (result IN ('PASS', 'FAIL')),
  remarks TEXT,
  evaluated_by UUID NOT NULL,
  provisioned_user_id UUID,
  credential_event_emitted BOOLEAN NOT NULL DEFAULT FALSE,
  evaluated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_instructor_evals_result
  ON onboarding.instructor_evaluations (result, evaluated_at DESC);
CREATE INDEX IF NOT EXISTS idx_instructor_evals_email
  ON onboarding.instructor_evaluations (LOWER(candidate_email));

-- 2. Instructor Profiles (Self-service completion after PASS & first login)
CREATE TABLE IF NOT EXISTS onboarding.instructor_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE NOT NULL,
  evaluation_id UUID REFERENCES onboarding.instructor_evaluations(id) ON DELETE SET NULL,
  full_name VARCHAR(150) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  email VARCHAR(150) NOT NULL,
  gender VARCHAR(20)
    CHECK (gender IN ('MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY')),
  date_of_birth DATE,
  address TEXT,
  emergency_contact VARCHAR(20),
  licence_number VARCHAR(60),
  licence_expiry DATE,
  experience_years INT NOT NULL DEFAULT 0 CHECK (experience_years >= 0),
  shift VARCHAR(20) CHECK (shift IN ('MORNING', 'EVENING', 'BOTH')),
  vehicle_specialization VARCHAR(20) NOT NULL
    CHECK (vehicle_specialization IN ('CAR', 'SCOOTER', 'BOTH')),
  profile_complete BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(25) NOT NULL DEFAULT 'PENDING_PROFILE'
    CHECK (status IN ('PENDING_PROFILE', 'ACTIVE', 'ON_LEAVE', 'INACTIVE')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_instructor_profiles_updated_at ON onboarding.instructor_profiles;
CREATE TRIGGER trg_instructor_profiles_updated_at
  BEFORE UPDATE ON onboarding.instructor_profiles
  FOR EACH ROW EXECUTE FUNCTION onboarding.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_instructor_profiles_shift_spec
  ON onboarding.instructor_profiles (shift, vehicle_specialization, status);

-- 3. Parent Profiles (Mandatory for Track B PARENT_CHILD billing ownership)
CREATE TABLE IF NOT EXISTS onboarding.parent_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE,
  full_name VARCHAR(150) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  email VARCHAR(150),
  relationship VARCHAR(40) NOT NULL DEFAULT 'PARENT',
  billing_address TEXT NOT NULL,
  city VARCHAR(80) NOT NULL DEFAULT 'Pune',
  pincode VARCHAR(12),
  gst_number VARCHAR(20),
  preferred_payment_mode VARCHAR(20)
    CHECK (preferred_payment_mode IN ('CASH', 'CARD', 'UPI')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_parent_profiles_updated_at ON onboarding.parent_profiles;
CREATE TRIGGER trg_parent_profiles_updated_at
  BEFORE UPDATE ON onboarding.parent_profiles
  FOR EACH ROW EXECUTE FUNCTION onboarding.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_parent_profiles_phone
  ON onboarding.parent_profiles (phone);

-- 4. Omnichannel Leads (Phone, Walk-in, WhatsApp, Trial enquiries)
CREATE TABLE IF NOT EXISTS onboarding.leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name VARCHAR(150) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  email VARCHAR(150),
  source VARCHAR(30) NOT NULL
    CHECK (source IN ('PHONE', 'WALK_IN', 'WHATSAPP', 'WEBSITE', 'REFERRAL')),
  vehicle_type VARCHAR(20) NOT NULL
    CHECK (vehicle_type IN ('CAR', 'SCOOTER', 'BOTH')),
  interested_course VARCHAR(40)
    CHECK (interested_course IN ('TWO_WHEELER', 'CAR_LEARNER', 'CAR_PLUS_LICENCE', 'REFRESHER')),
  has_learners_licence BOOLEAN NOT NULL DEFAULT FALSE,
  ll_number VARCHAR(50),
  pickup_required BOOLEAN NOT NULL DEFAULT FALSE,
  pickup_address TEXT,
  preferred_time_slot VARCHAR(60),
  female_instructor_pref BOOLEAN NOT NULL DEFAULT FALSE,
  wants_trial BOOLEAN NOT NULL DEFAULT FALSE,
  trial_date DATE,
  trial_time TIME,
  trial_status VARCHAR(30) NOT NULL DEFAULT 'NOT_REQUESTED'
    CHECK (trial_status IN ('NOT_REQUESTED', 'SCHEDULED', 'COMPLETED', 'NO_SHOW', 'CANCELLED')),
  trial_notes TEXT,
  registration_track VARCHAR(20)
    CHECK (registration_track IN ('SELF', 'PARENT_CHILD')),
  status VARCHAR(30) NOT NULL DEFAULT 'NEW'
    CHECK (status IN ('NEW', 'CONTACTED', 'TRIAL_SCHEDULED', 'TRIAL_COMPLETED', 'CONVERTED', 'LOST')),
  notes TEXT,
  converted_learner_id UUID,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_leads_updated_at ON onboarding.leads;
CREATE TRIGGER trg_leads_updated_at
  BEFORE UPDATE ON onboarding.leads
  FOR EACH ROW EXECUTE FUNCTION onboarding.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_leads_status_created
  ON onboarding.leads (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_leads_phone
  ON onboarding.leads (phone);
CREATE INDEX IF NOT EXISTS idx_leads_source
  ON onboarding.leads (source);

-- 5. Learner Profiles (Track A SELF & Track B PARENT_CHILD)
CREATE TABLE IF NOT EXISTS onboarding.learner_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  learner_code VARCHAR(30) UNIQUE NOT NULL,
  user_id UUID UNIQUE,
  lead_id UUID REFERENCES onboarding.leads(id) ON DELETE SET NULL,
  parent_profile_id UUID REFERENCES onboarding.parent_profiles(id) ON DELETE RESTRICT,
  registration_track VARCHAR(20) NOT NULL
    CHECK (registration_track IN ('SELF', 'PARENT_CHILD')),
  full_name VARCHAR(150) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  email VARCHAR(150),
  date_of_birth DATE,
  gender VARCHAR(20)
    CHECK (gender IN ('MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY')),
  address TEXT,
  vehicle_type VARCHAR(20) NOT NULL
    CHECK (vehicle_type IN ('CAR', 'SCOOTER', 'BOTH')),
  course_code VARCHAR(40) NOT NULL
    CHECK (course_code IN ('TWO_WHEELER', 'CAR_LEARNER', 'CAR_PLUS_LICENCE', 'REFRESHER')),
  course_fee_inr NUMERIC(10,2) NOT NULL CHECK (course_fee_inr >= 0),
  has_learners_licence BOOLEAN NOT NULL DEFAULT FALSE,
  ll_number VARCHAR(50),
  ll_issue_date DATE,
  pickup_required BOOLEAN NOT NULL DEFAULT FALSE,
  pickup_address TEXT,
  preferred_time_slot VARCHAR(60),
  female_instructor_pref BOOLEAN NOT NULL DEFAULT FALSE,
  docs_verified BOOLEAN NOT NULL DEFAULT FALSE,
  enrollment_signed BOOLEAN NOT NULL DEFAULT FALSE,
  enrollment_signed_at TIMESTAMPTZ,
  status VARCHAR(25) NOT NULL DEFAULT 'REGISTERED'
    CHECK (status IN ('REGISTERED', 'DOCS_PENDING', 'ACTIVE', 'COMPLETED', 'DROPPED')),
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_parent_required_for_child
    CHECK (registration_track <> 'PARENT_CHILD' OR parent_profile_id IS NOT NULL)
);

DROP TRIGGER IF EXISTS trg_learner_profiles_updated_at ON onboarding.learner_profiles;
CREATE TRIGGER trg_learner_profiles_updated_at
  BEFORE UPDATE ON onboarding.learner_profiles
  FOR EACH ROW EXECUTE FUNCTION onboarding.set_updated_at();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'fk_leads_converted_learner'
      AND connamespace = 'onboarding'::regnamespace
  ) THEN
    ALTER TABLE onboarding.leads
      ADD CONSTRAINT fk_leads_converted_learner
      FOREIGN KEY (converted_learner_id)
      REFERENCES onboarding.learner_profiles(id)
      ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_learners_code ON onboarding.learner_profiles (learner_code);
CREATE INDEX IF NOT EXISTS idx_learners_phone ON onboarding.learner_profiles (phone);
CREATE INDEX IF NOT EXISTS idx_learners_name_lower ON onboarding.learner_profiles (LOWER(full_name));
CREATE INDEX IF NOT EXISTS idx_learners_track_status ON onboarding.learner_profiles (registration_track, status);

-- 6. Document Vault & Mobile E-Signatures (one-time upload per learner)
CREATE TABLE IF NOT EXISTS onboarding.documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  learner_id UUID NOT NULL REFERENCES onboarding.learner_profiles(id) ON DELETE CASCADE,
  doc_type VARCHAR(30) NOT NULL
    CHECK (doc_type IN ('ID_PROOF', 'ADDRESS_PROOF', 'PHOTO', 'LEARNERS_LICENCE', 'DRIVING_LICENCE', 'ENROLLMENT_E_SIGN')),
  file_name VARCHAR(255) NOT NULL,
  storage_path TEXT NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  file_size_bytes INT NOT NULL CHECK (file_size_bytes >= 0),
  checksum_sha256 VARCHAR(64),
  signed_by_name VARCHAR(150),
  signed_ip VARCHAR(64),
  signed_user_agent TEXT,
  signed_at TIMESTAMPTZ,
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  verified_by UUID,
  verified_at TIMESTAMPTZ,
  uploaded_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_documents_learner_type
  ON onboarding.documents (learner_id, doc_type, created_at DESC);

-- 6b. Instructor Document Vault (Driving Licence copy, ID proof, Address proof, Photo)
CREATE TABLE IF NOT EXISTS onboarding.instructor_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  instructor_profile_id UUID NOT NULL REFERENCES onboarding.instructor_profiles(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  doc_type VARCHAR(30) NOT NULL
    CHECK (doc_type IN ('DRIVING_LICENCE', 'ID_PROOF', 'ADDRESS_PROOF', 'PHOTO')),
  doc_number VARCHAR(60),
  expiry_date DATE,
  file_name VARCHAR(255) NOT NULL,
  storage_path TEXT NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  file_size_bytes INT NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 5242880),
  checksum_sha256 VARCHAR(64),
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  verified_by UUID,
  verified_at TIMESTAMPTZ,
  uploaded_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT instructor_documents_unique_type UNIQUE (instructor_profile_id, doc_type)
);

CREATE INDEX IF NOT EXISTS idx_instructor_documents_user
  ON onboarding.instructor_documents (user_id, doc_type);

DROP TRIGGER IF EXISTS trg_instructor_documents_updated_at ON onboarding.instructor_documents;
CREATE TRIGGER trg_instructor_documents_updated_at
  BEFORE UPDATE ON onboarding.instructor_documents
  FOR EACH ROW EXECUTE FUNCTION onboarding.set_updated_at();

-- 7. Transactional Outbox (guarantees zero lost domain events during outages)
CREATE TABLE IF NOT EXISTS onboarding.outbox_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type VARCHAR(80) NOT NULL,
  aggregate_type VARCHAR(50) NOT NULL,
  aggregate_id UUID NOT NULL,
  payload JSONB NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'PUBLISHED', 'FAILED')),
  retry_count INT NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  published_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_outbox_pending
  ON onboarding.outbox_events (status, created_at ASC)
  WHERE status = 'PENDING';
