-- Which TNA year HR has open (2026-12-16). The last one opened is the year HODs key in;
-- no rows = the calendar year, as before. "closedAt" set = nobody keys in, until HR opens a year. Earlier years stay readable for HR.
-- Additive and safe to re-run. RLS on with no policies, like every other table.

CREATE TABLE IF NOT EXISTS "TnaYear" (
    "year"     integer PRIMARY KEY,
    "openedAt" timestamp(3) NOT NULL DEFAULT now(),
    "closedAt" timestamp(3)
);
ALTER TABLE "TnaYear" ADD COLUMN IF NOT EXISTS "closedAt" timestamp(3);

ALTER TABLE "TnaYear" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "TnaYear" FROM anon, authenticated;
