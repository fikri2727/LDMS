import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";

/** Set when someone chose "Keep the first-time password for now" (cleared at sign-in and sign-out). */
export const KEEP_DEFAULT_COOKIE = "ldms_keep_default_pw";

export async function requireSession() {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }
  // Still on the first-time password: choose your own before using anything.
  if (session.passwordIsDefault && !(await cookies()).get(KEEP_DEFAULT_COOKIE)) {
    redirect("/welcome");
  }
  return session;
}
