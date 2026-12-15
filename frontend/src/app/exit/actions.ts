"use server";

import { revalidatePath } from "next/cache";
import { api, ApiError } from "@/lib/api";
import type { ExitAnswers, ExitHeader } from "@/components/exit/types";

export interface ExitResult {
  ok?: boolean;
  error?: string;
  id?: number;
}

function fail(e: unknown): ExitResult {
  if (e instanceof ApiError) return { error: e.message };
  return { error: "Something went wrong. Check your connection and try again." };
}

async function run(fn: () => Promise<unknown>, ...paths: string[]): Promise<ExitResult> {
  try {
    await fn();
    for (const p of ["/exit", "/exit/admin", ...paths]) revalidatePath(p);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function saveExit(id: number, answers: ExitAnswers) {
  return run(() => api.post(`/api/exit/${id}/save`, { answers }));
}

export async function submitExit(id: number, answers: ExitAnswers, confirm: boolean) {
  return run(() => api.post(`/api/exit/${id}/submit`, { answers, confirm }), "/home");
}

export async function saveExitHeader(id: number, header: Partial<ExitHeader>) {
  return run(() => api.post(`/api/exit/${id}/header`, { header }));
}

export async function saveExitNotes(id: number, notes: string) {
  return run(() => api.post(`/api/exit/${id}/notes`, { notes }));
}

export async function reopenExit(id: number) {
  return run(() => api.post(`/api/exit/${id}/reopen`, {}));
}

export async function deleteExit(id: number) {
  return run(() => api.del(`/api/exit/${id}`), "/home");
}

export async function startExit(staffNo: string, endDate: string): Promise<ExitResult> {
  try {
    const r = await api.post<{ id: number }>("/api/exit/admin/start", { staffNo, endDate });
    revalidatePath("/exit/admin");
    return { ok: true, id: r.id };
  } catch (e) {
    return fail(e);
  }
}
