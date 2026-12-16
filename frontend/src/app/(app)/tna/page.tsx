import Link from "next/link";
import { requireSession } from "@/lib/guard";
import { canManageTna } from "@/lib/rbac";
import { api } from "@/lib/api";
import type { TnaTrainingOption } from "@/lib/db-types";
import { TnaForm } from "@/components/training/TnaForm";
import { TnaFilters } from "@/components/training/TnaFilters";
import { ReturnedNote, TnaList, TnaStatusBadge, type SavedTna, type TnaListRow, type TnaPerson } from "@/components/training/TnaParts";
import { buildTrainingOptionsMap, tnaFormState } from "@/lib/tna-options";
import { DownloadTnaReportButton, type TnaReportItem } from "@/components/training/DownloadTnaReportButton";
import { saveTna } from "./actions";

const sent = (r: TnaListRow) => r.status === "PENDING" || r.status === "APPROVED";
const percentOf = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);

function ringColor(percent: number) {
  if (percent >= 80) return "#1D8E72";
  if (percent >= 40) return "#6D3ECD";
  if (percent > 0) return "#e11d48";
  return "#E5EAEC";
}

const RING_RADIUS = 30;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function DepartmentCard({
  id,
  name,
  total,
  submitted,
  approved,
  percent,
  active,
}: {
  id: number;
  name: string;
  total: number;
  submitted: number;
  approved: number;
  percent: number;
  active: boolean;
}) {
  const offset = RING_CIRCUMFERENCE * (1 - percent / 100);
  return (
    <Link
      href={`/tna?departmentId=${id}#staff-list`}
      className={`flex flex-col items-center gap-3 rounded-2xl border bg-surface p-4 text-center shadow-[var(--shadow-card)] transition-all hover:border-primary ${
        active ? "border-primary-dark ring-1 ring-primary bg-primary/5" : "border-border"
      }`}
    >
      <div className="relative h-20 w-20">
        <svg viewBox="0 0 72 72" className="h-20 w-20 -rotate-90">
          <circle cx="36" cy="36" r={RING_RADIUS} fill="none" stroke="#f1f5f9" strokeWidth="7" />
          <circle
            cx="36"
            cy="36"
            r={RING_RADIUS}
            fill="none"
            stroke={ringColor(percent)}
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={RING_CIRCUMFERENCE}
            strokeDashoffset={offset}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-sm font-bold text-text-primary">{percent}%</span>
        </div>
      </div>
      <div>
        <p className="text-xs font-semibold text-text-primary leading-tight line-clamp-2" title={name}>
          {name}
        </p>
        <p className="text-[11px] text-text-muted mt-1">
          {submitted}/{total} submitted{approved > 0 ? ` · ${approved} approved` : ""}
        </p>
      </div>
    </Link>
  );
}

type Search = { q?: string; departmentId?: string; status?: string };

export default async function TnaIndexPage({ searchParams }: { searchParams: Promise<Search> }) {
  const session = await requireSession();
  return canManageTna(session) ? <AdminTna params={await searchParams} /> : <MyTna />;
}

/** HR: every TNA of the year, by department. */
async function AdminTna({ params: { q, departmentId, status } }: { params: Search }) {
  const year = new Date().getFullYear();
  const { departments, rows, reportItems } = await api.get<{
    departments: { id: number; name: string; hod: TnaPerson | null }[];
    rows: TnaListRow[];
    reportItems: TnaReportItem[];
  }>("/api/tna/admin", { year });

  const deptStats = [...departments, { id: 0, name: "Unassigned" }]
    .map((d) => {
      const own = rows.filter((r) => (r.departmentId ?? 0) === d.id);
      const submitted = own.filter(sent).length;
      return {
        id: d.id,
        name: d.name,
        total: own.length,
        submitted,
        approved: own.filter((r) => r.status === "APPROVED").length,
        percent: percentOf(submitted, own.length),
      };
    })
    .filter((d) => d.total > 0);
  const submitted = rows.filter(sent).length;

  const needle = q?.trim().toUpperCase();
  const shown = rows.filter(
    (r) =>
      (!departmentId || (r.departmentId ?? 0) === Number(departmentId)) &&
      (!status || r.status === status) &&
      (!needle || [r.staffName, r.staffNo, r.keyedBy].some((v) => v?.toUpperCase().includes(needle))),
  );
  const deptName = departmentId ? deptStats.find((d) => d.id === Number(departmentId))?.name : null;
  const noHod = departments.filter((d) => !d.hod && rows.some((r) => r.departmentId === d.id)).length;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-semibold text-text-primary">Training Need Analysis</h1>
          <p className="text-text-secondary text-sm mt-1">
            {year} — {submitted} of {rows.length} TNAs submitted ({percentOf(submitted, rows.length)}%)
          </p>
        </div>
        <div className="flex items-center gap-3">
          <DownloadTnaReportButton year={year} rows={rows} items={reportItems} />
          <Link
            href="/tna/summary"
            className="rounded-xl bg-primary-dark hover:bg-primary text-white text-sm font-medium px-4 py-2 transition-colors"
          >
            TNA Summary
          </Link>
        </div>
      </div>

      <p className="mb-6 rounded-xl border border-border bg-surface px-4 py-3 text-sm text-text-secondary">
        Office staff key in their own TNA. Factory staff are covered by one <b>Team TNA</b> per department, keyed in by the supervisors or{" "}
        <Link href="/tna/representatives" className="font-medium text-primary-dark hover:underline">
          whoever you choose
        </Link>
        . The HOD approves.
        {noHod > 0 && ` ${noHod} departments have no HOD yet: there, the supervisor approves until you set one in Organization.`}
      </p>

      <h3 className="text-sm font-semibold text-text-muted uppercase tracking-wide mb-3">Completion by Department</h3>
      <p className="text-xs text-text-muted mb-3">Click a department to see its TNAs below.</p>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 mb-8">
        {deptStats.map((d) => (
          <DepartmentCard key={d.id} {...d} active={departmentId === String(d.id)} />
        ))}
      </div>

      <h3 id="staff-list" className="text-sm font-semibold text-text-muted uppercase tracking-wide mb-3 scroll-mt-4">
        TNA List{deptName ? ` — ${deptName}` : ""}
      </h3>
      <div className="mb-4">
        <TnaFilters departments={departments} />
      </div>
      <p className="text-text-secondary text-sm mb-3">{shown.length} TNA(s)</p>
      <TnaList rows={shown} empty="No TNA matches these filters." />
    </div>
  );
}

/** Everyone else: their own TNA. The staff they look after are on My Team TNA (/tna/team). */
async function MyTna() {
  const year = new Date().getFullYear();
  const h = await api.get<{
    kind: "own" | "team" | null;
    isHod: boolean;
    tna: SavedTna | null;
    approver: TnaPerson | null;
    coveredBy: TnaPerson[];
    trainingOptions: TnaTrainingOption[];
  }>("/api/tna/home", { year });

  const locked = h.tna?.status === "APPROVED" && !h.isHod;
  const approver = h.approver?.staffName ?? "HR";

  return (
    <div>
      <h1 className="text-2xl font-semibold text-text-primary">My TNA — {year}</h1>
      {h.kind === "own" && (
        <div className="mt-4">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-text-secondary">
              {h.isHod
                ? "You are a HOD, so your own TNA is approved when you save it. You can change it any time."
                : locked
                  ? `Approved by ${h.tna?.approvedBy?.staffName ?? "—"}. It can no longer be changed.`
                  : `Fill in the training you need and send it to ${approver} for approval. You can still change it until it is approved.`}
            </p>
            <TnaStatusBadge status={h.tna?.status ?? "NOT_SUBMITTED"} />
          </div>
          <ReturnedNote tna={h.tna} />
          <TnaForm
            action={saveTna.bind(null, year)}
            initial={tnaFormState(h.tna?.items)}
            readOnly={locked}
            submitLabel={h.isHod ? "Save TNA" : h.tna?.status === "PENDING" ? "Save changes" : "Send for approval"}
            confirmText={h.isHod ? "Save your TNA?" : `Send your TNA to ${approver}?`}
            trainingOptions={buildTrainingOptionsMap(h.trainingOptions)}
          />
        </div>
      )}

      {h.kind !== "own" && (
        <div className="mx-auto max-w-lg py-16 text-center">
          <h2 className="mb-2 text-lg font-semibold text-text-primary">You don&apos;t need to fill this in</h2>
          <p className="text-sm text-text-secondary">
            {h.kind === "team"
              ? `Your training needs are keyed in for your whole team by ${
                  h.coveredBy.map((p) => p.staffName).join(" or ") || "your supervisor"
                }. Tell them which training you need.`
              : "Speak to your supervisor if you have training needs to raise."}
          </p>
        </div>
      )}
    </div>
  );
}
