-- Blacklist of people who must not be hired again. Safe to run more than once.
CREATE TABLE IF NOT EXISTS blacklist (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  aadhaar_hash    TEXT NOT NULL,                 -- keyed hash, the Aadhaar number itself is never stored here
  aadhaar_last4   CHAR(4),
  full_name       VARCHAR(150) NOT NULL,
  phone           VARCHAR(20),
  employee_code   VARCHAR(30),
  location_name   VARCHAR(120),
  blacklisted_on  DATE NOT NULL,
  reason          TEXT NOT NULL CHECK (length(trim(reason)) >= 5),
  added_by        BIGINT REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  removed_at      TIMESTAMPTZ,
  removed_by      BIGINT REFERENCES users(id),
  removal_reason  TEXT
);
-- Only one ACTIVE entry per person
CREATE UNIQUE INDEX IF NOT EXISTS uq_blacklist_active ON blacklist(aadhaar_hash) WHERE removed_at IS NULL;
