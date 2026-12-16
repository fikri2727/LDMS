-- TNA opened to staff (2026-12-16): office staff key in their own, the HOD (or supervisor) approves.
-- Factory staff are covered by one Team TNA per department, keyed in by a supervisor or a representative.
-- Additive and safe to re-run. RLS on with no policies (the REST API can't read the new tables); the
-- backend connects as the table owner and is not affected.

ALTER TABLE "Tna" ADD COLUMN IF NOT EXISTS "returnNote" text;          -- set while it is sent back

CREATE TABLE IF NOT EXISTS "TnaRepresentative" (
    "id"           serial PRIMARY KEY,
    "departmentId" integer NOT NULL REFERENCES "Department"("id") ON DELETE CASCADE,
    "userId"       integer NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
    "createdAt"    timestamp(3) NOT NULL DEFAULT now(),
    UNIQUE ("departmentId", "userId")
);

CREATE TABLE IF NOT EXISTS "TeamTna" (
    "id"               serial PRIMARY KEY,
    "departmentId"     integer NOT NULL REFERENCES "Department"("id") ON DELETE CASCADE,
    "year"             integer NOT NULL,
    "status"           text NOT NULL DEFAULT 'PENDING',                -- PENDING / APPROVED
    "returnNote"       text,
    "keyedById"        integer REFERENCES "User"("id") ON DELETE SET NULL,
    "approvedAt"       timestamp(3),
    "approvedByUserId" integer REFERENCES "User"("id") ON DELETE SET NULL,
    "createdAt"        timestamp(3) NOT NULL DEFAULT now(),
    "updatedAt"        timestamp(3) NOT NULL DEFAULT now(),
    UNIQUE ("departmentId", "year")
);

CREATE TABLE IF NOT EXISTS "TeamTnaItem" (
    "id"               serial PRIMARY KEY,
    "teamTnaId"        integer NOT NULL REFERENCES "TeamTna"("id") ON DELETE CASCADE,
    "section"          text NOT NULL,
    "order"            integer NOT NULL DEFAULT 0,
    "problemStatement" text NOT NULL,
    "training"         text NOT NULL,
    "targetSkill"      integer NOT NULL,
    "currentSkill"     integer NOT NULL,
    "trainingType"     text NOT NULL,
    "monthApply"       text NOT NULL,
    "staffIds"         jsonb NOT NULL,                                  -- User ids of who needs it
    "createdAt"        timestamp(3) NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "TeamTnaItem_teamTnaId_idx" ON "TeamTnaItem" ("teamTnaId");

ALTER TABLE "TnaRepresentative" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TeamTna"           ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TeamTnaItem"       ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "TnaRepresentative", "TeamTna", "TeamTnaItem" FROM anon, authenticated;
