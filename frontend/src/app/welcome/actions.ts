"use server";

import { api, ApiError } from "@/lib/api";

/** Sets the first password. Returns an error message, or nothing when it worked. */
export async function setFirstPassword(newPassword: string, confirmPassword: string): Promise<string | null> {
  try {
    await api.post("/api/auth/change-password", { newPassword, confirmPassword });
    return null;
  } catch (e) {
    return e instanceof ApiError ? e.message : "Could not save the password. Please try again.";
  }
}
