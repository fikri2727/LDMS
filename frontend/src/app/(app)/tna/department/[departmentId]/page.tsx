import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { api } from "@/lib/api";
import type { TnaTrainingOption } from "@/lib/db-types";
import { TnaReopen } from "@/components/training/TnaReopen";
import { DepartmentTnaForm, TnaStatusBadge, type TnaFormModel, type TnaPerson, type TnaRowStatus } from "@/components/training/TnaParts";
import { fmtDate } from "@/lib/appraisal";

/** One department's TNA: to read after it is submitted, and for HR to key in or reopen. */
export default async function DepartmentTnaPage({
  params,
  searchParams,
}: {
  params: Promise<{ departmentId: string }>;
  searchParams: Promise<{ year?: string }>;
}) {
  const departmentId = Number((await params).departmentId);
  const t = await api.get<{
    year: number;
    openYear: number;
    open: boolean;
    form: TnaFormModel;
    status: TnaRowStatus;
    keyedBy: TnaPerson | null;
    submittedAt: Date | null;
    canReopen: boolean;
    trainingOptions: TnaTrainingOption[];
  }>(`/api/tna/department/${departmentId}`, { year: Number((await searchParams).year) || undefined }, { on403: "/tna" });
  const { year, open } = t;
  const submitted = t.status === "SUBMITTED";
  const department = t.form.departments[0];

  return (
    <div>
      <Link href={year === t.openYear ? "/tna" : `/tna?year=${year}`} className="flex items-center gap-1.5 text-sm text-text-secondary hover:text-text-primary mb-4">
        <ArrowLeft size={15} /> Back to TNA
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-xl font-semibold text-text-primary">
            {department.name} — TNA {year}
          </h1>
          <p className="text-sm text-text-secondary mt-1">
            {department.staffCount} staff
            {t.keyedBy ? ` · ${submitted ? "Submitted" : "Last saved"} by ${t.keyedBy.staffName}` : ""}
            {submitted ? ` on ${fmtDate(t.submittedAt)}` : ""}
          </p>
        </div>
        <TnaStatusBadge status={t.status} />
      </div>
      {!open && (
        <p className="mb-6 rounded-xl border border-border bg-gray-50 px-4 py-3 text-sm text-text-secondary">
          The {year} TNA is closed, so this can only be read.
        </p>
      )}
      {t.canReopen && <TnaReopen departmentId={departmentId} year={year} />}
      <DepartmentTnaForm form={t.form} year={year} readOnly={submitted || !open} options={t.trainingOptions} />
    </div>
  );
}
