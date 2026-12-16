"use server";

import { revalidatePath } from "next/cache";
import { api, ApiError } from "@/lib/api";
import type { AppraisalData } from "@/lib/appraisal";

export interface ActionResult {
  ok?: boolean;
  error?: string;
  errors?: string[];
}

/** The backend sends either a message or {"message", "errors": [...]} (what's still missing). */
function fail(e: unknown): ActionResult {
  if (e instanceof ApiError) {
    try {
      const j = JSON.parse(e.message);
      if (j && Array.isArray(j.errors)) return { error: j.message, errors: j.errors };
    } catch {}
    return { error: e.message };
  }
  return { error: "Something went wrong. Check your connection and try again." };
}

/**
 * Yearly and probation appraisals share the same endpoints. `year` is the cycle the page was opened with
 * (0 = probation), so a page left open can't save into a newer year.
 */
const formUrl = (no: string, year: number, step = "") =>
  `/api/appraisal/form/${encodeURIComponent(no)}${step}${year ? `?year=${year}` : "?kind=probation"}`;

export async function saveAppraisal(no: string, data: AppraisalData, year: number): Promise<ActionResult> {
  try {
    await api.put(formUrl(no, year), { data });
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function appraisalStep(no: string, action: string, note: string, data: AppraisalData | null, year: number): Promise<ActionResult> {
  try {
    await api.post(formUrl(no, year, "/action"), { action, note, data });
    revalidatePath("/appraisal");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function reopenAppraisal(no: string, note: string, year: number): Promise<ActionResult> {
  try {
    await api.post(formUrl(no, year, "/reopen"), { note });
    revalidatePath("/appraisal");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function resetAppraisal(no: string, note: string, year: number): Promise<ActionResult> {
  try {
    await api.post(formUrl(no, year, "/reset"), { note });
    revalidatePath("/appraisal");
    revalidatePath("/appraisal/admin");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export interface StaffHit {
  no: string;
  name: string;
  pos: string;
  grade: string;
  dept: string;
  manager: boolean;
}

export async function searchStaff(q: string): Promise<StaffHit[]> {
  try {
    return await api.get<StaffHit[]>("/api/appraisal/staff-search", { q });
  } catch {
    return [];
  }
}

export async function setPeers(peers: string[], probation = false): Promise<ActionResult> {
  try {
    await api.put(`/api/appraisal/peers${probation ? "?kind=probation" : ""}`, { peers });
    revalidatePath("/appraisal");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function submitPeerFeedback(no: string, answers: Record<string, string>, probation = false): Promise<ActionResult> {
  try {
    await api.post(`/api/appraisal/peer-form/${encodeURIComponent(no)}${probation ? "?kind=probation" : ""}`, { answers });
    revalidatePath("/appraisal");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function openCycle(year: number): Promise<ActionResult> {
  try {
    await api.post("/api/appraisal/admin/cycle", { year });
    revalidatePath("/appraisal", "layout");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function closeCycle(): Promise<ActionResult> {
  try {
    await api.post("/api/appraisal/admin/cycle/close", {});
    revalidatePath("/appraisal", "layout");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
