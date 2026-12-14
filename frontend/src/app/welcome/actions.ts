"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { api, ApiError } from "@/lib/api";
import { safeNext } from "@/lib/safe-next";
import { KEEP_DEFAULT_COOKIE } from "@/lib/guard";
import { getSession } from "@/lib/session";

/**
 * Sets the first password, then goes straight on (the requested page, or the home screen with its tour).
 * Returns an error message when it could not be saved.
 */
export async function setFirstPassword(newPassword: string, confirmPassword: string, next: string | null): Promise<string> {
  try {
    await api.post("/api/auth/change-password", { newPassword, confirmPassword });
  } catch (e) {
    return e instanceof ApiError ? e.message : "Could not save the password. Please try again.";
  }
  redirect(safeNext(next) ?? "/home?tour=1"); // outside the try: redirect() works by throwing
}

/** Keep the first-time password: this person is not asked again on this computer (they can change it in My account). */
export async function keepFirstPassword(next: string | null) {
  const session = await getSession();
  if (!session) redirect("/login");
  const jar = await cookies();
  const kept = (jar.get(KEEP_DEFAULT_COOKIE)?.value ?? "").split(",").filter(Boolean);
  jar.set(KEEP_DEFAULT_COOKIE, [...new Set([...kept, session.staffNo])].slice(-30).join(","), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365, // a year
  });
  redirect(safeNext(next) ?? "/home?tour=1");
}
