"use client";

import Link from "next/link";
import { ScoreCell, StatusPill, type StaffRow } from "@/components/appraisal/ui";
import { appraisalHref } from "@/lib/appraisal";
import { STATUS_RANK, SortTh, sortRows, useColumnSort } from "@/components/appraisal/sort";

type Key = "name" | "second" | "status" | "score";
const secondOf = {
  position: (r: StaffRow) => `${r.pos}${r.grade ? ` · ${r.grade}` : ""}`,
  appraiser: (r: StaffRow) => r.appraiserName,
};

/** A list of staff with status, score and Open / Report buttons (team, division). */
export function StaffTable({
  rows,
  second,
  empty,
}: {
  rows: StaffRow[];
  /** Second column: the position (team list) or the appraiser (division list). */
  second: "position" | "appraiser";
  empty: string;
}) {
  const cols = useColumnSort<Key>(["score"]);
  const shown = sortRows(rows, cols.sort, {
    name: (r) => r.name,
    second: secondOf[second],
    status: (r) => STATUS_RANK[r.status] ?? 0,
    score: (r) => r.score?.total,
  });
  return (
    <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
      <table className="w-full text-sm">
        <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-text-muted">
          <tr>
            <SortTh k="name" sort={cols.sort} onSort={cols.toggle}>
              Staff
            </SortTh>
            <SortTh k="second" sort={cols.sort} onSort={cols.toggle}>
              {second === "position" ? "Position" : "Appraiser"}
            </SortTh>
            <SortTh k="status" sort={cols.sort} onSort={cols.toggle}>
              Status
            </SortTh>
            <SortTh k="score" sort={cols.sort} onSort={cols.toggle}>
              Score
            </SortTh>
            <th className="px-4 py-3" />
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.length === 0 && (
            <tr>
              <td colSpan={5} className="px-4 py-6 text-center text-text-muted">
                {empty}
              </td>
            </tr>
          )}
          {shown.map((r) => (
            <tr key={r.no} className={r.turn ? "bg-primary/5" : "hover:bg-gray-50"}>
              <td className="px-4 py-3">
                <p className="font-medium text-text-primary">{r.name}</p>
                <p className="text-xs text-text-muted">{r.no}</p>
              </td>
              <td className="px-4 py-3 text-text-secondary">{secondOf[second](r)}</td>
              <td className="px-4 py-3">
                <StatusPill status={r.status} turn={r.turn} />
              </td>
              <td className="px-4 py-3">
                <ScoreCell score={r.score} />
              </td>
              <td className="px-4 py-3 text-right whitespace-nowrap">
                {r.canReport && (
                  <Link
                    href={appraisalHref(r.no, r.probation, true)}
                    className="mr-2 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-text-secondary hover:bg-gray-50"
                  >
                    Report
                  </Link>
                )}
                <Link
                  href={appraisalHref(r.no, r.probation)}
                  className={
                    r.turn
                      ? "rounded-lg bg-primary-dark px-3 py-1.5 text-xs font-medium text-white hover:bg-primary"
                      : "rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-text-secondary hover:bg-gray-50"
                  }
                >
                  {r.turn ? "Open" : "View"}
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
