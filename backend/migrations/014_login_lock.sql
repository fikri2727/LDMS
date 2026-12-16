-- Wrong passwords in a row per staff member, and until when their sign-in is locked (2026-12-16).
-- See app/services/login_lock.py. Additive and safe to re-run. RLS on with no policies, like every other table.

CREATE TABLE IF NOT EXISTS "LoginLock" (
    "userId"      integer PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE,
    "wrong"       integer NOT NULL DEFAULT 0,
    "lastWrongAt" timestamp(3) NOT NULL DEFAULT now(),
    "lockedUntil" timestamp(3)
);

ALTER TABLE "LoginLock" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "LoginLock" FROM anon, authenticated;
