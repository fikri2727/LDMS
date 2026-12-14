import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";

export async function requireSession() {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }
  // Still on the first-time password: choose your own before using anything.
  if (session.passwordIsDefault) {
    redirect("/welcome");
  }
  return session;
}
