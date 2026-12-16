"use server";

import { revalidatePath } from "next/cache";
import { api, guard } from "@/lib/api";
import type { TnaSection } from "@/lib/db-types";

/**
 * The TNA form: draft or submit (`formData.action`) for every department in `versions`.
 * The versions stop two people overwriting each other.
 */
export async function saveTnaForm(year: number, versions: Record<number, string>, formData: FormData) {
  return guard(async () => {
    formData.set("year", String(year));
    formData.set("versions", JSON.stringify(versions));
    await api.post("/api/tna/form", formData);
    revalidatePath("/tna", "layout");
  });
}

/** HR: the year HODs key in from now on. */
export async function setTnaYear(year: number) {
  return guard(async () => {
    await api.post("/api/tna/admin/year", { year });
    revalidatePath("/tna", "layout");
  });
}

/** HR: stop everyone keying in, without opening another year. */
export async function closeTnaYear() {
  return guard(async () => {
    await api.post("/api/tna/admin/year/close", {});
    revalidatePath("/tna", "layout");
  });
}

/** HR: open a submitted TNA again. */
export async function reopenDepartmentTna(departmentId: number, year: number, note: string) {
  return guard(async () => {
    await api.post(`/api/tna/department/${departmentId}/reopen`, { year, note });
    revalidatePath("/tna", "layout");
  });
}

/** HR: who keys in this department's TNA. Empty = the HOD. */
export async function setTnaRepresentatives(departmentId: number, userIds: number[]) {
  return guard(async () => {
    await api.put(`/api/tna/representatives/${departmentId}`, { userIds });
    revalidatePath("/tna", "layout");
  });
}

// ---------- Training catalogue (Customize Training) ----------

export async function createTnaTrainingOption(section: TnaSection, formData: FormData) {
  await api.post(`/api/tna/options?section=${section}`, formData);
  revalidatePath("/tna/customize");
  revalidatePath("/tna");
}

export async function updateTnaTrainingOption(id: number, formData: FormData) {
  await api.post(`/api/tna/options/${id}`, formData);
  revalidatePath("/tna/customize");
  revalidatePath("/tna");
}

export async function deleteTnaTrainingOption(id: number) {
  await api.del(`/api/tna/options/${id}`);
  revalidatePath("/tna/customize");
  revalidatePath("/tna");
}
