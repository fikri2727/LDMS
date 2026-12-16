-- One person can be HOD of several departments (2026-12-16). No data is changed.
-- The plain index keeps "which departments does this person head" fast.
DROP INDEX IF EXISTS "Department_hodUserId_key";
CREATE INDEX IF NOT EXISTS "Department_hodUserId_idx" ON "Department" ("hodUserId");
