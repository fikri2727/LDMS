import { redirect } from "next/navigation";
import { LoginDesignV2 } from "@/components/login/LoginDesignV2";
import { getSession } from "@/lib/session";
import { safeNext } from "@/lib/safe-next";

/**
 * The previous design is kept at @/components/login/LoginDesignV1 (unused,
 * not deleted) in case it's ever needed again.
 *
 * ?staff=001234 fills in the Staff ID (e.g. from a reminder email) and ?next=/training/pme
 * is where to go after signing in. Already signed in: go straight there.
 */
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ staff?: string; next?: string }> }) {
  const { staff, next } = await searchParams;
  const target = safeNext(next);
  if (target && (await getSession())) redirect(target);
  const staffNo = (staff ?? "").replace(/[^0-9A-Za-z]/g, "").slice(0, 20).toUpperCase();
  return <LoginDesignV2 staffNo={staffNo || undefined} next={target ?? undefined} />;
}
