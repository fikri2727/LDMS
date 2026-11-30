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
  | "trainingTitle"
  | "hod"
  | "periodStart"
  | "periodEnd"
  | "status"
  | "action";

/** Default order (also "No."): ready to evaluate first, oldest period first; locked ones after. */
const defaultOrder = (a: PendingPmeRow, b: PendingPmeRow) =>
  Number(b.due) - Number(a.due) || a.periodEnd.localeCompare(b.periodEnd);

const SORT_ACCESSORS: Record<Exclude<SortKey, "no">, (r: PendingPmeRow) => string> = {
  // "0" = Evaluate (open), "1" = locked; the period end breaks ties so the oldest comes first.
  action: (r) => `${r.due ? 0 : 1}${r.periodEnd}`,
  hod: (r) => r.hodName ?? "\uffff",
  staffName: (r) => r.staffName,
  staffNo: (r) => r.staffNo,
  trainingTitle: (r) => r.trainingTitle,
  periodStart: (r) => r.periodStart,
  periodEnd: (r) => r.periodEnd,
  status: (r) => PME_STATUS_LABELS[r.status] ?? r.status,
};

export function PendingPmeTable({
  rows,
  showHod = false,
  emptyLabel = "Nothing to evaluate right now.",
}: {
  rows: PendingPmeRow[];
  showHod?: boolean;
  emptyLabel?: string;
}) {
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>("asc");

  const sorted = useMemo(() => {
    let copy: PendingPmeRow[];
    if (!sortKey || sortKey === "no") {
      copy = [...rows].sort(defaultOrder);
    } else {
      const accessor = SORT_ACCESSORS[sortKey];
      copy = [...rows].sort((a, b) => accessor(a).localeCompare(accessor(b)) || defaultOrder(a, b));
    }
    if (sortDir === "desc") copy.reverse();
    return copy;
  }, [rows, sortKey, sortDir]);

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
    <div className="bg-surface rounded-2xl border border-border overflow-x-auto mb-8">
      <table className="w-full text-sm">
        <thead className="bg-gray-50 text-left text-text-muted text-xs uppercase tracking-wide">
          <tr>
            <SortableTh label="No." active={sortKey === "no"} dir={sortDir} onClick={() => toggleSort("no")} className="px-4 py-3" />
            <SortableTh label="Name" active={sortKey === "staffName"} dir={sortDir} onClick={() => toggleSort("staffName")} className="px-4 py-3" />
            <SortableTh label="Staff No." active={sortKey === "staffNo"} dir={sortDir} onClick={() => toggleSort("staffNo")} className="px-4 py-3" />
            <SortableTh label="Training Title" active={sortKey === "trainingTitle"} dir={sortDir} onClick={() => toggleSort("trainingTitle")} className="px-4 py-3" />
            {showHod && (
              <SortableTh label="HOD / Supervisor" active={sortKey === "hod"} dir={sortDir} onClick={() => toggleSort("hod")} className="px-4 py-3" />
            )}
            <SortableTh label="Evaluation Period Start" active={sortKey === "periodStart"} dir={sortDir} onClick={() => toggleSort("periodStart")} className="px-4 py-3" />
            <SortableTh label="Evaluation Period End" active={sortKey === "periodEnd"} dir={sortDir} onClick={() => toggleSort("periodEnd")} className="px-4 py-3" />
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
              <td className="px-4 py-3 text-text-secondary">{r.trainingTitle}</td>
              {showHod && <td className="px-4 py-3 text-text-secondary">{r.hodName ?? "— (not assigned)"}</td>}
              <td className="px-4 py-3 text-text-secondary">{format(new Date(r.periodStart), "yyyy-MM-dd")}</td>
              <td className="px-4 py-3 text-text-secondary">{format(new Date(r.periodEnd), "yyyy-MM-dd")}</td>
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
        </tbody>
      </table>
    </div>
  );
}
