"use client";

import { useState } from "react";
import { StaffTable, type StaffRow } from "@/components/appraisal/ui";
import { STATUS_LABEL } from "@/lib/appraisal";

/** My team, with "Everyone / Waiting for me" and counts per step. Waiting-for-me rows first. */
export function TeamTable({ rows }: { rows: StaffRow[] }) {
  const [only, setOnly] = useState(false);
  const counts = rows.reduce<Record<string, number>>((c, r) => ({ ...c, [r.status]: (c[r.status] ?? 0) + 1 }), {});
  const sorted = [...rows].sort((a, b) => Number(b.turn) - Number(a.turn));
  const shown = only ? sorted.filter((r) => r.turn) : sorted;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-xl border border-border bg-gray-50 p-0.5">
          {[
            [false, "Everyone"],
            [true, "Waiting for me"],
          ].map(([v, l]) => (
            <button
              key={String(v)}
              type="button"
              aria-pressed={only === v}
              onClick={() => setOnly(v as boolean)}
              className={`rounded-lg px-3 py-1 text-xs font-medium ${only === v ? "bg-primary-dark text-white" : "text-text-muted hover:text-text-primary"}`}
            >
              {l}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 text-xs text-text-muted">
          {Object.keys(STATUS_LABEL)
            .filter((k) => counts[k])
            .map((k) => (
              <span key={k} className="rounded-full bg-gray-100 px-2.5 py-0.5">
                <b className="text-text-primary">{counts[k]}</b> {STATUS_LABEL[k]}
              </span>
            ))}
        </div>
      </div>
      <StaffTable
        rows={shown}
        second={{ label: "Position", value: (r) => `${r.pos}${r.grade ? ` · ${r.grade}` : ""}` }}
        empty="Nothing is waiting for you."
      />
    </div>
  );
}
