-- Exit Interview (2026-12-15): HR starts one for a resigning staff member; the staff member fills in the
-- TAMCO Employee Exit Interview Form in the portal (usually in front of HR); HR adds private notes.
-- Additive and safe to re-run. RLS on with no policies (the REST API can't read it); the backend
-- connects as the table owner and is not affected.

CREATE TABLE IF NOT EXISTS "ExitInterview" (
    "id"          serial PRIMARY KEY,
    "userId"      integer NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
    "status"      text NOT NULL DEFAULT 'draft',          -- draft / submitted
    "header"      jsonb NOT NULL,                         -- name, position, staff no, department, supervisor, start/end date
    "answers"     jsonb NOT NULL DEFAULT '{}'::jsonb,     -- Part I, Part II, ratings, staff category
    "hrNotes"     text,
    "startedById" integer REFERENCES "User"("id") ON DELETE SET NULL,
    "submittedAt" timestamp(3),
    "createdAt"   timestamp(3) NOT NULL DEFAULT now(),
    "updatedAt"   timestamp(3) NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "ExitInterview_userId_idx" ON "ExitInterview" ("userId");

ALTER TABLE "ExitInterview" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "ExitInterview" FROM anon, authenticated;
