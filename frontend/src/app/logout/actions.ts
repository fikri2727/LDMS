"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE } from "@/lib/api";
import { KEEP_DEFAULT_COOKIE } from "@/lib/guard";

export async function logout() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  jar.delete(KEEP_DEFAULT_COOKIE);
  redirect("/login");
}
