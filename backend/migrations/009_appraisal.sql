-- Performance Appraisal (2026-11-30): built into LDMS from the Appraisal prototype.
-- Staff come from "EmployeeMaster"; people sign in with their LDMS login.
-- Additive and safe to re-run. RLS on with no policies (the REST API can't read these); the backend
-- connects as the table owner and is not affected.

CREATE TABLE IF NOT EXISTS "AppraisalCycle" (
    "id"        serial PRIMARY KEY,
    "year"      integer NOT NULL UNIQUE,
    "status"    text NOT NULL DEFAULT 'OPEN',          -- OPEN / CLOSED
    "createdAt" timestamp(3) NOT NULL DEFAULT now(),
    "updatedAt" timestamp(3) NOT NULL DEFAULT now()
);

-- One appraisal per employee per cycle. "data" holds the form (goals, behaviours, plans, comments, dates).
CREATE TABLE IF NOT EXISTS "Appraisal" (
    "id"         serial PRIMARY KEY,
    "cycleId"    integer NOT NULL REFERENCES "AppraisalCycle"("id") ON DELETE CASCADE,
    "employeeNo" text NOT NULL,
    "type"       text NOT NULL,                         -- Annual Review / Confirmation
    "status"     text NOT NULL DEFAULT 'draft',         -- draft / appraiser / hod / done
    "data"       jsonb NOT NULL,
    "handled"    jsonb NOT NULL DEFAULT '{}'::jsonb,    -- who sent it on as appraiser / approved as Head of Division
    "scoreTotal" double precision,
    "ratingN"    integer,
    "createdAt"  timestamp(3) NOT NULL DEFAULT now(),
    "updatedAt"  timestamp(3) NOT NULL DEFAULT now(),
    "approvedAt" timestamp(3),
    UNIQUE ("cycleId", "employeeNo")
);

-- History: every workflow step, with the note.
CREATE TABLE IF NOT EXISTS "AppraisalEvent" (
    "id"          serial PRIMARY KEY,
    "appraisalId" integer NOT NULL REFERENCES "Appraisal"("id") ON DELETE CASCADE,
    "at"          timestamp(3) NOT NULL DEFAULT now(),
    "byNo"        text NOT NULL,
    "action"      text NOT NULL,
    "verb"        text NOT NULL,
    "fromStatus"  text,
    "toStatus"    text,
    "note"        text
);
CREATE INDEX IF NOT EXISTS "AppraisalEvent_appraisalId_idx" ON "AppraisalEvent" ("appraisalId");

-- Peer feedback: the colleagues an employee chose, and each colleague's answers (not part of the score).
CREATE TABLE IF NOT EXISTS "AppraisalPeer" (
    "id"          serial PRIMARY KEY,
    "cycleId"     integer NOT NULL REFERENCES "AppraisalCycle"("id") ON DELETE CASCADE,
    "employeeNo"  text NOT NULL,
    "peerNo"      text NOT NULL,
    "answers"     jsonb,
    "submittedAt" timestamp(3),
    "createdAt"   timestamp(3) NOT NULL DEFAULT now(),
    UNIQUE ("cycleId", "employeeNo", "peerNo")
);
CREATE INDEX IF NOT EXISTS "AppraisalPeer_peer_idx" ON "AppraisalPeer" ("cycleId", "peerNo");

ALTER TABLE "AppraisalCycle" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Appraisal"      ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AppraisalEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AppraisalPeer"  ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "AppraisalCycle", "Appraisal", "AppraisalEvent", "AppraisalPeer" FROM anon, authenticated;
