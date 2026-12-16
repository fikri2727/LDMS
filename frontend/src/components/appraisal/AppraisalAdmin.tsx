"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Download } from "lucide-react";
import { closeCycle, openCycle } from "@/app/appraisal/actions";
import { YearPicker } from "@/components/ui/YearPicker";
import { useConfirm } from "@/components/ui/ConfirmProvider";
import { ScoreCell, StatusPill, type StaffRow } from "@/components/appraisal/ui";
import { STATUS_RANK, SortTh, sortRows, useColumnSort } from "@/components/appraisal/sort";
import { RATING_COLORS, RATINGS, STATUS_COLOR, STATUS_LABEL, appraisalHref, deptSplit, fmt, fmtDate, ratingFor } from "@/lib/appraisal";

export interface AdminRow extends StaffRow {
  sec: string;
  type: string;
  peersChosen: number;
  peersAnswered: number;
}
export interface AdminModel {
  probation: boolean;
  cycle: { id: number; year: number; status: string; open: boolean } | null;
  /** The cycle staff are in now; `cycle` is the one shown (they differ when looking back at an earlier year). */
  current: { id: number; year: number; status: string; open: boolean } | null;
  cycles: { id: number; year: number; status: string; open: boolean }[];
  rows: AdminRow[];
  masterEmpty: boolean;
  thisYear: number;
}

const STAGES = ["done", "hod", "appraiser", "draft", "none"] as const;
type Group = "all" | "nonunion" | "union";
type Tab = "dash" | "dept" | "hod" | "list";
type ListKey = "name" | "no" | "dept" | "appraiser" | "hod" | "status" | "score" | "peers" | "joined" | "updated";
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

interface Stats {
  key: string;
  label: string;
  n: number;
  c: Record<string, number>;
  done: number;
  prog: number;
  avg: number | null;
}

function groupStats(rows: AdminRow[], keyOf: (r: AdminRow) => string, labelOf: (r: AdminRow) => string): Stats[] {
  const m = new Map<string, { label: string; rows: AdminRow[] }>();
  for (const r of rows) {
    const k = keyOf(r);
    if (!m.has(k)) m.set(k, { label: labelOf(r), rows: [] });
    m.get(k)!.rows.push(r);
  }
  return [...m.entries()].map(([key, g]) => {
    const c: Record<string, number> = {};
    g.rows.forEach((r) => (c[r.status] = (c[r.status] ?? 0) + 1));
    const scores = g.rows.filter((r) => r.status === "done" && r.score).map((r) => r.score!.total);
    return {
      key,
      label: g.label,
      n: g.rows.length,
      c,
      done: c.done ?? 0,
      prog: (c.draft ?? 0) + (c.appraiser ?? 0) + (c.hod ?? 0),
      avg: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null,
    };
  });
}

function StageBar({ c, n, tall }: { c: Record<string, number>; n: number; tall?: boolean }) {
  return (
    <div className={`flex overflow-hidden rounded-full bg-gray-100 ${tall ? "h-4" : "h-2"}`}>
      {STAGES.filter((k) => c[k]).map((k) => (
        <span key={k} title={`${STATUS_LABEL[k]}: ${c[k]}`} style={{ width: `${(c[k] / n) * 100}%`, background: STATUS_COLOR[k] }} />
      ))}
    </div>
  );
}

function AvgCell({ v }: { v: number | null }) {
  if (v === null) return <span className="text-text-muted">–</span>;
  const r = ratingFor(v);
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className="h-2 w-2 rounded-full" style={{ background: RATING_COLORS[r.n] }} />
      <b className="tabular-nums">{fmt(v, 1)}</b> <span className="text-xs text-text-muted">{r.label}</span>
    </span>
  );
}

type GroupKey = "label" | "n" | (typeof STAGES)[number] | "prog" | "avg";

function GroupTable({ stats, first, onPick }: { stats: Stats[]; first: string; onPick: (k: string) => void }) {
  const [sort, setSort] = useState<"low" | "high" | "size" | "score" | "name">("low");
  const by: Record<string, (a: Stats, b: Stats) => number> = {
    low: (a, b) => a.done / a.n - b.done / b.n || b.n - a.n,
    high: (a, b) => b.done / b.n - a.done / a.n || b.n - a.n,
    size: (a, b) => b.n - a.n,
    score: (a, b) => (b.avg ?? -1) - (a.avg ?? -1),
    name: (a, b) => a.label.localeCompare(b.label),
  };
  const cols = useColumnSort<GroupKey>(["n", ...STAGES, "prog", "avg"]);
  const sorted = sortRows([...stats].sort(by[sort]), cols.sort, {
    label: (g) => deptSplit(g.label)[1] || g.label,
    n: (g) => g.n,
    ...(Object.fromEntries(STAGES.map((k) => [k, (g: Stats) => g.c[k] ?? 0])) as Record<(typeof STAGES)[number], (g: Stats) => number>),
    prog: (g) => g.done / g.n,
    avg: (g) => g.avg,
  });
  return (
    <div>
      <label className="mb-3 flex items-center gap-2 text-sm text-text-secondary">
        Sort
        <select
          value={cols.sort ? "col" : sort}
          onChange={(e) => {
            cols.setSort(null);
            if (e.target.value !== "col") setSort(e.target.value as typeof sort);
          }}
          className="rounded-lg border border-border bg-surface px-2 py-1 text-sm"
        >
          {cols.sort && <option value="col">By column (click a heading)</option>}
          <option value="low">Needs attention first</option>
          <option value="high">Most complete first</option>
          <option value="size">Most staff first</option>
          <option value="score">Highest average score</option>
          <option value="name">A to Z</option>
        </select>
      </label>
      <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-text-muted">
            <tr>
              <SortTh k="label" sort={cols.sort} onSort={cols.toggle}>
                {first}
              </SortTh>
              <SortTh k="n" sort={cols.sort} onSort={cols.toggle} right className="px-3 py-3">
                Staff
              </SortTh>
              {STAGES.map((k) => (
                <SortTh key={k} k={k} sort={cols.sort} onSort={cols.toggle} right className="px-3 py-3">
                  <span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: STATUS_COLOR[k] }} />
                  {STATUS_LABEL[k].replace("With Head of Division", "With HoD")}
                </SortTh>
              ))}
              <SortTh k="prog" sort={cols.sort} onSort={cols.toggle}>
                Progress
              </SortTh>
              <SortTh k="avg" sort={cols.sort} onSort={cols.toggle}>
                Avg final score
              </SortTh>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {sorted.map((g) => {
              const [code, name] = deptSplit(g.label);
              return (
                <tr key={g.key} onClick={() => onPick(g.key)} className="cursor-pointer hover:bg-gray-50" title="Click to see these staff">
                  <td className="px-4 py-2.5">
                    {code && <span className="mr-1.5 rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold text-text-secondary">{code}</span>}
                    <span className="font-medium text-text-primary">{name}</span>
                  </td>
                  <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{g.n}</td>
                  {STAGES.map((k) => (
                    <td key={k} className="px-3 py-2.5 text-right tabular-nums text-text-secondary">
                      {g.c[k] || "–"}
                    </td>
                  ))}
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <div className="w-24">
                        <StageBar c={g.c} n={g.n} />
                      </div>
                      <b className="tabular-nums">{pct(g.done, g.n)}%</b>
                    </div>
                  </td>
                  <td className="px-4 py-2.5">
                    <AvgCell v={g.avg} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AppraisalAdmin({ model }: { model: AdminModel }) {
  const prob = model.probation;
  const current = model.current;
  const shownYear = !prob && model.cycle && current && model.cycle.year !== current.year ? model.cycle.year : undefined;
  const [group, setGroup] = useState<Group>("all");
  const [tab, setTab] = useState<Tab>(model.probation ? "list" : "dash");
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("");
  const [hod, setHod] = useState("");
  const [status, setStatus] = useState("");
  const [year, setYear] = useState(String(current?.open ? current.year : model.thisYear));
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const confirm = useConfirm();

  const pool = useMemo(
    () => model.rows.filter((r) => group === "all" || (group === "union" ? r.union : !r.union)),
    [model.rows, group],
  );
  const total = pool.length;
  const count: Record<string, number> = {};
  pool.forEach((r) => (count[r.status] = (count[r.status] ?? 0) + 1));
  const done = count.done ?? 0;
  const inProg = (count.draft ?? 0) + (count.appraiser ?? 0) + (count.hod ?? 0);
  const doneScores = pool.filter((r) => r.status === "done" && r.score).map((r) => r.score!);
  const avg = doneScores.length ? doneScores.reduce((a, s) => a + s.total, 0) / doneScores.length : null;
  const depts = groupStats(pool, (r) => r.dept || "—", (r) => r.dept || "—");
  const divs = groupStats(pool, (r) => r.hodNo ?? "—", (r) => r.hodName);
  const ratingCount: Record<number, number> = {};
  doneScores.forEach((s) => (ratingCount[s.rating] = (ratingCount[s.rating] ?? 0) + 1));

  const notes: [string, string][] = [];
  if (!total) notes.push(["info", "Nobody is here yet."]);
  else if (!done && !inProg) notes.push(["info", `All ${total} staff across ${depts.length} departments still need to start.`]);
  else {
    const started = depts.filter((d) => d.done || d.prog);
    const best = [...started].sort((a, b) => b.done / b.n - a.done / a.n || b.n - a.n)[0];
    if (best?.done) notes.push(["good", `${best.label} leads with ${pct(best.done, best.n)}% completed (${best.done} of ${best.n}).`]);
    const behind = depts.filter((d) => d.n >= 5).sort((a, b) => a.done / a.n - b.done / b.n || b.n - a.n)[0];
    if (behind) notes.push(["warn", `${behind.label} needs a push: ${pct(behind.done, behind.n)}% completed of ${behind.n} staff.`]);
    const untouched = depts.filter((d) => !d.done && !d.prog).length;
    if (untouched) notes.push(["bad", `${untouched} of ${depts.length} departments ${untouched === 1 ? "has" : "have"} not started any appraisal yet.`]);
    if (count.hod) notes.push(["info", `${count.hod} appraisal${count.hod === 1 ? " is" : "s are"} waiting for a Head of Division to discuss and approve.`]);
    if (doneScores.length) {
      const top = doneScores.filter((s) => s.rating >= 4).length;
      notes.push(["good", `${pct(top, doneScores.length)}% of completed appraisals are rated High Performer or Exceptional. Average score ${fmt(avg!, 1)}.`]);
    }
  }

  const listRows = pool.filter(
    (r) =>
      (!q || r.name.toUpperCase().includes(q.trim().toUpperCase()) || r.no.includes(q.trim())) &&
      (!dept || r.dept === dept) &&
      (!hod || r.hodNo === hod) &&
      (!status || r.status === status),
  );
  const listSort = useColumnSort<ListKey>(["score", "peers", "updated"]);
  const sortedList = sortRows(listRows, listSort.sort, {
    name: (r) => r.name,
    no: (r) => r.no,
    dept: (r) => r.dept,
    appraiser: (r) => r.appraiserName,
    hod: (r) => r.hodName,
    status: (r) => STATUS_RANK[r.status] ?? 0,
    score: (r) => r.score?.total,
    peers: (r) => (r.peersChosen ? r.peersAnswered / r.peersChosen : null),
    joined: (r) => (r.joined ? new Date(r.joined).getTime() : null),
    updated: (r) => (r.updatedAt ? new Date(r.updatedAt).getTime() : null),
  });
  const deptOptions = [...new Set(pool.map((r) => r.dept))].sort();
  const hodOptions = [...new Map(pool.filter((r) => r.hodNo).map((r) => [r.hodNo!, r.hodName])).entries()].sort((a, b) => a[1].localeCompare(b[1]));

  function show(kind: "dept" | "hod", key: string) {
    setDept(kind === "dept" ? key : "");
    setHod(kind === "hod" ? key : "");
    setStatus("");
    setQ("");
    setTab("list");
  }

  async function doOpen() {
    const y = Number(year);
    if (!(await confirm(`Open the ${y} appraisal cycle? ${current?.open && current.year !== y ? `The ${current.year} cycle will be closed. Its appraisals are kept and can still be read.` : ""}`))) return;
    start(async () => {
      const r = await openCycle(y);
      setMsg(r.error ?? `The ${y} cycle is open.`);
      router.refresh();
    });
  }
  async function doClose() {
    if (!(await confirm(`Close the ${current?.year} cycle? Everything becomes read-only until it is opened again.`))) return;
    start(async () => {
      const r = await closeCycle();
      setMsg(r.error ?? "Cycle closed.");
      router.refresh();
    });
  }

  const tabBtn = (t: Tab, l: string) => (
    <button
      key={t}
      type="button"
      onClick={() => setTab(t)}
      aria-selected={tab === t}
      role="tab"
      className={`rounded-lg px-3 py-1.5 text-sm font-medium ${tab === t ? "bg-primary-dark text-white" : "text-text-secondary hover:bg-gray-50"}`}
    >
      {l}
    </button>
  );

  return (
    <div>
      <Link href="/appraisal?stay=1" className="mb-4 inline-flex items-center gap-1.5 text-sm text-text-muted hover:text-text-secondary">
        <ArrowLeft size={15} /> Back to appraisal home
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-primary-dark">HR admin</p>
          <h1 className="text-2xl font-semibold text-text-primary">
            {prob
              ? "Probation appraisals"
              : `${group === "all" ? "All staff" : group === "union" ? "Union staff" : "Non-union staff"} appraisals ${model.cycle?.year ?? ""}`}
          </h1>
          <p className="mt-1 text-sm text-text-secondary">
            {prob
              ? "Staff with Probation status in HR Master. Same steps as the yearly appraisal: staff, supervisor, then Head of Division."
              : shownYear
                ? "Staff with an appraisal that year, including those who have resigned since. Read only."
                : "Every staff member's status, score and rating. Open any appraisal to read it in full."}
          </p>
          <div className="mt-3 inline-flex rounded-xl border border-border bg-gray-50 p-0.5" aria-label="Appraisal type">
            {(
              [
                [false, "Yearly appraisal", "/appraisal/admin"],
                [true, "Probation appraisal", "/appraisal/admin?kind=probation"],
              ] as [boolean, string, string][]
            ).map(([p, l, href]) => (
              <Link
                key={l}
                href={href}
                aria-current={prob === p ? "page" : undefined}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium ${prob === p ? "bg-primary-dark text-white" : "text-text-secondary hover:text-text-primary"}`}
              >
                {l}
              </Link>
            ))}
          </div>
        </div>
        {model.cycle && (
          <div className="flex flex-wrap items-center gap-3">
          {!prob && current && <YearPicker years={model.cycles.map((c) => c.year)} year={model.cycle.year} current={current.year} />}
          {/* A file download, not a page: a plain link so the browser saves it. */}
          <a
            href={`/appraisal/admin/export${prob ? "?kind=probation" : `?year=${model.cycle.year}`}`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary-dark px-4 py-2 text-sm font-medium text-white hover:bg-primary"
          >
            <Download size={16} /> Export to Excel
          </a>
          </div>
        )}
      </div>

      {/* Cycle (probation has none: it is always open) */}
      {!prob && !shownYear && (
      <div className="mt-5 flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-surface p-4">
        <div className="flex-1 min-w-56">
          <p className="text-sm font-semibold text-text-primary">Appraisal cycle</p>
          <p className="text-sm text-text-secondary">
            {current
              ? `${current.year}: ${current.open ? "open. Staff can fill in and review appraisals." : "closed. Everything is read-only."}`
              : "No cycle yet. Open one so staff can start their appraisals."}
          </p>
          {model.masterEmpty && (
            <p className="mt-1 text-sm text-amber-700">
              The HR Master is empty, so nobody has an appraisal yet. Upload HR&apos;s employee report in{" "}
              <Link href="/master" className="font-medium underline">
                HR Master
              </Link>{" "}
              first.
            </p>
          )}
        </div>
        <label className="text-sm text-text-secondary">
          Year
          <input
            type="number"
            min={2020}
            max={2100}
            value={year}
            onChange={(e) => setYear(e.target.value)}
            className="ml-2 w-24 rounded-lg border border-border px-2 py-1.5 text-sm"
          />
        </label>
        <button
          type="button"
          disabled={pending}
          onClick={doOpen}
          className="rounded-xl border border-border px-4 py-2 text-sm font-medium text-text-secondary hover:bg-gray-50"
        >
          Open cycle {year}
        </button>
        {current?.open && (
          <button
            type="button"
            disabled={pending}
            onClick={doClose}
            className="rounded-xl border border-rose-200 px-4 py-2 text-sm font-medium text-rose-600 hover:bg-rose-50"
          >
            Close cycle {current.year}
          </button>
        )}
        {msg && <p className="w-full text-sm text-primary-dark">{msg}</p>}
      </div>
      )}

      {/* Group + tabs */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-border bg-gray-50 p-0.5" aria-label="Staff group">
          {(
            [
              ["all", "All staff", model.rows.length],
              ["nonunion", "Non-union", model.rows.filter((r) => !r.union).length],
              ["union", "Union", model.rows.filter((r) => r.union).length],
            ] as [Group, string, number][]
          ).map(([g, l, n]) => (
            <button
              key={g}
              type="button"
              aria-pressed={group === g}
              onClick={() => setGroup(g)}
              className={`rounded-lg px-3 py-1 text-xs font-medium ${group === g ? "bg-primary-dark text-white" : "text-text-muted hover:text-text-primary"}`}
            >
              {l} <span className="opacity-75">({n})</span>
            </button>
          ))}
        </div>
        <div role="tablist" className="flex flex-wrap gap-1 rounded-xl border border-border bg-surface p-1">
          {tabBtn("dash", "Dashboard")}
          {tabBtn("dept", "Departments")}
          {tabBtn("hod", "Divisions")}
          {tabBtn("list", "All staff list")}
        </div>
      </div>

      <div className="mt-5">
        {tab === "dash" && (
          <div className="space-y-5">
            <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
              <div className="rounded-2xl border border-border bg-surface p-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Progress</p>
                <p className="mt-1 text-2xl font-semibold text-text-primary">
                  {done ? `${done} of ${total} appraisals completed` : `${total} appraisals to complete`}
                </p>
                <p className="text-sm text-text-secondary">
                  {inProg || done
                    ? `${inProg} more are moving through the steps, and ${count.none ?? 0} have not started yet.`
                    : "Nobody has started yet. Progress appears here as soon as staff begin."}
                </p>
                <div className="mt-4">
                  <StageBar c={count} n={Math.max(total, 1)} tall />
                </div>
                <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-text-secondary">
                  {STAGES.map((k) => (
                    <li key={k} className="flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: STATUS_COLOR[k] }} />
                      {STATUS_LABEL[k]} <b className="text-text-primary">{count[k] ?? 0}</b>
                      <span className="text-text-muted">({pct(count[k] ?? 0, total)}%)</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[
                    ["Completed", `${pct(done, total)}%`],
                    ["In progress", inProg],
                    ["Waiting for HoD", count.hod ?? 0],
                    ["Average final score", avg === null ? "—" : fmt(avg, 1)],
                  ].map(([l, v]) => (
                    <div key={l} className="rounded-xl bg-gray-50 px-3 py-2">
                      <p className="text-lg font-semibold tabular-nums text-text-primary">{v}</p>
                      <p className="text-xs text-text-muted">{l}</p>
                    </div>
                  ))}
                </div>
              </div>
              <div className="rounded-2xl border border-border bg-surface p-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Final ratings · completed only</p>
                <div className="mt-3 space-y-2">
                  {RATINGS.map((r) => {
                    const n = ratingCount[r.n] ?? 0;
                    return (
                      <div key={r.n} className="text-sm">
                        <div className="flex justify-between">
                          <span className="text-text-secondary">
                            {r.n} · {r.label}
                          </span>
                          <b className="tabular-nums">
                            {n} <span className="font-normal text-text-muted">({pct(n, doneScores.length)}%)</span>
                          </b>
                        </div>
                        <div className="mt-1 h-2 overflow-hidden rounded-full bg-gray-100">
                          <div className="h-full rounded-full" style={{ width: `${pct(n, doneScores.length)}%`, background: RATING_COLORS[r.n] }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
            {notes.length > 0 && (
              <div className="rounded-2xl border border-border bg-surface p-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">What this tells you</p>
                <ul className="mt-2 space-y-1.5 text-sm">
                  {notes.map(([c, t]) => (
                    <li
                      key={t}
                      className={c === "good" ? "text-emerald-700" : c === "warn" ? "text-amber-700" : c === "bad" ? "text-rose-600" : "text-text-secondary"}
                    >
                      {c === "good" ? "✓ " : c === "info" ? "→ " : "! "}
                      {t}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {tab === "dept" && <GroupTable stats={depts} first="Department" onPick={(k) => show("dept", k)} />}
        {tab === "hod" && <GroupTable stats={divs} first="Head of Division" onPick={(k) => show("hod", k)} />}

        {tab === "list" && (
          <div>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search name or staff number"
                className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm sm:w-64"
              />
              <select value={dept} onChange={(e) => setDept(e.target.value)} className="rounded-xl border border-border bg-surface px-2 py-2 text-sm">
                <option value="">All departments</option>
                {deptOptions.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
              <select value={hod} onChange={(e) => setHod(e.target.value)} className="rounded-xl border border-border bg-surface px-2 py-2 text-sm">
                <option value="">All divisions</option>
                {hodOptions.map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
              <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-xl border border-border bg-surface px-2 py-2 text-sm">
                <option value="">All statuses</option>
                {Object.entries(STATUS_LABEL).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
              <span className="text-sm text-text-muted">
                Showing {listRows.length} of {total} staff
              </span>
            </div>
            <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-text-muted">
                  <tr>
                    <SortTh k="name" sort={listSort.sort} onSort={listSort.toggle}>
                      Staff
                    </SortTh>
                    <SortTh k="no" sort={listSort.sort} onSort={listSort.toggle}>
                      Staff No.
                    </SortTh>
                    <SortTh k="dept" sort={listSort.sort} onSort={listSort.toggle}>
                      Department
                    </SortTh>
                    <SortTh k="appraiser" sort={listSort.sort} onSort={listSort.toggle}>
                      Appraiser
                    </SortTh>
                    <SortTh k="hod" sort={listSort.sort} onSort={listSort.toggle}>
                      Head of Division
                    </SortTh>
                    <SortTh k="status" sort={listSort.sort} onSort={listSort.toggle}>
                      Status
                    </SortTh>
                    <SortTh k="score" sort={listSort.sort} onSort={listSort.toggle}>
                      Score
                    </SortTh>
                    {prob && (
                      <SortTh k="joined" sort={listSort.sort} onSort={listSort.toggle}>
                        Date joined
                      </SortTh>
                    )}
                    <SortTh k="peers" sort={listSort.sort} onSort={listSort.toggle}>
                      Peers
                    </SortTh>
                    <SortTh k="updated" sort={listSort.sort} onSort={listSort.toggle}>
                      Updated
                    </SortTh>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {listRows.length === 0 && (
                    <tr>
                      <td colSpan={11} className="px-4 py-6 text-center text-text-muted">
                        No staff match these filters.
                      </td>
                    </tr>
                  )}
                  {sortedList.slice(0, 600).map((r) => (
                    <tr key={r.no} className="hover:bg-gray-50">
                      <td className="px-4 py-2.5">
                        <p className="font-medium text-text-primary">{r.name}</p>
                        <p className="text-xs text-text-muted">
                          <span className={`mr-1 rounded px-1 text-[10px] font-semibold ${r.union ? "bg-amber-50 text-amber-700" : "bg-sky-50 text-sky-700"}`}>
                            {r.union ? "UNION" : "NON-UNION"}
                          </span>
                          {r.pos}
                        </p>
                      </td>
                      <td className="px-4 py-2.5 tabular-nums text-text-secondary">{r.no}</td>
                      <td className="px-4 py-2.5 text-text-secondary">{r.dept}</td>
                      <td className="px-4 py-2.5 text-text-secondary">{r.appraiserName}</td>
                      <td className="px-4 py-2.5 text-text-secondary">{r.hodName}</td>
                      <td className="px-4 py-2.5">
                        <StatusPill status={r.status} />
                      </td>
                      <td className="px-4 py-2.5">
                        <ScoreCell score={r.score} />
                      </td>
                      {prob && <td className="px-4 py-2.5 text-xs text-text-secondary">{fmtDate(r.joined) || "–"}</td>}
                      <td className="px-4 py-2.5 text-xs text-text-secondary">
                        {r.peersChosen ? `${r.peersAnswered}/${r.peersChosen} answered` : "–"}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-text-muted">{r.updatedAt ? fmtDate(r.updatedAt) : "–"}</td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        {r.canReport && (
                          <Link href={appraisalHref(r.no, prob, true, shownYear)} className="mr-2 text-xs font-medium text-primary-dark hover:underline">
                            Report
                          </Link>
                        )}
                        <Link
                          href={appraisalHref(r.no, prob, false, shownYear)}
                          className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-text-secondary hover:bg-gray-50"
                        >
                          View
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
