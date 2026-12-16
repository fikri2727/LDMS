"use server";

import { revalidatePath } from "next/cache";
import { api, ApiError } from "@/lib/api";

export interface MasterChange {
  field: string;
  /** Internal field name, e.g. "email": used with the staff number to tick or edit this change. */
  key: string;
  editable: boolean;
  from: string | null;
  to: string | null;
}

export interface MasterPreview {
  fileRows: number;
  active: number;
  resigned: number;
  inAppraisal: number;
  masterNew: number;
  masterChanged: number;
  masterUnchanged: number;
  newStaff: { staffNo: string; staffName: string; department: string | null }[];
  updates: { staffNo: string; staffName: string; changes: MasterChange[] }[];
  resign: { staffNo: string; staffName: string; changes: MasterChange[] }[];
  onlyInLdms: number;
  warnings: string[];
  /** LDMS's departments, for correcting a department in the preview. */
  departments?: string[];
}

/** What uploading this employee report would change. Saves nothing. */
export async function previewEmployeeMaster(formData: FormData): Promise<{ preview?: MasterPreview; error?: string }> {
  try {
    return { preview: await api.post<MasterPreview>("/api/employee-master/preview", formData) };
  } catch (e) {
    if (e instanceof ApiError) return { error: e.message };
    throw e;
  }
}

/** Saves the employee report as the master and updates LDMS to follow it. */
export async function applyEmployeeMaster(formData: FormData): Promise<{ result?: MasterPreview; error?: string }> {
  let result: MasterPreview;
  try {
    result = await api.post<MasterPreview>("/api/employee-master/apply", formData);
  } catch (e) {
    if (e instanceof ApiError) return { error: e.message };
    throw e;
  }
  revalidatePath("/master");
  revalidatePath("/staff");
  return { result };
}

export interface MasterEditRow {
  employee_no: string;
  full_name: string;
  gender: string | null;
  nationality: string | null;
  department: string | null;
  branch: string | null;
  category: string | null;
  employment_type: string | null;
  status: string | null;
  job_position: string | null;
  job_grade: string | null;
  section: string | null;
  supervisor_no: string | null;
  work_email: string | null;
  date_joined: string;
  date_resigned: string;
  in_appraisal: boolean;
}

export interface MasterEditForm {
  row: MasterEditRow;
  labels: Record<string, string>;
  statuses: string[];
  departments: string[];
  branches: string[];
  categories: string[];
  employmentTypes: string[];
  supervisors: { no: string; name: string }[];
  history: { at: string; by: string | null; changed: Record<string, [string, string]> }[];
}

export interface MasterEditResult {
  error?: string;
  changed?: Record<string, [string, string]>;
  ldms?: MasterChange[];
  warnings?: string[];
  newInLdms?: boolean;
}

export type MasterChoices = Omit<MasterEditForm, "row" | "history">;

export interface MasterAddResult {
  error?: string;
  employeeNo?: string;
  fullName?: string;
  inAppraisal?: boolean;
  newInLdms?: boolean;
  warnings?: string[];
}

/** HR Master: the lists for the Add staff dialog. */
export async function loadMasterNew(): Promise<{ error?: string; form?: MasterChoices }> {
  try {
    return { form: await api.get<MasterChoices>("/api/employee-master/new") };
  } catch (e) {
    return { error: e instanceof ApiError ? e.message : "Could not open the form. Try again." };
  }
}

/** HR Master: add one employee; they are added to LDMS too, like an upload of that one row. */
export async function addMasterEmployee(employeeNo: string, values: Partial<MasterEditRow>): Promise<MasterAddResult> {
  try {
    const r = await api.post<MasterAddResult>("/api/employee-master/new", { employeeNo, values });
    revalidatePath("/master");
    revalidatePath("/staff");
    return r;
  } catch (e) {
    return { error: e instanceof ApiError ? e.message : "Something went wrong. Try again." };
  }
}

/** HR Master: one employee for the Edit dialog. */
export async function loadMasterEdit(no: string): Promise<{ error?: string; form?: MasterEditForm }> {
  try {
    return { form: await api.get<MasterEditForm>(`/api/employee-master/edit/${encodeURIComponent(no)}`) };
  } catch (e) {
    return { error: e instanceof ApiError ? e.message : "Could not load this employee." };
  }
}

/** HR Master: save one employee; LDMS follows, like an upload of that one row. */
export async function saveMasterEdit(no: string, values: Partial<MasterEditRow>): Promise<MasterEditResult> {
  try {
    const r = await api.post<MasterEditResult>(`/api/employee-master/edit/${encodeURIComponent(no)}`, { values });
    revalidatePath("/master");
    revalidatePath("/staff");
    return r;
  } catch (e) {
    return { error: e instanceof ApiError ? e.message : "Something went wrong. Try again." };
  }
}
