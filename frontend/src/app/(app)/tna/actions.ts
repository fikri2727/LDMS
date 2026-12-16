"use server";

import { revalidatePath } from "next/cache";
import { api, guard } from "@/lib/api";
import type { TnaSection } from "@/lib/db-types";

/** Keying in your own TNA. `formData.payload` = the rows as JSON. */
export async function saveTna(year: number, formData: FormData) {
  return guard(async () => {
    formData.set("year", String(year));
    await api.post("/api/tna", formData);
    revalidatePath("/tna");
  });
}

/** The approver: approve (with their changes) or send back with a note. */
export async function reviewTna(userId: number, year: number, formData: FormData) {
  return guard(async () => {
    formData.set("year", String(year));
    await api.post(`/api/tna/staff/${userId}/review`, formData);
    revalidatePath("/tna", "layout");
  });
}

/** Team TNA: key in, or (review) approve / send back. `version` stops two people overwriting each other. */
export async function saveTeamTna(departmentId: number, year: number, version: string, review: boolean, formData: FormData) {
  return guard(async () => {
    formData.set("year", String(year));
    formData.set("version", version);
    await api.post(`/api/tna/team/${departmentId}${review ? "/review" : ""}`, formData);
    revalidatePath("/tna", "layout");
  });
}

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
