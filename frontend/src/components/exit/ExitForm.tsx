"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, Lock, Printer, RotateCcw, Save, Send, Trash2 } from "lucide-react";
import { useConfirm } from "@/components/ui/ConfirmProvider";
import { deleteExit, reopenExit, saveExit, saveExitHeader, saveExitNotes, submitExit } from "@/app/exit/actions";
import type { ExitAnswers, ExitHeader, ExitModel } from "./types";

const box = "rounded-xl border border-border bg-surface";
const bar = "bg-[#d5dee8] px-4 py-2 text-sm font-medium text-text-primary print:bg-gray-200";
const input =
  "w-full rounded-lg border border-border bg-white px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:bg-gray-50 disabled:text-text-primary";

function fmtDate(s: string) {
  if (!s) return "—";
  const d = new Date(s + "T00:00:00");
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function Tick({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden
      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border text-xs font-bold ${on ? "border-primary-dark bg-primary-dark text-white" : "border-gray-400 bg-white"}`}
    >
      {on ? "✓" : ""}
    </span>
  );
}

function HeaderField({ label, value, edit, type = "text", onChange, wide }: {
  label: string;
  value: string;
  edit: boolean;
  type?: string;
  onChange: (v: string) => void;
  wide?: boolean;
}) {
  return (
    <label className={`block ${wide ? "sm:col-span-2" : ""}`}>
      <span className="text-xs text-text-muted">{label}</span>
      {edit ? (
        <input type={type} value={value} onChange={(e) => onChange(e.target.value)} className={`${input} mt-1`} />
      ) : (
        <span className="mt-1 block min-h-[2.25rem] rounded-lg border border-border bg-gray-50 px-3 py-2 text-sm font-medium text-text-primary">
          {type === "date" ? fmtDate(value) : value || "—"}
        </span>
      )}
    </label>
  );
}

export function ExitForm({ model }: { model: ExitModel }) {
  const router = useRouter();
  const confirm = useConfirm();
  const [pending, start] = useTransition();
  const { spec } = model;
  const edit = model.canEdit;
  const hr = model.isHr;

  const [a, setA] = useState<ExitAnswers>({ reasons: [], ratings: {}, ...model.answers });
  const [h, setH] = useState<ExitHeader>(model.header);
  const [notes, setNotes] = useState(model.hrNotes ?? "");
  const [agree, setAgree] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; err?: string }>({});
  const [dirty, setDirty] = useState(false);

  const set = (patch: Partial<ExitAnswers>) => {
    setA((x) => ({ ...x, ...patch }));
    setDirty(true);
  };
  const reasons = new Set(a.reasons ?? []);
  const toggleReason = (k: string) => {
    const next = new Set(reasons);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    set({ reasons: spec.reasons.map((r) => r.key).filter((x) => next.has(x)) });
  };

  const rated = spec.ratingItems.filter((r) => a.ratings?.[r.key]).length;
  const required = [
    !!a.category,
    reasons.size > 0,
    !reasons.has("others") || !!a.othersText?.trim(),
    ...spec.questions.map((q) => !!(a[q.key as keyof ExitAnswers] as string | undefined)?.trim()),
    rated === spec.ratingItems.length,
  ];
  const done = required.filter(Boolean).length;
  const ready = done === required.length;

  function act(fn: () => Promise<{ ok?: boolean; error?: string }>, okText: string, after?: () => void, refresh = true) {
    setMsg({});
    start(async () => {
      const r = await fn();
      if (r.error) setMsg({ err: r.error });
      else {
        setMsg({ ok: okText });
        setDirty(false);
        after?.();
        if (refresh) router.refresh();
      }
    });
  }

  async function submit() {
    const own = model.access === "owner";
    const text = own
      ? "Submit your exit interview? After submitting you can't change it, and your portal account is closed (you are marked Resigned)."
      : `Submit ${h.name}'s exit interview? ${h.name} is then marked Resigned in LDMS and the HR Master.`;
    if (!(await confirm(text, { confirmLabel: "Submit" }))) return;
    if (own) {
      // They are now Resigned, so their session ends: thank them, then go to the sign-in page.
      act(() => submitExit(model.id, a, agree), "Submitted. Thank you for your time with TAMCO. All the best!", () => {
        setTimeout(() => window.location.assign("/login"), 4000);
      }, false);
    } else {
      act(() => submitExit(model.id, a, agree), "Submitted.");
    }
  }

  const backHref = model.access === "owner" && !hr ? "/home" : hr ? "/exit/admin" : "/exit";

  return (
    <div className="space-y-6 print:space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={backHref} className="inline-flex items-center gap-1.5 text-sm text-text-secondary hover:text-primary-dark">
          <ArrowLeft size={15} /> {hr ? "Back to all exit interviews" : model.access === "hod" ? "Back" : "Back to home"}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${model.status === "submitted" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}
          >
            {model.status === "submitted" ? <CheckCircle2 size={14} /> : null} {model.statusLabel}
          </span>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-3 py-1.5 text-sm text-text-secondary hover:bg-gray-50"
          >
            <Printer size={15} /> Print / PDF
          </button>
        </div>
      </div>

      {/* Title, like the paper form */}
      <div className="text-center">
        <Image src="/tamco-logo.png" alt="TAMCO" width={1024} height={305} unoptimized className="mx-auto h-10 w-auto" />
        <h1 className="mt-2 text-xl font-bold text-text-primary">Employee Exit Interview Form</h1>
        {edit && model.access === "owner" && (
          <p className="mx-auto mt-2 max-w-2xl text-sm text-text-secondary print:hidden">
            Thank you for your time with TAMCO. Your honest answers help us improve. The details at the top come
            from HR; tell HR if anything is wrong.
          </p>
        )}
      </div>

      {/* Employee details: from LDMS / HR Master; only HR can change them */}
      <section className={`${box} p-4`}>
        <div className="grid gap-3 sm:grid-cols-4">
          <HeaderField label="Employee Name" value={h.name} edit={hr && edit} onChange={(v) => setH({ ...h, name: v })} wide />
          <HeaderField label="Last Position" value={h.position} edit={hr && edit} onChange={(v) => setH({ ...h, position: v })} />
          <HeaderField label="Employee No." value={h.staffNo} edit={false} onChange={() => {}} />
          <HeaderField label="Department" value={h.department} edit={hr && edit} onChange={(v) => setH({ ...h, department: v })} />
          <HeaderField label="Supervisor/Manager" value={h.supervisor} edit={hr && edit} onChange={(v) => setH({ ...h, supervisor: v })} />
          <HeaderField label="Start Date" type="date" value={h.startDate} edit={hr && edit} onChange={(v) => setH({ ...h, startDate: v })} />
          <HeaderField label="End Date" type="date" value={h.endDate} edit={hr && edit} onChange={(v) => setH({ ...h, endDate: v })} />
        </div>
        {hr && edit && (
          <div className="mt-3 flex items-center gap-3 print:hidden">
            <button
              type="button"
              disabled={pending}
              onClick={() => act(() => saveExitHeader(model.id, h), "Employee details saved.")}
              className="rounded-lg border border-primary-dark px-3 py-1.5 text-sm font-medium text-primary-dark hover:bg-primary-dark/5 disabled:opacity-50"
            >
              Save employee details (HR)
            </button>
            <span className="text-xs text-text-muted">Staff can see these but can&apos;t change them.</span>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-[#d5dee8] px-3 py-1.5 text-sm font-medium">Staff Category:</span>
          {spec.categories.map((c) => (
            <button
              key={c}
              type="button"
              disabled={!edit}
              onClick={() => set({ category: c })}
              className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm ${a.category === c ? "border-primary-dark bg-primary-dark/5 font-semibold text-primary-dark" : "border-border bg-white"} ${edit ? "hover:border-primary" : ""}`}
            >
              <Tick on={a.category === c} /> {c}
            </button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <span className="text-text-secondary">Duration of Employment:</span>
          {spec.durations.map((d) => (
            <span key={d} className={`flex items-center gap-1.5 ${model.duration === d ? "font-semibold text-primary-dark" : "text-text-muted"}`}>
              <Tick on={model.duration === d} /> {d}
            </span>
          ))}
          {!model.duration && <span className="text-xs text-text-muted">(worked out from the start and end dates)</span>}
        </div>
      </section>

      {/* PART I */}
      <section>
        <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-text-primary">Part I: Reasons for leaving</h2>
        <div className={`${box} overflow-hidden`}>
          <p className={bar}>Please tick (✓) whichever applicable contributing factors to your decision to resign. If &ldquo;Others&rdquo;, please explain.</p>
          <div className="grid sm:grid-cols-3">
            {spec.reasons.map((r) => (
              <button
                key={r.key}
                type="button"
                disabled={!edit}
                onClick={() => toggleReason(r.key)}
                className={`flex items-center gap-3 border-b border-r border-border px-4 py-2.5 text-left text-sm ${reasons.has(r.key) ? "bg-primary-dark/5 font-medium text-primary-dark" : "bg-white"} ${edit ? "hover:bg-gray-50" : ""}`}
              >
                <Tick on={reasons.has(r.key)} /> {r.label}
                {r.key === "others" && <span className="text-xs text-text-muted">(please explain below)</span>}
              </button>
            ))}
          </div>
          <div className="p-3">
            <textarea
              rows={3}
              disabled={!edit || !reasons.has("others")}
              value={a.othersText ?? ""}
              onChange={(e) => set({ othersText: e.target.value })}
              placeholder={reasons.has("others") ? "Please explain (required when Others is ticked)" : "Tick “Others” to explain here"}
              className={input}
            />
          </div>
          <p className={bar}>Plans after leaving. (Optional)</p>
          <div className="p-3">
            <textarea rows={3} disabled={!edit} value={a.plans ?? ""} onChange={(e) => set({ plans: e.target.value })} className={input} />
          </div>
        </div>
      </section>

      {/* PART II */}
      <section>
        <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-text-primary">Part II: Comments / suggestions for improvement</h2>
        <div className={`${box} overflow-hidden`}>
          {spec.questions.map((q) => (
            <div key={q.key}>
              <p className={bar}>{q.label}</p>
              <div className="p-3">
                <textarea
                  rows={3}
                  disabled={!edit}
                  value={(a[q.key as keyof ExitAnswers] as string | undefined) ?? ""}
                  onChange={(e) => set({ [q.key]: e.target.value } as Partial<ExitAnswers>)}
                  className={input}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Ratings */}
      <section className="break-inside-avoid">
        <p className="mb-2 text-sm text-text-secondary">
          Please tick (✓) to indicate your rating <i>(POOR, FAIR, GOOD, EXCELLENT)</i> for each category:
        </p>
        <div className={`${box} overflow-x-auto`}>
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#d5dee8] print:bg-gray-200">
                <th className="px-4 py-2 text-left font-medium" />
                {spec.ratings.map((r) => (
                  <th key={r} className="w-28 px-2 py-2 text-center text-xs font-medium">{r}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {spec.ratingItems.map((it) => (
                <tr key={it.key} className={!a.ratings?.[it.key] && edit ? "bg-amber-50/40" : ""}>
                  <td className="px-4 py-2">{it.label}</td>
                  {spec.ratings.map((r) => {
                    const on = a.ratings?.[it.key] === r;
                    return (
                      <td key={r} className="px-2 py-1.5 text-center">
                        <button
                          type="button"
                          disabled={!edit}
                          aria-label={`${it.label}: ${r}`}
                          aria-pressed={on}
                          onClick={() => set({ ratings: { ...(a.ratings ?? {}), [it.key]: r } })}
                          className={`mx-auto flex h-7 w-7 items-center justify-center rounded-full border ${on ? "border-primary-dark bg-primary-dark text-white" : "border-gray-300 bg-white"} ${edit ? "hover:border-primary" : ""}`}
                        >
                          {on ? "✓" : ""}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className={`${box} overflow-hidden`}>
        <p className={bar}>Provide any additional comments/remarks you wish to share. (Optional)</p>
        <div className="p-3">
          <textarea rows={4} disabled={!edit} value={a.comments ?? ""} onChange={(e) => set({ comments: e.target.value })} className={input} />
        </div>
      </section>

      {/* Sign-off */}
      {model.status === "submitted" ? (
        <section className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <Lock size={15} /> Confirmed and submitted by {h.name}
          {model.submittedAt && <> on {new Date(model.submittedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</>}
          {a.submittedByNo && a.submittedByNo !== h.staffNo && <> (keyed in by HR, staff no {a.submittedByNo})</>}.
        </section>
      ) : edit ? (
        <section className="sticky bottom-3 z-10 rounded-xl border border-border bg-white/95 p-4 shadow-lg backdrop-blur print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm">
              <span className="font-semibold text-text-primary">{done} of {required.length}</span>{" "}
              <span className="text-text-secondary">required parts done</span>
              <div className="mt-1 h-1.5 w-48 overflow-hidden rounded-full bg-gray-100">
                <div className="h-full rounded-full bg-primary-dark transition-all" style={{ width: `${(done / required.length) * 100}%` }} />
              </div>
            </div>
            <label className="flex max-w-md items-start gap-2 text-sm">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-4 w-4" />
              <span>I confirm these answers are my own and correct. (This replaces my signature.)</span>
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={pending || !dirty}
                onClick={() => act(() => saveExit(model.id, a), "Draft saved.")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border px-4 py-2 text-sm font-medium text-text-secondary hover:bg-gray-50 disabled:opacity-50"
              >
                <Save size={15} /> Save draft
              </button>
              <button
                type="button"
                disabled={pending || !ready || !agree}
                onClick={submit}
                title={!ready ? "Fill in every required part first" : !agree ? "Tick the confirmation box first" : undefined}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary-dark px-4 py-2 text-sm font-semibold text-white hover:bg-primary disabled:opacity-50"
              >
                <Send size={15} /> Submit
              </button>
            </div>
          </div>
          {(msg.err || msg.ok) && (
            <p className={`mt-2 whitespace-pre-line text-sm ${msg.err ? "text-rose-600" : "text-emerald-700"}`}>{msg.err ?? msg.ok}</p>
          )}
        </section>
      ) : null}

      {/* Submitting marks the person Resigned (LDMS + HR Master); HR's Reopen undoes it */}
      {(hr || model.access === "owner") && (
        <p className={`rounded-lg px-4 py-2.5 text-sm print:hidden ${model.resign.applied ? "bg-gray-100 text-text-secondary" : "bg-sky-50 text-sky-900"}`}>
          {model.resign.applied
            ? `${h.name} was marked Resigned in LDMS and the HR Master on ${model.resign.applied}${model.resign.endDate ? ` (resign date ${fmtDate(model.resign.endDate)})` : ""}. Reopening this interview makes them active again.`
            : model.resign.admin && hr
              ? "This is an Admin account, so submitting does not mark it Resigned. Do it by hand if needed."
              : hr
                ? `When this is submitted, ${h.name} is marked Resigned in LDMS and the HR Master straight away${model.resign.endDate ? `, with resign date ${fmtDate(model.resign.endDate)}` : " (resign date today, as the End Date is empty)"}.`
                : "When you submit, your portal account is closed (you are marked Resigned)."}
        </p>
      )}

      {/* HR only */}
      {hr && (
        <section className="rounded-xl border-2 border-dashed border-indigo-200 bg-indigo-50/40 p-4 print:border-solid">
          <h2 className="text-sm font-bold text-indigo-900">HR notes <span className="font-normal text-indigo-700">(only HR can see these)</span></h2>
          <textarea
            rows={4}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Notes from the face-to-face exit interview"
            className={`${input} mt-2`}
          />
          <div className="mt-3 flex flex-wrap items-center gap-2 print:hidden">
            <button
              type="button"
              disabled={pending || notes === (model.hrNotes ?? "")}
              onClick={() => act(() => saveExitNotes(model.id, notes), "HR notes saved.")}
              className="rounded-lg bg-indigo-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-800 disabled:opacity-50"
            >
              Save HR notes
            </button>
            {model.status === "submitted" && (
              <button
                type="button"
                disabled={pending}
                onClick={async () => {
                  if (await confirm("Reopen this exit interview so it can be changed and submitted again?", { confirmLabel: "Reopen" }))
                    act(() => reopenExit(model.id), "Reopened.");
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-3 py-1.5 text-sm text-text-secondary hover:bg-gray-50"
              >
                <RotateCcw size={14} /> Reopen
              </button>
            )}
            <button
              type="button"
              disabled={pending}
              onClick={async () => {
                if (await confirm(`Delete ${h.name}'s exit interview and all its answers? This can't be undone.`, { confirmLabel: "Delete" }))
                  act(() => deleteExit(model.id), "Deleted.", () => router.push("/exit/admin"));
              }}
              className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-sm text-rose-600 hover:bg-rose-50"
            >
              <Trash2 size={14} /> Delete
            </button>
          </div>
          {model.startedBy && <p className="mt-2 text-xs text-text-muted">Started by {model.startedBy}.</p>}
          {!edit && (msg.err || msg.ok) && (
            <p className={`mt-2 text-sm ${msg.err ? "text-rose-600" : "text-emerald-700"}`}>{msg.err ?? msg.ok}</p>
          )}
        </section>
      )}
    </div>
  );
}
