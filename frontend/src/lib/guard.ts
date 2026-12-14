import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";

/**
 * Staff numbers (on this computer) who chose "Keep the first-time password for now".
 * They are not asked again; they can still change it in My account.
 */
export const KEEP_DEFAULT_COOKIE = "ldms_keep_default_pw";

export function keptDefault(cookieValue: string | undefined, staffNo: string) {
  return (cookieValue ?? "").split(",").includes(staffNo);
}

export async function requireSession() {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }
  // Still on the first-time password: choose your own before using anything.
  if (session.passwordIsDefault && !keptDefault((await cookies()).get(KEEP_DEFAULT_COOKIE)?.value, session.staffNo)) {
    redirect("/welcome");
  }
  return session;
}
