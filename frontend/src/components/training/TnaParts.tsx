import { TnaForm } from "@/components/training/TnaForm";
import type { TeamMember, TnaDepartment } from "@/components/training/TnaWho";
import { TNA_STATUS_LABELS } from "@/lib/labels";
import type { TnaTrainingOption } from "@/lib/db-types";
import { buildTrainingOptionsMap, tnaFormState, type SavedTnaItem } from "@/lib/tna-options";
import { saveTnaForm } from "@/app/(app)/tna/actions";

export interface TnaPerson {
  id: number;
  staffNo: string;
  staffName: string;
}

export type TnaRowStatus = "NOT_STARTED" | "DRAFT" | "RETURNED" | "SUBMITTED";

/** One department's TNA in a list. */
export interface TnaListRow {
  departmentId: number;
  department: string;
  staffCount: number;
  hod: TnaPerson | null;
  /** Who keys it in: the HOD, or the people HR chose. */
  keyers: TnaPerson[];
  chosen: boolean;
  status: TnaRowStatus;
  items: number;
  keyedBy: string | null;
  submittedAt: Date | null;
}

const TONE: Record<string, string> = {
  SUBMITTED: "bg-primary/10 text-primary-dark",
  DRAFT: "bg-purple/10 text-purple",
  RETURNED: "bg-amber-100 text-amber-700",
  NOT_STARTED: "bg-gray-100 text-text-secondary",
};

export function TnaStatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${TONE[status] ?? TONE.NOT_STARTED}`}>
      {TNA_STATUS_LABELS[status] ?? status}
    </span>
  );
}

/** For the year picker: the year shown, the current one (HR may have closed it), and every year there is. */
export interface TnaYears {
  year: number;
  openYear: number;
  closed: boolean;
  years: number[];
}

/** The form as the API sends it, for one or more departments. */
export interface TnaFormModel {
  departments: (TnaDepartment & { version: Date | string; returnNote: string | null })[];
  items: SavedTnaItem[];
  staff: TeamMember[];
}

export function DepartmentTnaForm({
  form,
  year,
  readOnly,
  options,
}: {
  form: TnaFormModel;
  year: number;
  readOnly: boolean;
  options: TnaTrainingOption[];
}) {
  const versions = Object.fromEntries(form.departments.map((d) => [d.id, d.version ? new Date(d.version).toISOString() : ""]));
  return (
    <>
      {form.departments
        .filter((d) => d.returnNote)
        .map((d) => (
          <p key={d.id} className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <b>Reopened by HR{form.departments.length > 1 ? ` (${d.name})` : ""}:</b> {d.returnNote}
          </p>
        ))}
      <TnaForm
        action={saveTnaForm.bind(null, year, versions)}
        initial={tnaFormState(form.items)}
        readOnly={readOnly}
        departments={form.departments.map(({ id, name, staffCount }) => ({ id, name, staffCount }))}
        members={form.staff}
        trainingOptions={buildTrainingOptionsMap(options)}
      />
    </>
  );
}
