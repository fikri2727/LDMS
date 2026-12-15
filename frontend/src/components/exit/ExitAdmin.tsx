"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Download, Play, Search } from "lucide-react";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import { startExit } from "@/app/exit/actions";
import type { ExitRow, ExitSpec } from "./types";

export interface ExitAdminModel {
  rows: ExitRow[];
  staffOptions: { staffNo: string; staffName: string; resigned: boolean }[];
  spec: ExitSpec;
}

const RATING_TONE: Record<string, string> = {
  POOR: "#e11d48",
  FAIR: "#f59e0b",
  GOOD: "#38bdf8",
  EXCELLENT: "#059669",
};

function Stat({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-xl border border-border bg-white p-4">
      <p className="text-xs uppercase tracking-wide text-text-muted">{label}</p>
      <p className={`mt-1 text-3xl font-bold tabular-nums ${tone}`}>{value}</p>
    </div>
  );
}

export function ExitAdmin({ model }: { model: ExitAdminModel }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [staffNo, setStaffNo] = useState("");
  const [endDate, setEndDate] = useState("");
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const years = useMemo(
    () => [...new Set(model.rows.map((r) => (r.endDate || String(r.createdAt).slice(0, 10)).slice(0, 4)))].sort().reverse(),
    [model.rows],
  );
  const [year, setYear] = useState("");
  const [dept, setDept] = useState("");
  const depts = useMemo(() => [...new Set(model.rows.map((r) => r.department).filter(Boolean))].sort(), [model.rows]);

  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return model.rows.filter((r) => {
      const y = (r.endDate || String(r.createdAt).slice(0, 10)).slice(0, 4);
      if (year && y !== year) return false;
      if (dept && r.department !== dept) return false;
      if (!t) return true;
      return [r.name, r.staffNo, r.department, r.position].some((s) => s.toLowerCase().includes(t));
    });
  }, [model.rows, q, year, dept]);

  const submitted = rows.filter((r) => r.status === "submitted");
  const reasonCounts = model.spec.reasons
    .map((x) => ({ ...x, n: submitted.filter((r) => r.reasons.includes(x.key)).length }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n);
  const maxReason = Math.max(1, ...reasonCounts.map((x) => x.n));

  function begin() {
    setErr("");
    if (!staffNo) return setErr("Choose the staff member first.");
    start(async () => {
      const r = await startExit(staffNo, endDate);
      if (r.error) setErr(r.error);
      else if (r.id) router.push(`/exit/${r.id}`);
    });
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-primary-dark">HR admin</p>
          <h1 className="text-2xl font-bold text-text-primary">Exit interviews</h1>
          <p className="mt-1 text-sm text-text-secondary">
            Start one for a leaving staff member. Only then can they open the form, from their home screen.
          </p>
        </div>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a file download, not a page */}
        <a
          href="/exit/admin/export"
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-4 py-2 text-sm font-medium text-text-secondary hover:bg-gray-50"
        >
          <Download size={16} /> Export to Excel
        </a>
      </div>

      {/* Start */}
      <section className="rounded-2xl border border-border bg-white p-5 shadow-[var(--shadow-card)]">
        <h2 className="font-semibold text-text-primary">Start an exit interview</h2>
        <div className="mt-3 grid items-end gap-3 sm:grid-cols-[1fr_12rem_auto]">
          <label className="block text-sm">
            <span className="text-xs text-text-muted">Staff member</span>
            <div className="mt-1">
              <SearchableSelect
                name="staffNo"
                value={staffNo}
                onChange={setStaffNo}
                emptyLabel="— Choose staff —"
                options={model.staffOptions.map((s) => ({
                  value: s.staffNo,
                  label: `${s.staffName} (${s.staffNo})${s.resigned ? " · resigned" : ""}`,
                }))}
              />
            </div>
          </label>
          <label className="block text-sm">
            <span className="text-xs text-text-muted">Last working day</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border px-3 py-2 text-sm"
            />
          </label>
          <button
            type="button"
            onClick={begin}
            disabled={pending}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary-dark px-4 py-2 text-sm font-semibold text-white hover:bg-primary disabled:opacity-50"
          >
            <Play size={15} /> Start
          </button>
        </div>
        <p className="mt-2 text-xs text-text-muted">
          Name, position, department, supervisor and start date are filled in from the HR Master. You can correct them on the form.
        </p>
        {err && <p className="mt-2 text-sm text-rose-600">{err}</p>}
      </section>

      {/* Filters + summary */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <select value={year} onChange={(e) => setYear(e.target.value)} className="rounded-lg border border-border bg-white px-3 py-2 text-sm">
            <option value="">All years</option>
            {years.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
          <select value={dept} onChange={(e) => setDept(e.target.value)} className="rounded-lg border border-border bg-white px-3 py-2 text-sm">
            <option value="">All departments</option>
            {depts.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
          <label className="relative ml-auto w-full sm:w-72">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name, staff no, department"
              className="w-full rounded-lg border border-border bg-white py-2 pl-9 pr-3 text-sm"
            />
          </label>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label="Exit interviews" value={rows.length} tone="text-text-primary" />
          <Stat label="Submitted" value={submitted.length} tone="text-emerald-600" />
          <Stat label="Not submitted yet" value={rows.length - submitted.length} tone="text-amber-600" />
        </div>

        {submitted.length > 0 && (
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-border bg-white p-4">
              <h3 className="text-sm font-semibold text-text-primary">Reasons for leaving</h3>
              <p className="text-xs text-text-muted">How many submitted interviews ticked each reason.</p>
              <ul className="mt-3 space-y-2">
                {reasonCounts.map((x) => (
                  <li key={x.key} className="text-sm">
                    <div className="flex justify-between gap-2">
                      <span className="text-text-secondary">{x.label}</span>
                      <b className="tabular-nums">{x.n}</b>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-gray-100">
                      <div className="h-full rounded-full bg-primary-dark" style={{ width: `${(x.n / maxReason) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl border border-border bg-white p-4">
              <h3 className="text-sm font-semibold text-text-primary">Ratings</h3>
              <div className="mt-1 flex flex-wrap gap-3 text-xs text-text-muted">
                {model.spec.ratings.map((r) => (
                  <span key={r} className="flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-sm" style={{ background: RATING_TONE[r] }} /> {r}
                  </span>
                ))}
              </div>
              <ul className="mt-3 space-y-2">
                {model.spec.ratingItems.map((it) => {
                  const counts = model.spec.ratings.map((r) => ({ r, n: submitted.filter((s) => s.ratings[it.key] === r).length }));
                  const total = counts.reduce((s, c) => s + c.n, 0) || 1;
                  return (
                    <li key={it.key} className="text-sm">
                      <span className="text-text-secondary">{it.label}</span>
                      <div className="mt-1 flex h-2.5 overflow-hidden rounded-full bg-gray-100">
                        {counts.map((c) =>
                          c.n ? (
                            <div
                              key={c.r}
                              title={`${c.r}: ${c.n}`}
                              style={{ width: `${(c.n / total) * 100}%`, background: RATING_TONE[c.r] }}
                            />
                          ) : null,
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        )}
      </section>

      {/* List */}
      <section className="overflow-x-auto rounded-2xl border border-border bg-white">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-text-muted">
            <tr>
              <th className="px-4 py-3 font-medium">Staff</th>
              <th className="px-4 py-3 font-medium">Department</th>
              <th className="px-4 py-3 font-medium">Last day</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-gray-50">
                <td className="px-4 py-3">
                  <span className="font-medium text-text-primary">{r.name}</span> <span className="text-text-muted">({r.staffNo})</span>
                  <span className="block text-xs text-text-muted">{r.position || "—"}</span>
                </td>
                <td className="px-4 py-3 text-text-secondary">{r.department || "—"}</td>
                <td className="px-4 py-3 text-text-secondary">{r.endDate || "—"}</td>
                <td className="px-4 py-3">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${r.status === "submitted" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}
                  >
                    {r.statusLabel}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  <Link href={`/exit/${r.id}`} className="inline-flex items-center gap-1 font-medium text-primary-dark hover:underline">
                    Open <ArrowRight size={14} />
                  </Link>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-text-muted">
                  No exit interviews yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
