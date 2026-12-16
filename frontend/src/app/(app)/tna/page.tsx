import Link from "next/link";
import { requireSession } from "@/lib/guard";
import { canManageTna } from "@/lib/rbac";
import { api } from "@/lib/api";
import type { TnaTrainingOption } from "@/lib/db-types";
import { TNA_STATUS_LABELS } from "@/lib/labels";
import { fmtDate } from "@/lib/appraisal";
import { TnaFilters } from "@/components/training/TnaFilters";
import { YearPicker } from "@/components/ui/YearPicker";
import { TnaYearControl } from "@/components/training/TnaYearControl";
import { DepartmentTnaForm, TnaStatusBadge, type TnaFormModel, type TnaListRow, type TnaPerson, type TnaYears } from "@/components/training/TnaParts";
import { DownloadTnaReportButton, type TnaReportItem } from "@/components/training/DownloadTnaReportButton";

type Search = { q?: string; departmentId?: string; status?: string; year?: string };

export default async function TnaIndexPage({ searchParams }: { searchParams: Promise<Search> }) {
  const session = await requireSession();
  return canManageTna(session) ? <AdminTna params={await searchParams} /> : <MyDepartments />;
}

const BAR: Record<string, string> = { SUBMITTED: "#1D8E72", RETURNED: "#f59e0b", DRAFT: "#6D3ECD", NOT_STARTED: "#E5EAEC" };

/** HR: every department's TNA of the open year, or of an earlier one to look back at. */
async function AdminTna({ params: { q, departmentId, status, year: asked } }: { params: Search }) {
  const { year, openYear, closed, years, rows, reportItems } = await api.get<TnaYears & { rows: TnaListRow[]; reportItems: TnaReportItem[] }>(
    "/api/tna/admin",
    { year: Number(asked) || undefined },
  );
  const current = year === openYear;
  const open = current && !closed;
  const yearQuery = current ? "" : `?year=${year}`;
  const count = (s: string) => rows.filter((r) => r.status === s).length;
  const noKeyer = open ? rows.filter((r) => r.keyers.length === 0) : [];
  const needle = q?.trim().toUpperCase();
  const shown = rows.filter(
    (r) =>
      (!departmentId || r.departmentId === Number(departmentId)) &&
      (!status || r.status === status) &&
      (!needle ||
        r.department.toUpperCase().includes(needle) ||
        [r.hod, ...r.keyers].some((p) => p && (p.staffName.toUpperCase().includes(needle) || p.staffNo.includes(needle)))),
  );

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-semibold text-text-primary">Training Need Analysis</h1>
          <p className="text-text-secondary text-sm mt-1">One TNA per department for {year}, filled in by its HOD.{open ? "" : " Closed: read only."}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <YearPicker years={years} year={year} current={openYear} />
          <DownloadTnaReportButton year={year} rows={rows} items={reportItems} />
          <Link
            href={`/tna/summary${yearQuery}`}
            className="rounded-xl bg-primary-dark hover:bg-primary text-white text-sm font-medium px-4 py-2 transition-colors"
          >
            TNA Summary
          </Link>
        </div>
      </div>

      <TnaYearControl key={`${openYear}-${closed}-${year}`} openYear={openYear} closed={closed} suggest={current && !closed ? openYear + 1 : year} unfinished={current ? rows.length - count("SUBMITTED") : 0} />

      <div className="mb-6 rounded-2xl border border-border bg-surface p-5">
        <p className="text-xl font-semibold text-text-primary">
          {count("SUBMITTED")} of {rows.length} departments submitted
        </p>
        <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-gray-100">
          {Object.keys(BAR).map((s) => (
            <span key={s} style={{ width: `${(count(s) / Math.max(rows.length, 1)) * 100}%`, background: BAR[s] }} />
          ))}
        </div>
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-text-secondary">
          {Object.keys(BAR).map((s) => (
            <li key={s} className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: BAR[s] }} />
              {TNA_STATUS_LABELS[s]} <b className="text-text-primary">{count(s)}</b>
            </li>
          ))}
        </ul>
        {noKeyer.length > 0 && (
          <p className="mt-3 text-sm text-amber-700">
            Nobody to key it in yet: {noKeyer.map((r) => r.department).join(", ")}.{" "}
            <Link href="/tna/representatives" className="font-medium underline">
              Choose someone
            </Link>
          </p>
        )}
      </div>

      <div className="mb-4">
        <TnaFilters departments={rows.map((r) => ({ id: r.departmentId, name: r.department }))} />
      </div>
      <p className="text-text-secondary text-sm mb-3">{shown.length} department(s)</p>
      <div className="bg-surface rounded-2xl border border-border overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-text-muted text-xs uppercase tracking-wide">
            <tr>
              <th className="px-4 py-3 font-medium">Department</th>
              <th className="px-4 py-3 font-medium">Keyed in by</th>
              <th className="px-4 py-3 font-medium">Training needs</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Submitted</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {shown.map((r) => (
              <tr key={r.departmentId} className="hover:bg-gray-50">
                <td className="px-4 py-3">
                  <p className="font-medium text-text-primary">{r.department}</p>
                  <p className="text-xs text-text-muted">{r.staffCount} staff</p>
                </td>
                <td className="px-4 py-3 text-text-secondary">
                  {open ? (
                    <>
                      {r.keyers.map((k) => k.staffName).join(", ") || <span className="text-amber-700">Nobody yet</span>}
                      {r.keyers.length > 0 && <p className="text-xs text-text-muted">{r.chosen ? "Chosen by HR" : "HOD"}</p>}
                    </>
                  ) : (
                    (r.keyedBy ?? "—")
                  )}
                </td>
                <td className="px-4 py-3 tabular-nums text-text-secondary">{r.items || "—"}</td>
                <td className="px-4 py-3">
                  <TnaStatusBadge status={r.status} />
                </td>
                <td className="px-4 py-3 text-text-secondary">{fmtDate(r.submittedAt) || "—"}</td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <Link
                    href={`/tna/department/${r.departmentId}${yearQuery}`}
                    className="rounded-xl border border-border px-3 py-1.5 text-xs font-medium text-text-secondary hover:bg-gray-50"
                  >
                    {r.status === "SUBMITTED" || !open ? "View" : "Open"}
                  </Link>
                </td>
              </tr>
            ))}
            {shown.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-text-muted">
                  No departments match these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** A HOD (or whoever HR chose): one form for all their departments. Everyone else: who does it for theirs. */
async function MyDepartments() {
  const { year, closed, departments, form, trainingOptions, keyedInBy } = await api.get<{
    year: number;
    closed: boolean;
    departments: TnaListRow[];
    form: TnaFormModel | null;
    trainingOptions: TnaTrainingOption[];
    keyedInBy: TnaPerson[];
  }>("/api/tna/home");

  if (!form && departments.length === 0)
    return (
      <div className="mx-auto max-w-lg py-16 text-center">
        <h1 className="mb-2 text-xl font-semibold text-text-primary">Training Need Analysis</h1>
        <p className="text-sm text-text-secondary">
          You don&apos;t need to fill this in. {keyedInBy.map((p) => p.staffName).join(" or ") || "Your HOD"} does it for your whole
          department. Tell them which training you need.
        </p>
      </div>
    );

  const several = (form?.departments.length ?? 0) > 1;
  return (
    <div>
      <h1 className="text-2xl font-semibold text-text-primary">Training Need Analysis — {year}</h1>
      {form ? (
        <>
          <p className="mt-1 text-sm text-text-secondary">
            {several
              ? `One form for all your ${form.departments.length} departments. Each training is for all of them unless you change it.`
              : `For ${form.departments[0].name}. Leave a section empty if you need nothing there.`}
          </p>
          {several && (
            <ul className="mt-3 flex flex-wrap gap-2">
              {form.departments.map((d) => (
                <li key={d.id} className="rounded-full border border-border bg-surface px-3 py-1 text-xs text-text-secondary">
                  {d.name} <span className="text-text-muted">({d.staffCount})</span>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : closed ? (
        <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <b>The {year} TNA is closed.</b> Nothing can be keyed in or changed now. If yours is not finished, please contact HR.
        </p>
      ) : (
        <p className="mt-1 text-sm text-text-secondary">All done. Thank you. If something needs to change, ask HR to reopen it.</p>
      )}

      {departments.length > 0 && (
        <div className="mt-6 divide-y divide-border rounded-2xl border border-border bg-surface">
          {departments.map((d) => (
            <div key={d.departmentId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
              <div>
                <p className="font-medium text-text-primary">{d.department}</p>
                <p className="text-xs text-text-muted">
                  {d.status === "SUBMITTED"
                    ? `${d.items} training need(s) · submitted by ${d.keyedBy ?? "—"}`
                    : closed
                      ? "Not submitted before the TNA was closed"
                      : `HR asked ${d.keyers.map((k) => k.staffName).join(" or ")} to key this in`}
                </p>
              </div>
              <span className="flex items-center gap-3">
                <TnaStatusBadge status={d.status} />
                <Link
                  href={`/tna/department/${d.departmentId}`}
                  className="rounded-xl border border-border px-3 py-1.5 text-xs font-medium text-text-secondary hover:bg-gray-50"
                >
                  {d.status === "SUBMITTED" || closed ? "View" : "Open"}
                </Link>
              </span>
            </div>
          ))}
        </div>
      )}

      {form && (
        <div className="mt-6">
          {/* A different set of departments (some submitted or reopened) starts the form fresh. */}
          <DepartmentTnaForm
            key={`${year}:${form.departments.map((d) => d.id).join("-")}`}
            form={form}
            year={year}
            readOnly={false}
            options={trainingOptions}
          />
        </div>
      )}
    </div>
  );
}
