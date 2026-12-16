"use client";

import { useState } from "react";

export interface TeamMember {
  id: number;
  staffNo: string;
  staffName: string;
  departmentId: number | null;
}

export interface TnaDepartment {
  id: number;
  name: string;
  staffCount: number;
}

const code = (name: string) => name.split(" - ")[0].trim();

/**
 * Under each training: which departments it is for (only when the form covers several; nothing chosen = all),
 * and, if they like, which people.
 */
export function TnaWho({
  departments,
  members,
  departmentIds,
  staffIds,
  readOnly,
  onChange,
}: {
  departments: TnaDepartment[];
  members: TeamMember[];
  departmentIds: number[];
  staffIds: number[];
  readOnly: boolean;
  onChange: (patch: { departmentIds?: number[]; staffIds?: number[] }) => void;
}) {
  const [open, setOpen] = useState<"departments" | "names" | null>(null);
  const [q, setQ] = useState("");
  const several = departments.length > 1;
  const inDepts = departmentIds.length ? new Set(departmentIds) : new Set(departments.map((d) => d.id));
  const ticked = new Set(staffIds);
  const pool = members.filter((m) => ticked.has(m.id) || (m.departmentId !== null && inDepts.has(m.departmentId)));
  const needle = q.trim().toUpperCase();
  const shown = pool.filter((m) => !needle || m.staffName.toUpperCase().includes(needle) || m.staffNo.includes(needle));
  const allTicked = pool.length > 0 && pool.every((m) => ticked.has(m.id));
  const names = members.filter((m) => ticked.has(m.id)).map((m) => m.staffName);
  const deptNames = departments.filter((d) => inDepts.has(d.id)).map((d) => code(d.name));
  const deptOf = new Map(departments.map((d) => [d.id, code(d.name)]));

  function toggleDepartment(id: number) {
    const next = new Set(inDepts);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    const ids = departments.filter((d) => next.has(d.id)).map((d) => d.id);
    onChange({
      // Everything or nothing ticked = all departments.
      departmentIds: ids.length === departments.length ? [] : ids,
      staffIds: ids.length ? staffIds.filter((s) => next.has(members.find((m) => m.id === s)?.departmentId ?? -1)) : staffIds,
    });
  }

  const link = "text-xs font-medium text-primary-dark hover:underline";
  return (
    <div className="space-y-2 rounded-xl bg-gray-50 px-3 py-2 text-sm">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
        {several && (
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-text-primary">For</span>
            <span className="text-text-secondary">
              {departmentIds.length ? deptNames.join(", ") : `all ${departments.length} departments`}
            </span>
            {!readOnly && (
              <button type="button" onClick={() => setOpen(open === "departments" ? null : "departments")} className={link}>
                {open === "departments" ? "Done" : "Change"}
              </button>
            )}
          </span>
        )}
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-text-primary">Names</span>
          {!readOnly && pool.length > 0 && (
            <label className="flex items-center gap-1.5 text-text-primary">
              <input
                type="checkbox"
                checked={allTicked}
                ref={(el) => {
                  if (el) el.indeterminate = ticked.size > 0 && !allTicked;
                }}
                onChange={(e) => onChange({ staffIds: e.target.checked ? pool.map((m) => m.id) : [] })}
                className="accent-primary-dark"
              />
              All names ({pool.length})
            </label>
          )}
          <span className="text-text-secondary">
            {!readOnly && allTicked
              ? ""
              : names.length
              ? `${names.slice(0, readOnly ? names.length : 4).join(", ")}${!readOnly && names.length > 4 ? ` and ${names.length - 4} more` : ""}`
              : readOnly
                ? "not given"
                : "optional"}
          </span>
          {!readOnly && (
            <button type="button" onClick={() => setOpen(open === "names" ? null : "names")} className={link}>
              {open === "names" ? "Done" : "Choose people"}
            </button>
          )}
        </span>
      </div>

      {open === "departments" && !readOnly && (
        <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
          <label className="flex items-center gap-2 font-medium text-text-primary sm:col-span-2 lg:col-span-3">
            <input
              type="checkbox"
              checked={!departmentIds.length}
              onChange={(e) => onChange({ departmentIds: e.target.checked ? [] : [departments[0].id], staffIds: [] })}
              className="accent-primary-dark"
            />
            All departments
          </label>
          {departments.map((d) => (
            <label key={d.id} className="flex items-center gap-2 text-text-secondary">
              <input type="checkbox" checked={inDepts.has(d.id)} onChange={() => toggleDepartment(d.id)} className="accent-primary-dark" />
              <span className="truncate">{d.name}</span>
            </label>
          ))}
        </div>
      )}

      {open === "names" && !readOnly && (
        <div>
          <p className="mb-2 text-xs text-text-muted">Tick people only if it is just for them. Leave it empty if it is for the department.</p>
          {pool.length > 8 && (
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Find a name or staff no."
              className="mb-2 w-full max-w-xs rounded-lg border border-border bg-surface px-2.5 py-1.5 text-sm"
            />
          )}
          <div className="grid max-h-56 gap-x-4 gap-y-1 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((m) => (
              <label key={m.id} className="flex items-center gap-2 text-text-secondary">
                <input
                  type="checkbox"
                  checked={ticked.has(m.id)}
                  onChange={(e) => onChange({ staffIds: e.target.checked ? [...staffIds, m.id] : staffIds.filter((i) => i !== m.id) })}
                  className="accent-primary-dark"
                />
                <span className="truncate">
                  {m.staffName}{" "}
                  <span className="text-text-muted">
                    ({m.staffNo}
                    {several && m.departmentId ? ` · ${deptOf.get(m.departmentId) ?? ""}` : ""})
                  </span>
                </span>
              </label>
            ))}
            {shown.length === 0 && <p className="text-xs text-text-muted">No staff match.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
