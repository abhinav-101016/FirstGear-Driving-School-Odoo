-- Module 1: Auth & RBAC (Schema-Isolated)
-- PostgreSQL 14+ migration

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE SCHEMA IF NOT EXISTS auth;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE t.typname = 'user_role' AND n.nspname = 'auth') THEN
    CREATE TYPE auth.user_role AS ENUM (
      'ADMIN',
      'FIELD_STAFF',
      'OFFICE_STAFF',
      'INSTRUCTOR',
      'PARENT',
      'CHILD',
      'SELF'
    );
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS auth.users (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  login_id              TEXT NOT NULL UNIQUE,
  email                 TEXT UNIQUE,
  phone                 TEXT UNIQUE,
  full_name             TEXT NOT NULL,
  password_hash         TEXT NOT NULL,
  role                  auth.user_role NOT NULL,
  is_active             BOOLEAN NOT NULL DEFAULT TRUE,
  must_change_password  BOOLEAN NOT NULL DEFAULT FALSE,
  profile_complete      BOOLEAN NOT NULL DEFAULT TRUE,
  failed_login_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_login_attempts >= 0),
  locked_until          TIMESTAMPTZ,
  token_version         INTEGER NOT NULL DEFAULT 0 CHECK (token_version >= 0),
  created_by            UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  last_login_at         TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT users_contact_required CHECK (email IS NOT NULL OR phone IS NOT NULL),
  CONSTRAINT users_email_lowercase CHECK (email IS NULL OR email = LOWER(email))
);

CREATE INDEX IF NOT EXISTS idx_auth_users_role ON auth.users (role);
CREATE INDEX IF NOT EXISTS idx_auth_users_active ON auth.users (is_active) WHERE is_active = TRUE;

CREATE TABLE IF NOT EXISTS auth.refresh_tokens (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id              UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  token_hash           TEXT NOT NULL UNIQUE,
  family_id            UUID NOT NULL,
  expires_at           TIMESTAMPTZ NOT NULL,
  revoked_at           TIMESTAMPTZ,
  replaced_by_token_id UUID REFERENCES auth.refresh_tokens(id) ON DELETE SET NULL,
  user_agent           TEXT,
  ip_address           TEXT,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auth_refresh_user ON auth.refresh_tokens (user_id);
CREATE INDEX IF NOT EXISTS idx_auth_refresh_family ON auth.refresh_tokens (family_id);
CREATE INDEX IF NOT EXISTS idx_auth_refresh_active ON auth.refresh_tokens (expires_at) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS auth.parent_child_links (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  child_user_id  UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  relationship   TEXT NOT NULL DEFAULT 'PARENT' CHECK (relationship IN ('PARENT', 'FATHER', 'MOTHER', 'GUARDIAN')),
  is_primary     BOOLEAN NOT NULL DEFAULT TRUE,
  created_by     UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT parent_child_distinct CHECK (parent_user_id <> child_user_id),
  CONSTRAINT parent_child_unique UNIQUE (parent_user_id, child_user_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_auth_single_primary_parent_per_child
  ON auth.parent_child_links (child_user_id)
  WHERE is_primary = TRUE;

CREATE INDEX IF NOT EXISTS idx_auth_links_parent ON auth.parent_child_links (parent_user_id);
CREATE INDEX IF NOT EXISTS idx_auth_links_child ON auth.parent_child_links (child_user_id);

CREATE TABLE IF NOT EXISTS auth.password_reset_tokens (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auth_pwd_reset_user ON auth.password_reset_tokens (user_id);

-- Consumer idempotency ledger so retried Redis/BullMQ events (e.g. INSTRUCTOR_PASSED) are safe
CREATE TABLE IF NOT EXISTS auth.processed_events (
  event_id     TEXT PRIMARY KEY,
  event_type   TEXT NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Documents collected during signup (ID_PROOF, ADDRESS_PROOF, PHOTO, LEARNERS_LICENCE)
-- and Instructor DRIVING_LICENCE uploads
CREATE TABLE IF NOT EXISTS auth.user_documents (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  doc_type        TEXT NOT NULL CHECK (doc_type IN ('ID_PROOF', 'ADDRESS_PROOF', 'PHOTO', 'DRIVING_LICENCE', 'LEARNERS_LICENCE')),
  doc_number      TEXT,
  expiry_date     DATE,
  file_name       TEXT NOT NULL,
  mime_type       TEXT NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 5242880),
  storage_path    TEXT NOT NULL,
  checksum_sha256 TEXT NOT NULL,
  verified        BOOLEAN NOT NULL DEFAULT FALSE,
  verified_by     UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  verified_at     TIMESTAMPTZ,
  uploaded_by     UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT user_documents_unique_type UNIQUE (user_id, doc_type)
);

CREATE INDEX IF NOT EXISTS idx_auth_user_documents_user ON auth.user_documents (user_id);
CREATE INDEX IF NOT EXISTS idx_auth_user_documents_type ON auth.user_documents (doc_type);

-- Keep updated_at current
CREATE OR REPLACE FUNCTION auth.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_auth_users_updated_at ON auth.users;
CREATE TRIGGER trg_auth_users_updated_at
  BEFORE UPDATE ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION auth.set_updated_at();

DROP TRIGGER IF EXISTS trg_auth_user_documents_updated_at ON auth.user_documents;
CREATE TRIGGER trg_auth_user_documents_updated_at
  BEFORE UPDATE ON auth.user_documents
  FOR EACH ROW
  EXECUTE FUNCTION auth.set_updated_at();
