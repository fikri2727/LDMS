import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { safeNext } from "@/lib/safe-next";
import { WelcomeSetup } from "@/components/welcome/WelcomeSetup";

/** First sign-in: the staff member chooses their own password, then gets a short tour of the home screen. */
export default async function WelcomePage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const next = safeNext((await searchParams).next);
  if (!session.passwordIsDefault) redirect(next ?? "/home");
  return <WelcomeSetup staffName={session.staffName} staffNo={session.staffNo} next={next} />;
}
