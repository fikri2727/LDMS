"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Pencil, Lock } from "lucide-react";
import { format } from "date-fns";
import { PME_STATUS_LABELS } from "@/lib/labels";
import { SortableTh, type SortDir } from "@/components/ui/SortableTh";

export interface PendingPmeRow {
  id: number;
  staffName: string;
  staffNo: string;
  /** The staff member's department when the PME was created. */
  department?: string;
  trainingTitle: string;
  status: string;
  periodStart: string;
  periodEnd: string;
  due: boolean;
  /** Admin "waiting on HOD" list: whose name the evaluation is recorded under. */
  hodName?: string;
}

type SortKey =
  | "no"
  | "staffName"
  | "staffNo"
  | "department"
  | "trainingTitle"
  | "hod"
  | "periodStart"
  | "periodEnd"
  | "waiting"
  | "status"
  | "action";

/** Days since the evaluation period ended (0 while it is still running). */
function daysWaiting(r: PendingPmeRow): number {
  if (!r.due) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(r.periodEnd).getTime()) / 86_400_000));
}

const NONE = "— (not assigned)";
const deptOf = (r: PendingPmeRow) => r.department || "No department";

interface DeptGroup {
  name: string;
  count: number;
  hods: string[];
  oldest: number;
}

/**
 * The department ranking above the table: who has the most staff still waiting for their HOD.
 * Each row is a filter button, so picking a department shows exactly the list to give that HOD.
 */
function WaitingByDepartment({
  rows,
  selected,
  onSelect,
}: {
  rows: PendingPmeRow[];
  selected: string;
  onSelect: (dept: string) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const groups = useMemo(() => {
    const m = new Map<string, DeptGroup>();
    for (const r of rows) {
      const g = m.get(deptOf(r)) ?? { name: deptOf(r), count: 0, hods: [], oldest: 0 };
      g.count += 1;
      const h = r.hodName ?? NONE;
      if (!g.hods.includes(h)) g.hods.push(h);
      g.oldest = Math.max(g.oldest, daysWaiting(r));
      m.set(g.name, g);
    }
    return [...m.values()].sort((a, b) => b.count - a.count || b.oldest - a.oldest || a.name.localeCompare(b.name));
  }, [rows]);
  const max = groups[0]?.count ?? 1;
  const LIMIT = 8;
  const visible = showAll || groups.length <= LIMIT ? groups : groups.slice(0, LIMIT);
  // Keep a picked department visible even when the list is shortened.
  if (selected && !visible.some((g) => g.name === selected)) {
    const g = groups.find((x) => x.name === selected);
    if (g) visible.push(g);
  }

  return (
    <section aria-label="Waiting by department" className="bg-surface rounded-2xl border border-border p-4 mb-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
        <h4 className="text-sm font-semibold text-text-primary">Waiting by department</h4>
        <p className="text-xs text-text-muted">Pick a department to see the staff its HOD still has to evaluate.</p>
      </div>
      <ul className="space-y-1">
        {visible.map((g) => {
          const on = selected === g.name;
          return (
            <li key={g.name}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onSelect(on ? "" : g.name)}
                className={`group grid w-full grid-cols-[minmax(0,15rem)_1fr_auto] items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  on ? "bg-primary/10 ring-1 ring-primary/40" : "hover:bg-gray-50"
                }`}
              >
                <span className="min-w-0">
                  <span className={`block truncate text-sm ${on ? "font-semibold text-primary-dark" : "font-medium text-text-primary"}`}>
                    {g.name}
                  </span>
                  <span className="block truncate text-xs text-text-muted">HOD: {g.hods.join(", ")}</span>
                </span>
                <span className="h-2.5 overflow-hidden rounded-full bg-gray-100" aria-hidden="true">
                  <span
                    className={`block h-full rounded-full ${on ? "bg-primary-dark" : "bg-primary group-hover:bg-primary-dark"}`}
                    style={{ width: `${Math.max(6, (g.count / max) * 100)}%` }}
                  />
                </span>
                <span className="text-right text-sm tabular-nums">
                  <b className="font-semibold text-text-primary">{g.count}</b>
                  <span className="text-text-muted"> waiting</span>
                  {g.oldest > 0 && <span className="block text-xs text-amber-700">oldest {g.oldest} days</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {groups.length > LIMIT && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="mt-2 px-3 text-sm font-medium text-primary-dark hover:underline"
        >
          {showAll ? "Show top 8 only" : `Show all ${groups.length} departments`}
        </button>
      )}
    </section>
  );
}

/** Default order (also "No."): ready to evaluate first, oldest period first; locked ones after. */
const defaultOrder = (a: PendingPmeRow, b: PendingPmeRow) =>
  Number(b.due) - Number(a.due) || a.periodEnd.localeCompare(b.periodEnd);

const SORT_ACCESSORS: Record<Exclude<SortKey, "no">, (r: PendingPmeRow) => string> = {
  // "0" = Evaluate (open), "1" = locked; the period end breaks ties so the oldest comes first.
  action: (r) => `${r.due ? 0 : 1}${r.periodEnd}`,
  hod: (r) => r.hodName ?? "\uffff",
  staffName: (r) => r.staffName,
  staffNo: (r) => r.staffNo,
  department: (r) => deptOf(r),
  trainingTitle: (r) => r.trainingTitle,
  periodStart: (r) => r.periodStart,
  periodEnd: (r) => r.periodEnd,
  waiting: (r) => String(daysWaiting(r)).padStart(6, "0"),
  status: (r) => PME_STATUS_LABELS[r.status] ?? r.status,
};

export function PendingPmeTable({
  rows,
  showHod = false,
  showFilters = false,
  emptyLabel = "Nothing to evaluate right now.",
}: {
  rows: PendingPmeRow[];
  showHod?: boolean;
  /** Department ranking + HOD filter, with Department and Waiting columns (the admin "waiting on HOD" list). */
  showFilters?: boolean;
  emptyLabel?: string;
}) {
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [dept, setDept] = useState("");
  const [hod, setHod] = useState("");

  const hodOptions = useMemo(() => [...new Set(rows.map((r) => r.hodName ?? NONE))].sort(), [rows]);
  const filtered = useMemo(
    () => rows.filter((r) => (!dept || deptOf(r) === dept) && (!hod || (r.hodName ?? NONE) === hod)),
    [rows, dept, hod],
  );

  const sorted = useMemo(() => {
    let copy: PendingPmeRow[];
    if (!sortKey || sortKey === "no") {
      copy = [...filtered].sort(defaultOrder);
    } else {
      const accessor = SORT_ACCESSORS[sortKey];
      copy = [...filtered].sort((a, b) => accessor(a).localeCompare(accessor(b)) || defaultOrder(a, b));
    }
    if (sortDir === "desc") copy.reverse();
    return copy;
  }, [filtered, sortKey, sortDir]);
  const selectCls = (on: boolean) =>
    `rounded-lg border px-2 py-1.5 text-sm max-w-72 ${on ? "border-primary bg-primary/5 text-primary-dark" : "border-border bg-surface"}`;

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  }

  if (rows.length === 0) {
    return <p className="text-sm text-text-muted mb-6">{emptyLabel}</p>;
  }

  return (
    <>
    {showFilters && <WaitingByDepartment rows={rows} selected={dept} onSelect={setDept} />}
    {showFilters && (
      <div className="flex flex-wrap items-end gap-2 mb-3">
        {dept && (
          <p className="self-center text-sm text-text-primary">
            Showing <b className="font-semibold">{dept}</b>
          </p>
        )}
        <label className="block">
          <span className="block text-[11px] font-medium text-text-muted mb-0.5">HOD / Supervisor</span>
          <select aria-label="Filter by HOD" value={hod} onChange={(e) => setHod(e.target.value)} className={selectCls(!!hod)}>
            <option value="">All HODs</option>
            {hodOptions.map((h) => (
              <option key={h} value={h}>
                {h}
              </option>
            ))}
          </select>
        </label>
        {(dept || hod) && (
          <button
            type="button"
            onClick={() => {
              setDept("");
              setHod("");
            }}
            className="rounded-lg border border-border px-2.5 py-1.5 text-sm text-text-secondary hover:bg-gray-50"
          >
            Clear filters
          </button>
        )}
        <span role="status" aria-atomic="true" className="ml-auto self-center text-sm text-text-muted">
          {dept || hod
            ? `${filtered.length} of ${rows.length} evaluations waiting`
            : `${rows.length} evaluations waiting`}
        </span>
      </div>
    )}
    <div className="bg-surface rounded-2xl border border-border overflow-x-auto mb-8">
      <table className="w-full text-sm">
        <thead className="bg-gray-50 text-left text-text-muted text-xs uppercase tracking-wide">
          <tr>
            <SortableTh label="No." active={sortKey === "no"} dir={sortDir} onClick={() => toggleSort("no")} className="px-4 py-3" />
            <SortableTh label="Name" active={sortKey === "staffName"} dir={sortDir} onClick={() => toggleSort("staffName")} className="px-4 py-3" />
            <SortableTh label="Staff No." active={sortKey === "staffNo"} dir={sortDir} onClick={() => toggleSort("staffNo")} className="px-4 py-3" />
            {showFilters && (
              <SortableTh label="Department" active={sortKey === "department"} dir={sortDir} onClick={() => toggleSort("department")} className="px-4 py-3" />
            )}
            <SortableTh label="Training Title" active={sortKey === "trainingTitle"} dir={sortDir} onClick={() => toggleSort("trainingTitle")} className="px-4 py-3" />
            {showHod && (
              <SortableTh label="HOD / Supervisor" active={sortKey === "hod"} dir={sortDir} onClick={() => toggleSort("hod")} className="px-4 py-3" />
            )}
            <SortableTh label="Evaluation Period Start" active={sortKey === "periodStart"} dir={sortDir} onClick={() => toggleSort("periodStart")} className="px-4 py-3" />
            <SortableTh label="Evaluation Period End" active={sortKey === "periodEnd"} dir={sortDir} onClick={() => toggleSort("periodEnd")} className="px-4 py-3" />
            {showFilters && (
              <SortableTh label="Waiting" active={sortKey === "waiting"} dir={sortDir} onClick={() => toggleSort("waiting")} className="px-4 py-3" />
            )}
            <SortableTh label="Evaluation Status" active={sortKey === "status"} dir={sortDir} onClick={() => toggleSort("status")} className="px-4 py-3" />
            <SortableTh label="Action" active={sortKey === "action"} dir={sortDir} onClick={() => toggleSort("action")} className="px-4 py-3" />
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {sorted.map((r, i) => (
            <tr key={r.id} className="hover:bg-gray-50">
              <td className="px-4 py-3 text-text-muted">{i + 1}</td>
              <td className="px-4 py-3 text-text-primary">{r.staffName}</td>
              <td className="px-4 py-3 text-text-secondary">{r.staffNo}</td>
              {showFilters && <td className="px-4 py-3 text-text-secondary">{deptOf(r)}</td>}
              <td className="px-4 py-3 text-text-secondary">{r.trainingTitle}</td>
              {showHod && <td className="px-4 py-3 text-text-secondary">{r.hodName ?? "— (not assigned)"}</td>}
              <td className="px-4 py-3 text-text-secondary">{format(new Date(r.periodStart), "yyyy-MM-dd")}</td>
              <td className="px-4 py-3 text-text-secondary">{format(new Date(r.periodEnd), "yyyy-MM-dd")}</td>
              {showFilters && (
                <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                  {daysWaiting(r) > 0 ? (
                    <span className={daysWaiting(r) >= 30 ? "font-medium text-amber-700" : "text-text-secondary"}>
                      {daysWaiting(r)} days
                    </span>
                  ) : (
                    <span className="text-text-muted">—</span>
                  )}
                </td>
              )}
              <td className="px-4 py-3">
                <span className="inline-flex rounded-full bg-gray-100 text-text-secondary text-xs font-medium px-2.5 py-1">
                  {PME_STATUS_LABELS[r.status]}
                </span>
              </td>
              <td className="px-4 py-3">
                {r.due ? (
                  <Link
                    href={`/training/pme/${r.id}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-primary-dark hover:bg-primary text-white text-xs font-medium px-3 py-1.5 transition-colors"
                  >
                    <Pencil size={13} /> Evaluate
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled
                    title="Evaluation period has not ended yet"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 text-white text-xs font-medium px-3 py-1.5 opacity-90 cursor-not-allowed"
                  >
                    <Lock size={13} /> Evaluate
                  </button>
                )}
              </td>
            </tr>
          ))}
          {sorted.length === 0 && (
            <tr>
              <td colSpan={20} className="px-4 py-6 text-center text-text-muted">
                No pending evaluations for this filter.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
    </>
  );
}
