"use client";

import { useMemo, useState } from "react";
import { Pencil, UserPlus } from "lucide-react";
import { SortTh, sortRows, useColumnSort } from "@/components/appraisal/sort";
import { EmployeeMasterAdd } from "./EmployeeMasterAdd";
import { EmployeeMasterEdit } from "./EmployeeMasterEdit";

export interface MasterRow {
  employeeNo: string;
  fullName: string;
  department: string | null;
  jobPosition: string | null;
  jobGrade: string | null;
  category: string | null;
  employmentType: string | null;
  status: string | null;
  supervisorNo: string | null;
  supervisorName: string | null;
  inAppraisal: boolean;
  inLdms: boolean;
}

type Show = "working" | "appraisal" | "resigned" | "all";

const SHOW_LABELS: Record<Show, string> = {
  working: "Active",
  appraisal: "In Appraisal",
  resigned: "Resigned",
  all: "All",
};

type SortKey = "no" | "name" | "department" | "position" | "type" | "status" | "supervisor" | "ldms" | "appraisal";

const position = (r: MasterRow) => [r.jobPosition, r.jobGrade].filter(Boolean).join(" · ");
const staffType = (r: MasterRow) => [r.category, r.employmentType].filter(Boolean).join(" · ");

const COLUMNS: { key: SortKey; label: string; value: (r: MasterRow) => string | null }[] = [
  { key: "no", label: "Employee No.", value: (r) => r.employeeNo },
  { key: "name", label: "Name", value: (r) => r.fullName },
  { key: "department", label: "Department", value: (r) => r.department },
  { key: "position", label: "Position / Grade", value: position },
  { key: "type", label: "Type", value: staffType },
  { key: "status", label: "Status", value: (r) => r.status },
  { key: "supervisor", label: "Supervisor", value: (r) => r.supervisorName ?? r.supervisorNo },
  { key: "ldms", label: "LDMS", value: (r) => (r.inLdms ? "Yes" : "No") },
  { key: "appraisal", label: "Appraisal", value: (r) => (r.inAppraisal ? "Yes" : "No") },
];
const SORT_VALUES = Object.fromEntries(COLUMNS.map((c) => [c.key, c.value])) as Record<SortKey, (r: MasterRow) => string | null>;

function Badge({ on, yes, no }: { on: boolean; yes: string; no: string }) {
  return (
    <span
      className={
        on
          ? "inline-flex rounded-full bg-primary/10 text-primary-dark text-xs font-medium px-2 py-0.5"
          : "inline-flex rounded-full bg-gray-100 text-text-muted text-xs font-medium px-2 py-0.5"
      }
    >
      {on ? yes : no}
    </span>
  );
}

export function EmployeeMasterTable({ rows }: { rows: MasterRow[] }) {
  const [query, setQuery] = useState("");
  const [show, setShow] = useState<Show>("working");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);

  // Resigned staff stay in the master; they are only listed under "Resigned" (and "All").
  const counts = useMemo<Record<Show, number>>(() => {
    const resigned = rows.filter((r) => r.status === "Resigned").length;
    return { working: rows.length - resigned, appraisal: rows.filter((r) => r.inAppraisal).length, resigned, all: rows.length };
  }, [rows]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      const resigned = r.status === "Resigned";
      if (show === "working" && resigned) return false;
      if (show === "resigned" && !resigned) return false;
      if (show === "appraisal" && !r.inAppraisal) return false;
      if (!q) return true;
      return [r.employeeNo, r.fullName, r.department, r.jobPosition, r.supervisorName]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [rows, query, show]);

  const { sort, toggle } = useColumnSort<SortKey>();
  const sorted = useMemo(() => sortRows(filtered, sort, SORT_VALUES), [filtered, sort]);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 mb-3">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search ID, name, department, position or supervisor"
          className="rounded-xl border border-border bg-surface px-3 py-2 text-sm w-full sm:w-80"
        />
        <div className="inline-flex rounded-xl border border-border bg-gray-50 p-0.5">
          {(Object.keys(SHOW_LABELS) as Show[]).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={show === k}
              onClick={() => setShow(k)}
              className={`rounded-lg px-3 py-1 text-xs font-medium ${
                show === k ? "bg-primary-dark text-white" : "text-text-muted hover:text-text-primary"
              }`}
            >
              {SHOW_LABELS[k]}{" "}
              <span className={show === k ? "text-white/80" : k === "resigned" ? "text-rose-500" : "text-text-muted"}>({counts[k]})</span>
            </button>
          ))}
        </div>
        <span className="text-sm text-text-muted">{filtered.length} employee(s)</span>
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-primary-dark px-4 py-2 text-sm font-medium text-white hover:bg-primary"
        >
          <UserPlus size={16} /> Add staff
        </button>
      </div>

      <div className="bg-surface rounded-2xl border border-border overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-text-muted text-xs uppercase tracking-wide">
            <tr>
              {COLUMNS.map((c) => (
                <SortTh key={c.key} k={c.key} sort={sort} onSort={toggle}>
                  {c.label}
                </SortTh>
              ))}
              <th className="px-4 py-3 font-medium text-right">Edit</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {sorted.slice(0, 500).map((r) => (
              <tr key={r.employeeNo} className="hover:bg-gray-50">
                <td className="px-4 py-2.5 text-text-secondary">{r.employeeNo}</td>
                <td className="px-4 py-2.5 font-medium text-text-primary">{r.fullName}</td>
                <td className="px-4 py-2.5 text-text-secondary">{r.department ?? "—"}</td>
                <td className="px-4 py-2.5 text-text-secondary">
                  {position(r) || "—"}
                </td>
                <td className="px-4 py-2.5 text-text-secondary">
                  {staffType(r) || "—"}
                </td>
                <td className="px-4 py-2.5">
                  <span
                    className={
                      r.status === "Resigned"
                        ? "inline-flex rounded-full bg-rose-50 text-rose-600 text-xs font-medium px-2 py-0.5"
                        : "inline-flex rounded-full bg-primary/10 text-primary-dark text-xs font-medium px-2 py-0.5"
                    }
                  >
                    {r.status ?? "—"}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-text-secondary">
                  {r.supervisorName ?? r.supervisorNo ?? "—"}
                </td>
                <td className="px-4 py-2.5">
                  <Badge on={r.inLdms} yes="Yes" no="No" />
                </td>
                <td className="px-4 py-2.5">
                  <Badge on={r.inAppraisal} yes="Yes" no="No" />
                </td>
                <td className="px-4 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => setEditing(r.employeeNo)}
                    title={`Edit ${r.fullName}`}
                    aria-label={`Edit ${r.fullName}`}
                    className="rounded-lg p-1.5 text-gray-400 hover:bg-primary/10 hover:text-primary-dark"
                  >
                    <Pencil size={15} />
                  </button>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={10} className="px-4 py-8 text-center text-text-muted">
                  {rows.length === 0 ? "No employee master yet. Upload HR's employee report above." : "No employees match."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {adding && <EmployeeMasterAdd onClose={() => setAdding(false)} />}
      {editing && <EmployeeMasterEdit employeeNo={editing} onClose={() => setEditing(null)} />}
      {filtered.length > 500 && (
        <p className="text-xs text-text-muted mt-2">Showing the first 500. Search to narrow the list.</p>
      )}
    </div>
  );
}
