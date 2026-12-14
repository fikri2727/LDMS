"use server";

import { redirect } from "next/navigation";
import { api, ApiError } from "@/lib/api";
import { safeNext } from "@/lib/safe-next";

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
