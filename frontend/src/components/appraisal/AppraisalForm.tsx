"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, FileText, Plus, X } from "lucide-react";
import {
  ACTION_LABEL,
  ANSWER_LABEL,
  BEHAV_LABELS,
  BEHAV_POINTS,
  BEHAVIOURS,
  DEV_GOAL_MAX,
  DEV_GOAL_MIN,
  GOAL_LABELS,
  GOAL_MIN,
  GOAL_POINTS,
  PEER_QS,
  PRIMARY_ACTIONS,
  RATING_COLORS,
  RATINGS,
  STEPS,
  actionChecks,
  appraisalHref,
  fmt,
  fmtDate,
  scoreOf,
  type AppraisalData,
  type Behav,
  type Goal,
} from "@/lib/appraisal";
import { appraisalStep, reopenAppraisal, resetAppraisal, saveAppraisal } from "@/app/appraisal/actions";
import { PeerPicker, type PeerItem } from "@/components/appraisal/PeerPicker";
import { StatusPill } from "@/components/appraisal/ui";
import { useConfirm } from "@/components/ui/ConfirmProvider";

export interface FormPeer extends PeerItem {
  submittedAt: string | Date | null;
  answers: Record<string, string> | null;
}

export interface FormModel {
  probation: boolean;
  cycle: { year: number; open: boolean };
  emp: { no: string; name: string; pos: string; grade: string; dept: string; sec: string; loc: string; union: boolean; joined: string | Date | null };
  exists: boolean;
  type: string;
  status: string;
  step: number;
  data: AppraisalData;
  appraiser: { no: string | null; name: string };
  hod: { no: string | null; name: string };
  owner: { no: string; name: string } | null;
  roles: string[];
  me: string;
  hr: boolean;
  editable: string[];
  myTurn: boolean;
  actions: { id: string; to: string; needNote: boolean }[];
  peers: FormPeer[];
  peerCanEdit: boolean;
  peerMax: number;
  peerMinManagers: number;
  history: { at: string | Date; byNo: string; byName: string; verb: string; note: string | null }[];
  canReport: boolean;
  canReopen: boolean;
  canReset: boolean;
}

const WIZ = [
  { label: "Details" },
  { part: "Part I", label: "Goals" },
  { part: "Part II", label: "Behaviours" },
  { part: "Part III", label: "Score" },
  { part: "Part IV", label: "Next year" },
  { part: "Part V", label: "Plans" },
  { part: "Part VI", label: "Comments" },
  { label: "Peers" },
  { label: "Finish" },
] as const;
const ALLOC_COLORS = ["#104281", "#1c5cab", "#2a78d6", "#5598e7", "#86b6ef"];

function stepForMsg(m: string) {
  const at = (l: string) => WIZ.findIndex((w) => w.label === l);
  if (/behaviour/i.test(m)) return at("Behaviours");
  if (/development plans/.test(m)) return at("Plans");
  return at("Goals");
}

const inputCls =
  "w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-primary disabled:bg-gray-50 disabled:text-text-secondary";
/** Writing boxes: roomy from the start, and they grow with the text where the browser supports it. */
const areaCls = `${inputCls} min-h-36 leading-relaxed [field-sizing:content]`;

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-text-secondary">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-text-muted">{hint}</span>}
    </label>
  );
}

function Choices({
  name,
  value,
  options,
  disabled,
  onChange,
}: {
  name: string;
  value: string | null;
  options: [string, string][];
  disabled: boolean;
  onChange: (v: string | null) => void;
}) {
  return (
    <div role="radiogroup" className="flex flex-wrap gap-2">
      {options.map(([k, l]) => (
        <label
          key={k}
          className={`cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
            value === k ? "border-primary-dark bg-primary-dark text-white" : "border-border bg-surface text-text-secondary hover:bg-gray-50"
          } ${disabled ? "cursor-not-allowed opacity-70" : ""}`}
        >
          <input
            type="radio"
            name={name}
            value={k}
            checked={value === k}
            disabled={disabled}
            onChange={() => onChange(k)}
            className="sr-only"
          />
          {l}
        </label>
      ))}
      {value && !disabled && (
        <button type="button" onClick={() => onChange(null)} className="text-xs text-text-muted hover:text-text-primary">
          Clear
        </button>
      )}
    </div>
  );
}

function Card({ title, part, text, children }: { title: string; part?: string; text?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-surface p-5">
      {part && <p className="text-xs font-semibold uppercase tracking-wide text-primary-dark">{part}</p>}
      <h2 className="text-lg font-semibold text-text-primary">{title}</h2>
      {text && <p className="mt-0.5 text-sm text-text-secondary">{text}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function AppraisalForm({ model }: { model: FormModel }) {
  const router = useRouter();
  const confirm = useConfirm();
  const [data, setData] = useState<AppraisalData>(model.data);
  const [step, setStep] = useState(0);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [resetNote, setResetNote] = useState("");
  const [resetError, setResetError] = useState<string | null>(null);
  const [actErrors, setActErrors] = useState<string[]>([]);
  const [pending, start] = useTransition();
  const [peers, setPeers] = useState<FormPeer[]>(model.peers);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(data);
  const dirty = useRef(false);

  const can = useMemo(() => new Set(model.editable), [model.editable]);
  const r = scoreOf(data);
  const managers = peers.filter((p) => p.manager).length;
  const isEmp = model.me === model.emp.no;
  const prob = model.probation;
  const approvedBy = [...model.history].reverse().find((h) => /approved/.test(h.verb))?.byName;

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (!dirty.current) return true;
    dirty.current = false;
    setSaveState("saving");
    const res = await saveAppraisal(model.emp.no, latest.current, model.cycle.year);
    if (res.error) {
      setSaveState("error");
      setSaveError(res.error);
      return false;
    }
    setSaveState("saved");
    setSaveError(null);
    return true;
  }, [model.emp.no, model.cycle.year]);

  // Save a moment after the last change, and before leaving the page.
  const update = useCallback(
    (fn: (d: AppraisalData) => AppraisalData) => {
      setData((d) => {
        const next = fn(structuredClone(d));
        latest.current = next;
        return next;
      });
      dirty.current = true;
      setSaveState("idle");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 800);
    },
    [flush],
  );
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty.current) {
        void flush();
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [flush]);

  const setGoal = (i: number, k: keyof Goal, v: string | number | null) =>
    update((d) => {
      (d.goals[i] as unknown as Record<string, unknown>)[k] = v;
      return d;
    });
  const setBehav = (i: number, k: keyof Behav, v: string | null) =>
    update((d) => {
      (d.behav[i] as unknown as Record<string, unknown>)[k] = v;
      return d;
    });

  const mainAction = model.actions.find((a) => PRIMARY_ACTIONS.has(a.id));
  const missing = mainAction ? actionChecks(mainAction.id, data) : [];

  function goStep(i: number) {
    setStep(i);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function runAction(id: string, needNote: boolean) {
    const label = ACTION_LABEL[id];
    setActErrors([]);
    const checks = PRIMARY_ACTIONS.has(id) ? actionChecks(id, data) : [];
    if (needNote && !note.trim()) checks.push("Write a note saying what needs to change.");
    if (checks.length) {
      setActErrors(checks);
      return;
    }
    const text: Record<string, string> = {
      submit: `Send to ${model.appraiser.name} to review? You can't change it after this unless they send it back.`,
      toHod: `Send to ${model.hod.name} for approval? You can't change it after this unless it's sent back.`,
      backToAppraisee: `Send it back to ${model.emp.name} to change their goals?`,
      approve: "Approve this appraisal? It will be complete and locked.",
      hodBack: `Send it back to ${model.appraiser.name} with your note?`,
    };
    if (!(await confirm(text[id] ?? `${label}?`))) return;
    if (timer.current) clearTimeout(timer.current);
    dirty.current = false;
    start(async () => {
      const res = await appraisalStep(model.emp.no, id, note, latest.current, model.cycle.year);
      if (res.error) {
        setActErrors(res.errors?.length ? res.errors : [res.error]);
        return;
      }
      setNote("");
      router.refresh();
    });
  }

  async function reopen() {
    if (!note.trim()) {
      setActErrors(["Write the reason for reopening it."]);
      return;
    }
    if (!(await confirm("Reopen this completed appraisal and send it back to the Head of Division?"))) return;
    start(async () => {
      const res = await reopenAppraisal(model.emp.no, note, model.cycle.year);
      if (res.error) setActErrors([res.error]);
      else {
        setNote("");
        router.refresh();
      }
    });
  }

  async function reset() {
    if (!resetNote.trim()) {
      setResetError("Write the reason for resetting it.");
      return;
    }
    if (
      !(await confirm(
        `Reset ${model.emp.name}'s appraisal to the start? All answers, scores, the rating and their peer feedback will be deleted and cannot be recovered.`,
      ))
    )
      return;
    setResetError(null);
    start(async () => {
      const res = await resetAppraisal(model.emp.no, resetNote, model.cycle.year);
      if (res.error) setResetError(res.error);
      else {
        setResetNote("");
        router.refresh();
      }
    });
  }

  const goalNote = (g: Goal) => {
    const notes: string[] = [];
    const ev = (v?: string | null) => (v ? GOAL_LABELS[v] : "no evaluation");
    const w = (v?: number | null) => Number(v) || 0;
    const after = ["hod", "done"].includes(model.status);
    if (model.status !== "draft" && model.status !== "none" && "selfEval" in g) {
      const useAppr = after && "apprEval" in g;
      const e = useAppr ? g.apprEval : g.eval;
      const ww = useAppr ? g.apprWeight : g.weight;
      const d: string[] = [];
      if ((g.selfEval || null) !== (e || null)) d.push(`appraisee chose ${ev(g.selfEval)}`);
      if (w(g.selfWeight) !== w(ww)) d.push(`appraisee's weight was ${w(g.selfWeight)}%`);
      if (d.length) notes.push(`Changed by appraiser: ${d.join("; ")}.`);
    }
    if (after && "apprEval" in g) {
      const d: string[] = [];
      if ((g.apprEval || null) !== (g.eval || null)) d.push(`appraiser chose ${ev(g.apprEval)}`);
      if (w(g.apprWeight) !== w(g.weight)) d.push(`appraiser's weight was ${w(g.apprWeight)}%`);
      if (d.length) notes.push(`Changed by Head of Division: ${d.join("; ")}.`);
    }
    return notes.join(" ");
  };
  const behavNote = (b: Behav) => {
    const notes: string[] = [];
    const after = ["hod", "done"].includes(model.status);
    if (model.status !== "draft" && model.status !== "none" && b.self) {
      const v = after && "appr" in b ? b.appr : b.rating;
      if (b.self !== v) notes.push(`Changed by appraiser: appraisee chose ${BEHAV_LABELS[b.self]}.`);
    }
    if (after && "appr" in b && b.appr !== (b.rating || null))
      notes.push(`Changed by Head of Division: appraiser chose ${b.appr ? BEHAV_LABELS[b.appr] : "nothing"}.`);
    return notes.join(" ");
  };

  const turnText = (() => {
    const st = model.status;
    if (st === "done") return "Approved by the Head of Division and locked.";
    if (!model.cycle.open) return "The appraisal cycle is closed. You can read it but not change it.";
    if (model.myTurn)
      return {
        none: "Your turn. Fill in each section, then send it to your appraiser from Finish.",
        draft: "Your turn. Fill in each section, then send it to your appraiser from Finish.",
        appraiser:
          "Your turn. Check what the staff member entered and change anything you disagree with. Write the development plans and your comment, then send it to the Head of Division from Finish.",
        hod: "Your turn. Discuss it with the staff member and make any last changes, then approve it from Finish.",
      }[st];
    if (st === "hod" && isEmp)
      return `${model.owner?.name} will discuss it with you before approving. You can still add your comment in Comments.`;
    if (st === "none") return "The staff member has not started it yet.";
    return `Now with ${model.owner?.name}. You can read it but not change it.`;
  })();

  const total = +r.weightTotal.toFixed(2);
  const left = +(100 - total).toFixed(2);
  const scored = r.behavCount > 0 || data.goals.some((g) => Number(g.weight) > 0 && GOAL_POINTS[g.eval ?? ""]);
  const answered = peers.filter((p) => p.answered && p.answers);

  return (
    <div>
      <Link href="/appraisal" className="mb-4 inline-flex items-center gap-1.5 text-sm text-text-muted hover:text-text-secondary">
        <ArrowLeft size={15} /> Back to appraisal home
      </Link>

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-primary-dark">
            {model.type} appraisal ·{" "}
            {prob ? `joined ${fmtDate(model.emp.joined) || "—"}` : `1 January to 31 December ${model.cycle.year}`}
          </p>
          <h1 className="text-2xl font-semibold text-text-primary">{model.emp.name}</h1>
          <p className="text-sm text-text-secondary">
            {model.emp.no} · {model.emp.pos}
            {model.emp.grade ? ` · ${model.emp.grade}` : ""} · {model.emp.dept}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="rounded-2xl border border-border bg-surface px-4 py-2 text-right">
            <p className="text-xs text-text-muted">Overall score</p>
            <p className="text-xl font-semibold tabular-nums text-text-primary">
              {scored ? fmt(r.total) : "—"}
              <span className="text-xs font-normal text-text-muted"> / 100</span>
            </p>
            <p className="text-xs font-medium" style={{ color: scored ? RATING_COLORS[r.rating.n] : undefined }}>
              {scored ? `${r.rating.label} (${r.rating.n})` : "Not scored yet"}
            </p>
          </div>
          {model.canReport && (
            <Link
              href={appraisalHref(model.emp.no, prob, true, model.cycle.year)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-2 text-sm font-medium text-text-secondary hover:bg-gray-50"
            >
              <FileText size={15} /> Report
            </Link>
          )}
        </div>
      </div>

      {/* Stage */}
      <div className={`mt-5 rounded-2xl border p-4 ${model.myTurn ? "border-primary/40 bg-primary/5" : "border-border bg-surface"}`}>
        <ol className="mb-3 grid grid-cols-3 gap-2">
          {STEPS.map((s, i) => {
            const n = i + 1;
            const done = model.status === "done" || n < model.step;
            const cur = n === model.step && model.status !== "done";
            return (
              <li
                key={s}
                className={`rounded-xl border px-3 py-2 text-xs font-medium ${
                  done ? "border-emerald-200 bg-emerald-50 text-emerald-700" : cur ? "border-primary-dark bg-surface text-primary-dark" : "border-border text-text-muted"
                }`}
              >
                <span className="mr-1">{done ? "✓" : n}</span> {s}
              </li>
            );
          })}
        </ol>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-text-secondary">
            <StatusPill status={model.status} turn={model.myTurn} /> <span className="ml-1">{turnText}</span>
          </p>
          <span className="text-xs text-text-muted" aria-live="polite">
            {saveState === "saving" ? "Saving…" : saveState === "saved" ? "All changes saved" : saveState === "error" ? "" : ""}
          </span>
        </div>
        {saveError && <p className="mt-2 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">Not saved: {saveError}</p>}
      </div>

      {/* Steps */}
      <nav className="mt-5 flex gap-1 overflow-x-auto rounded-2xl border border-border bg-surface p-1" aria-label="Appraisal steps">
        {WIZ.map((w, i) => {
          const done =
            (w.label === "Goals" && r.weightOk && r.goalCount >= GOAL_MIN && !r.unrated && (model.step > 1 || data.devGoals.some((g) => g.goal.trim()))) ||
            (w.label === "Behaviours" && r.behavComplete) ||
            (w.label === "Next year" && !!(data.next.h1.trim() || data.next.h2.trim())) ||
            (w.label === "Plans" && !!(data.dev.summary.trim() || data.dev.plans.trim())) ||
            (w.label === "Comments" && !!(data.comments.appraisee.trim() || data.comments.appraiser.trim() || data.comments.hod.trim())) ||
            (w.label === "Peers" && managers >= model.peerMinManagers) ||
            (w.label === "Finish" && model.status === "done");
          return (
            <button
              key={w.label}
              type="button"
              onClick={() => goStep(i)}
              aria-current={i === step ? "step" : undefined}
              className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium ${
                i === step ? "bg-primary-dark text-white" : "text-text-secondary hover:bg-gray-50"
              }`}
            >
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] ${
                  i === step ? "bg-white/20" : done ? "bg-emerald-100 text-emerald-700" : "bg-gray-100"
                }`}
              >
                {done && i !== step ? <Check size={11} /> : i + 1}
              </span>
              {w.label}
            </button>
          );
        })}
      </nav>

      <div className="mt-5 space-y-5">
        {/* Details */}
        {step === 0 && (
          <Card title="Details">
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
              {[
                ["Staff number", model.emp.no],
                ["Position / Grade", `${model.emp.pos}${model.emp.grade ? ` · ${model.emp.grade}` : ""}`],
                ["Department", model.emp.dept],
                ["Section", model.emp.sec || "—"],
                ["Location", model.emp.loc || "—"],
                ["Appraiser", model.appraiser.name],
                ["Head of Division", model.hod.name],
                ["Appraisal type", model.type],
                ...(prob ? [["Date joined", fmtDate(model.emp.joined) || "—"]] : []),
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs text-text-muted">{k}</dt>
                  <dd className="font-medium text-text-primary">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-5 grid max-w-xl gap-4 sm:grid-cols-2">
              {(["planning", "review"] as const).map((k) => (
                <div key={k} className="text-sm">
                  <p className="text-xs text-text-muted">{k === "planning" ? "Planning date" : "Review discussion date"}</p>
                  <p className="font-medium text-text-primary">{data.dates[k] ? fmtDate(data.dates[k]) : "—"}</p>
                  <p className="mt-0.5 text-xs text-text-muted">
                    {k === "planning"
                      ? "Automatic: the day the staff member starts filling it in."
                      : "Automatic: the day the supervisor finishes the review."}
                  </p>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* Part I: Goals */}
        {step === 1 && (
          <>
            <Card
              part="Part I - Performance goals for current year performance period"
              title="Goals"
              text={`Write a minimum of ${GOAL_MIN} goals. Their weights must add up to 100%. Goals make up 60% of the score.`}
            >
              <div className="sticky top-16 z-10 -mx-5 mb-4 border-b border-border bg-surface/95 px-5 py-3 backdrop-blur">
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="font-medium text-text-secondary">Weight split</span>
                  <span
                    className={
                      total === 100 ? "font-semibold text-emerald-700" : total > 100 ? "font-semibold text-rose-600" : "text-text-muted"
                    }
                  >
                    {total === 100 ? "✓ 100% assigned" : total > 100 ? `! ${+(total - 100).toFixed(2)}% over 100%` : `${total}% assigned, ${left}% left`}
                  </span>
                </div>
                <div className={`flex h-7 overflow-hidden rounded-lg border ${total > 100 ? "border-rose-400" : "border-border"} bg-gray-50`}>
                  {data.goals.map((g, i) => {
                    const w = Number(g.weight) || 0;
                    if (!w) return null;
                    const pct = (w / Math.max(100, total)) * 100;
                    return (
                      <span
                        key={i}
                        title={`Goal ${i + 1}${g.goal ? `: ${g.goal}` : ""}, ${w}%`}
                        className="flex items-center justify-center truncate text-[11px] font-medium"
                        style={{ width: `${pct}%`, background: ALLOC_COLORS[i], color: i < 3 ? "#fff" : "#17212d" }}
                      >
                        {pct >= 11 ? `Goal ${i + 1} · ${w}%` : pct >= 5 ? `${w}%` : ""}
                      </span>
                    );
                  })}
                </div>
              </div>
              <div className="space-y-4">
                {data.goals.map((g, i) => {
                  const w = Number(g.weight) || 0;
                  const pts = (w / 100) * (GOAL_POINTS[g.eval ?? ""] || 0);
                  const cmp = goalNote(g);
                  return (
                    <div key={i} className={`rounded-2xl border p-4 ${w > 0 && g.eval ? "border-emerald-200" : "border-border"}`}>
                      <div className="flex items-center gap-3">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gray-100 text-xs font-semibold">{i + 1}</span>
                        <input
                          value={g.goal}
                          disabled={!can.has("goalText")}
                          onChange={(e) => setGoal(i, "goal", e.target.value)}
                          placeholder={`Performance goal ${i + 1}`}
                          aria-label={`Performance goal ${i + 1}`}
                          className={`${inputCls} font-medium`}
                        />
                        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${w > 0 ? "bg-sky-50 text-sky-700" : "bg-gray-100 text-text-muted"}`}>
                          {w}%
                        </span>
                      </div>
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <Field label="Objective (measurable, realistic, time-bound)">
                          <textarea
                            rows={6}
                            value={g.objective}
                            disabled={!can.has("goalText")}
                            onChange={(e) => setGoal(i, "objective", e.target.value)}
                            className={areaCls}
                          />
                        </Field>
                        <Field label="Result achieved vs. success criteria">
                          <textarea
                            rows={6}
                            value={g.result}
                            disabled={!can.has("goalText")}
                            onChange={(e) => setGoal(i, "result", e.target.value)}
                            className={areaCls}
                          />
                        </Field>
                      </div>
                      <div className="mt-3 flex flex-wrap items-end gap-x-6 gap-y-3">
                        <Field label="Weight">
                          <div className="flex items-center gap-2">
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={1}
                              value={w}
                              disabled={!can.has("weights")}
                              onChange={(e) => setGoal(i, "weight", Number(e.target.value) || null)}
                              aria-label={`Goal ${i + 1} weight`}
                              className="w-36 accent-primary-dark"
                            />
                            <input
                              type="number"
                              min={0}
                              max={100}
                              value={g.weight ?? ""}
                              disabled={!can.has("weights")}
                              onChange={(e) => setGoal(i, "weight", e.target.value === "" ? null : Number(e.target.value))}
                              className={`${inputCls} w-20 ${total > 100 && w > 0 ? "border-rose-400" : ""}`}
                            />
                            <span className="text-sm text-text-muted">%</span>
                          </div>
                        </Field>
                        <div>
                          <span className="mb-1 block text-xs font-medium text-text-secondary">
                            Evaluation {g.eval && <span className="text-text-muted">· score {fmt(pts)}% of {w}%</span>}
                          </span>
                          <Choices
                            name={`g${i}`}
                            value={g.eval}
                            options={Object.entries(GOAL_LABELS)}
                            disabled={!can.has("eval")}
                            onChange={(v) => setGoal(i, "eval", v)}
                          />
                        </div>
                      </div>
                      {cmp && <p className="mt-2 text-xs text-amber-700">{cmp}</p>}
                    </div>
                  );
                })}
              </div>
              {!r.weightOk && r.weightTotal > 0 && (
                <p className={`mt-4 rounded-xl px-3 py-2 text-sm ${left < 0 ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-800"}`}>
                  Total weight is {total}%, which is {left < 0 ? "more" : "less"} than 100%.{" "}
                  {left < 0 ? `Lower the weights by ${-left}%.` : `Add ${left}% more.`} All goals must add up to exactly 100%.
                </p>
              )}
              <p className="mt-3 text-sm text-text-secondary">
                Goals score <b className="tabular-nums text-text-primary">{fmt(r.goalsScore)}</b> / 100
              </p>
            </Card>

            <Card
              part="Development goals · no weight, not part of the score"
              title="Development goals"
              text={`Goals for the staff member's own growth, such as skills, training or certifications. Write a minimum of ${DEV_GOAL_MIN}, up to ${DEV_GOAL_MAX}.`}
            >
              <div className="space-y-4">
                {data.devGoals.map((g, i) => (
                  <div key={i} className="rounded-2xl border border-border p-4">
                    <div className="flex items-center gap-3">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gray-100 text-[10px] font-semibold">D{i + 1}</span>
                      <input
                        value={g.goal}
                        disabled={!can.has("goalText")}
                        onChange={(e) =>
                          update((d) => {
                            d.devGoals[i].goal = e.target.value;
                            return d;
                          })
                        }
                        placeholder={`Development goal ${i + 1}`}
                        aria-label={`Development goal ${i + 1}`}
                        className={`${inputCls} font-medium`}
                      />
                      {can.has("goalText") && data.devGoals.length > 1 && (
                        <button
                          type="button"
                          aria-label={`Remove development goal ${i + 1}`}
                          onClick={() =>
                            update((d) => {
                              d.devGoals.splice(i, 1);
                              return d;
                            })
                          }
                          className="rounded-full p-1 text-text-muted hover:bg-gray-100 hover:text-rose-600"
                        >
                          <X size={16} />
                        </button>
                      )}
                    </div>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      {(["objective", "result"] as const).map((k) => (
                        <Field key={k} label={k === "objective" ? "Objective (measurable, realistic, time-bound)" : "Result achieved vs. success criteria"}>
                          <textarea
                            rows={6}
                            value={g[k]}
                            disabled={!can.has("goalText")}
                            onChange={(e) =>
                              update((d) => {
                                d.devGoals[i][k] = e.target.value;
                                return d;
                              })
                            }
                            className={areaCls}
                          />
                        </Field>
                      ))}
                    </div>
                    <div className="mt-3">
                      <span className="mb-1 block text-xs font-medium text-text-secondary">Evaluation</span>
                      <Choices
                        name={`dg${i}`}
                        value={g.eval}
                        options={Object.entries(GOAL_LABELS)}
                        disabled={!can.has("eval")}
                        onChange={(v) =>
                          update((d) => {
                            d.devGoals[i].eval = v;
                            return d;
                          })
                        }
                      />
                    </div>
                  </div>
                ))}
              </div>
              {can.has("goalText") && data.devGoals.length < DEV_GOAL_MAX && (
                <button
                  type="button"
                  onClick={() =>
                    update((d) => {
                      d.devGoals.push({ goal: "", objective: "", result: "", eval: null });
                      return d;
                    })
                  }
                  className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-dashed border-border px-3 py-2 text-sm text-text-secondary hover:bg-gray-50"
                >
                  <Plus size={15} /> Add development goal
                </button>
              )}
            </Card>
          </>
        )}

        {/* Part II: Behaviours */}
        {step === 2 && (
          <Card
            part="Part II - Personal attributes and core competencies"
            title="Behaviours"
            text="Rate each one as a Strength or a Development Area. Each Strength adds 20 points. Behaviours make up 40% of the score."
          >
            <div className="space-y-4">
              {BEHAVIOURS.map((b, i) => {
                const cur = data.behav[i];
                const linked = new Set((cur.goals.match(/\d+/g) ?? []).map(String));
                const titled = data.goals.map((g, n) => ({ n: n + 1, t: g.goal.trim() })).filter((g) => g.t);
                const cmp = behavNote(cur);
                return (
                  <div key={b.name} className={`rounded-2xl border p-4 ${cur.rating ? "border-emerald-200" : "border-border"}`}>
                    <div className="flex items-center gap-3">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gray-100 text-xs font-semibold">{i + 1}</span>
                      <h3 className="flex-1 font-semibold text-text-primary">{b.name}</h3>
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${cur.rating ? "bg-sky-50 text-sky-700" : "bg-gray-100 text-text-muted"}`}>
                        {cur.rating ? `${BEHAV_POINTS[cur.rating] / 5} pts` : "not rated"}
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-text-secondary">{b.desc}</p>
                    <div className="mt-3 flex flex-wrap items-start gap-x-8 gap-y-3">
                      <Choices
                        name={`b${i}`}
                        value={cur.rating}
                        options={Object.entries(BEHAV_LABELS)}
                        disabled={!can.has("behav")}
                        onChange={(v) => setBehav(i, "rating", v)}
                      />
                      <div>
                        <span className="mb-1 block text-xs font-medium text-text-secondary">Linked goals</span>
                        {titled.length ? (
                          <div className="flex flex-wrap gap-1.5">
                            {titled.map((g) => (
                              <label
                                key={g.n}
                                title={`Goal ${g.n}: ${g.t}`}
                                className={`flex max-w-[14rem] cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 text-xs ${
                                  linked.has(String(g.n)) ? "border-primary-dark bg-primary/10 text-primary-dark" : "border-border text-text-secondary"
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={linked.has(String(g.n))}
                                  disabled={!can.has("behav")}
                                  onChange={(e) => {
                                    const s = new Set(linked);
                                    if (e.target.checked) s.add(String(g.n));
                                    else s.delete(String(g.n));
                                    setBehav(i, "goals", [...s].sort((a, c) => +a - +c).join(", "));
                                  }}
                                  className="accent-primary-dark"
                                />
                                <b>{g.n}</b>
                                <span className="truncate">{g.t}</span>
                              </label>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-text-muted">Write the goals in Part I first.</span>
                        )}
                      </div>
                    </div>
                    {cmp && <p className="mt-2 text-xs text-amber-700">{cmp}</p>}
                  </div>
                );
              })}
            </div>
            <p className="mt-4 text-sm text-text-secondary">
              Rated <b>{r.behavCount} / 5</b> · Behaviours score <b className="tabular-nums text-text-primary">{fmt(r.behavScore)}</b> / 100
              {!r.behavComplete && <span className="ml-2 text-amber-700">Behaviours score 0 until all 5 are rated.</span>}
            </p>
          </Card>
        )}

        {/* Part III: Score */}
        {step === 3 && (
          <Card part="Part III - Performance score" title="Score">
            <div className="grid gap-5 lg:grid-cols-[1fr_auto]">
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-text-muted">
                    <tr>
                      <th className="px-4 py-2 font-medium">Performance criteria</th>
                      <th className="px-4 py-2 text-right font-medium">Possible total score</th>
                      <th className="px-4 py-2 text-right font-medium">Weight</th>
                      <th className="px-4 py-2 text-right font-medium">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border tabular-nums">
                    <tr>
                      <td className="px-4 py-2">Key results area (Part I)</td>
                      <td className="px-4 py-2 text-right">{fmt(r.goalsScore)}</td>
                      <td className="px-4 py-2 text-right">60%</td>
                      <td className="px-4 py-2 text-right">{fmt(r.goalsPart)}</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2">Behaviours evaluation (Part II)</td>
                      <td className="px-4 py-2 text-right">{fmt(r.behavUsed)}</td>
                      <td className="px-4 py-2 text-right">40%</td>
                      <td className="px-4 py-2 text-right">{fmt(r.behavPart)}</td>
                    </tr>
                    <tr className="bg-gray-50 font-semibold">
                      <td className="px-4 py-2" colSpan={3}>
                        Overall evaluation score
                      </td>
                      <td className="px-4 py-2 text-right">{fmt(r.total)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-text-muted">
                    <tr>
                      <th className="px-4 py-2 font-medium">Performance</th>
                      <th className="px-4 py-2 text-right font-medium">Rating</th>
                      <th className="px-4 py-2 text-right font-medium">Score range</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {RATINGS.map((x) => (
                      <tr key={x.n} className={x.n === r.rating.n && scored ? "bg-primary/10 font-semibold" : ""}>
                        <td className="px-4 py-2">
                          <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: RATING_COLORS[x.n] }} />
                          {x.label}
                        </td>
                        <td className="px-4 py-2 text-right">{x.n}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{x.range}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <ul className="mt-5 space-y-1.5 text-sm">
              {[
                r.weightOk ? ["ok", "Goal weights total 100%."] : ["bad", `Goal weights total ${total}%. They must total 100%, so this score is not final.`],
                r.goalCount >= GOAL_MIN ? ["ok", `${r.goalCount} goals have a weight.`] : ["warn", `Only ${r.goalCount} goal(s) have a weight. The form asks for a minimum of ${GOAL_MIN}.`],
                r.unrated === 0 ? ["ok", "Every weighted goal has an evaluation."] : ["warn", `${r.unrated} weighted goal(s) have no evaluation and score 0.`],
                r.behavComplete ? ["ok", "All 5 behaviours rated."] : ["bad", `${r.behavCount} of 5 behaviours rated. Behaviours score 0 until all 5 are rated.`],
              ].map(([c, t]) => (
                <li key={t} className={`flex gap-2 ${c === "ok" ? "text-emerald-700" : c === "bad" ? "text-rose-600" : "text-amber-700"}`}>
                  <span>{c === "ok" ? "✓" : "!"}</span>
                  {t}
                </li>
              ))}
            </ul>
          </Card>
        )}

        {/* Part IV */}
        {step === 4 && (
          <Card part="Part IV - Performance goals for next year performance period" title="Next year" text="Goals for the next cycle. They can be changed later if needed.">
            <div className="grid gap-4 sm:grid-cols-2">
              {(["h1", "h2"] as const).map((k) => (
                <Field key={k} label={k === "h1" ? "First half (January to June)" : "Second half (July to December)"}>
                  <textarea
                    rows={6}
                    value={data.next[k]}
                    disabled={!can.has("next")}
                    onChange={(e) => update((d) => ({ ...d, next: { ...d.next, [k]: e.target.value } }))}
                    className={areaCls}
                  />
                </Field>
              ))}
            </div>
          </Card>
        )}

        {/* Part V */}
        {step === 5 && (
          <Card part="Part V - Development plans" title="Development plans" text="Written by the appraiser.">
            <div className="grid gap-4 sm:grid-cols-2">
              {(["summary", "plans"] as const).map((k) => (
                <Field key={k} label={k === "summary" ? "Summary of strengths and areas of development" : "Key development plans for the next 12 months"}>
                  <textarea
                    rows={6}
                    value={data.dev[k]}
                    disabled={!can.has("dev")}
                    onChange={(e) => update((d) => ({ ...d, dev: { ...d.dev, [k]: e.target.value } }))}
                    className={areaCls}
                  />
                </Field>
              ))}
            </div>
          </Card>
        )}

        {/* Part VI */}
        {step === 6 && (
          <Card part="Part VI - Comments" title="Comments" text="The appraisee's and Head of Division's comments are optional.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Appraiser">
                <textarea
                  rows={6}
                  value={data.comments.appraiser}
                  disabled={!can.has("cAppraiser")}
                  onChange={(e) => update((d) => ({ ...d, comments: { ...d.comments, appraiser: e.target.value } }))}
                  className={areaCls}
                />
              </Field>
              <Field label="Appraisee (optional)">
                <textarea
                  rows={6}
                  value={data.comments.appraisee}
                  disabled={!can.has("cAppraisee")}
                  onChange={(e) => update((d) => ({ ...d, comments: { ...d.comments, appraisee: e.target.value } }))}
                  className={areaCls}
                />
              </Field>
              <Field label="Head of Division (optional)">
                <textarea
                  rows={6}
                  value={data.comments.hod}
                  disabled={!can.has("cHod")}
                  onChange={(e) => update((d) => ({ ...d, comments: { ...d.comments, hod: e.target.value } }))}
                  className={areaCls}
                />
              </Field>
            </div>
          </Card>
        )}

        {/* Peers */}
        {step === 7 && (
          <Card
            title="Peer feedback"
            part="Not part of the score"
            text={`Choose up to ${model.peerMax} colleagues, including at least ${model.peerMinManagers} managers. Each answers 6 short questions. This can be done later, even after the appraisal is sent.`}
          >
            <PeerPicker
              peers={peers}
              canEdit={model.peerCanEdit}
              max={model.peerMax}
              minManagers={model.peerMinManagers}
              probation={prob}
              onChanged={(next) =>
                setPeers(next.map((p) => peers.find((x) => x.no === p.no) ?? { ...p, submittedAt: null, answers: null }))
              }
            />
            {answered.length > 0 && (
              <div className="mt-6">
                <ol className="mb-3 space-y-0.5 text-xs text-text-muted">
                  {PEER_QS.map((q, i) => (
                    <li key={q.id}>
                      <b>
                        {i + 1}. {q.short}
                      </b>{" "}
                      · {q.text}
                    </li>
                  ))}
                </ol>
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 text-left text-xs text-text-muted">
                      <tr>
                        <th className="px-3 py-2 font-medium">Colleague</th>
                        {PEER_QS.slice(0, 5).map((q, i) => (
                          <th key={q.id} className="px-3 py-2 font-medium" title={q.text}>
                            {i + 1}. {q.short}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {answered.map((p) => (
                        <tr key={p.no}>
                          <td className="px-3 py-2">
                            <b className="text-text-primary">{p.name}</b>
                            <span className="block text-xs text-text-muted">
                              {p.no} · {fmtDate(p.submittedAt)}
                            </span>
                          </td>
                          {PEER_QS.slice(0, 5).map((q) => (
                            <td key={q.id} className="px-3 py-2 text-text-secondary">
                              {ANSWER_LABEL[p.answers?.[q.id] ?? ""] ?? "–"}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <h3 className="mt-5 text-sm font-semibold text-text-primary">6. Start / stop / continue</h3>
                <ul className="mt-2 space-y-3">
                  {answered.map((p) => (
                    <li key={p.no} className="rounded-xl bg-gray-50 px-3 py-2 text-sm">
                      <b className="text-text-primary">{p.name}</b>
                      <p className="mt-1 whitespace-pre-wrap text-text-secondary">{p.answers?.q6}</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>
        )}

        {/* Finish */}
        {step === 8 && (
          <>
            <Card
              title={
                model.status === "done"
                  ? "Completed"
                  : mainAction
                    ? { submit: "Send to your appraiser", toHod: "Send to the Head of Division", approve: "Approve this appraisal" }[mainAction.id] ?? "Finish"
                    : `With ${model.owner?.name ?? "the appraisee"}`
              }
              text={
                model.status === "done"
                  ? `Approved by ${approvedBy ?? model.hod.name}. The appraisal is locked.`
                  : mainAction
                    ? {
                        submit: `Appraiser: ${model.appraiser.name}. After you send it, you can't change it unless your appraiser sends it back.`,
                        toHod: `Head of Division: ${model.hod.name}. After you send it, you can't change it unless the Head of Division sends it back.`,
                        approve: `Staff member: ${model.emp.name}. Once approved, the appraisal is complete and locked.`,
                      }[mainAction.id]
                    : isEmp
                      ? "Nothing for you to do here right now."
                      : "You can read it but not change it."
              }
            >
              {model.actions.length > 0 && (
                <div className="space-y-4">
                  {missing.length > 0 ? (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                      <p className="text-sm font-semibold text-amber-800">
                        {missing.length} thing{missing.length === 1 ? "" : "s"} still to do
                      </p>
                      <ul className="mt-2 space-y-1.5">
                        {missing.map((m) => (
                          <li key={m} className="flex flex-wrap items-center justify-between gap-2 text-sm text-amber-900">
                            <span>{m}</span>
                            <button type="button" onClick={() => goStep(stepForMsg(m))} className="text-xs font-semibold text-primary-dark hover:underline">
                              Go to {WIZ[stepForMsg(m)].label}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                      ✓ Everything needed is filled in. Score: <b>{fmt(r.total)}</b>, {r.rating.label}.
                    </p>
                  )}
                  {mainAction?.id === "submit" && managers < model.peerMinManagers && (
                    <p className="rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-800">
                      Peer feedback: you have chosen {managers} of {model.peerMinManagers} managers. You can send now and choose them later in{" "}
                      <button type="button" onClick={() => goStep(WIZ.findIndex((w) => w.label === "Peers"))} className="font-semibold underline">
                        Peers
                      </button>
                      .
                    </p>
                  )}
                  {can.has("cHod") && (
                    <Field label="Head of Division's comment (optional)" hint="Kept in the appraisal and shown in the report.">
                      <textarea
                        rows={5}
                        value={data.comments.hod}
                        onChange={(e) => update((d) => ({ ...d, comments: { ...d.comments, hod: e.target.value } }))}
                        placeholder="Your comment on this staff member's performance"
                        className={areaCls}
                      />
                    </Field>
                  )}
                  <Field label={`Note (optional${model.actions.some((a) => a.needNote) ? ", needed when sending back" : ""})`}>
                    <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="A short message for the next person" className={inputCls} />
                  </Field>
                  {actErrors.length > 0 && (
                    <ul className="list-disc space-y-1 rounded-xl bg-rose-50 py-2 pl-7 pr-3 text-sm text-rose-700">
                      {actErrors.map((e) => (
                        <li key={e}>{e}</li>
                      ))}
                    </ul>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {model.actions.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        disabled={pending}
                        onClick={() => runAction(a.id, a.needNote)}
                        className={
                          PRIMARY_ACTIONS.has(a.id)
                            ? `rounded-xl px-4 py-2 text-sm font-medium text-white disabled:opacity-60 ${missing.length ? "bg-gray-400" : "bg-primary-dark hover:bg-primary"}`
                            : "rounded-xl border border-border px-4 py-2 text-sm font-medium text-text-secondary hover:bg-gray-50 disabled:opacity-60"
                        }
                      >
                        {pending ? "Please wait…" : ACTION_LABEL[a.id]}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {model.canReopen && (
                <div className="space-y-3 rounded-xl border border-border p-4">
                  <p className="text-sm font-semibold text-text-primary">HR: reopen this appraisal</p>
                  <p className="text-xs text-text-muted">Sends it back to the Head of Division to change and approve again. The reason is kept in the history.</p>
                  <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason for reopening" className={inputCls} />
                  {actErrors.length > 0 && <p className="text-sm text-rose-700">{actErrors.join(" ")}</p>}
                  <button
                    type="button"
                    disabled={pending}
                    onClick={reopen}
                    className="rounded-xl border border-border px-4 py-2 text-sm font-medium text-text-secondary hover:bg-gray-50"
                  >
                    Reopen for the Head of Division
                  </button>
                </div>
              )}
              {model.canReset && (
                <div className="space-y-3 rounded-xl border border-rose-200 bg-rose-50/50 p-4">
                  <p className="text-sm font-semibold text-rose-700">HR: reset this appraisal</p>
                  <p className="text-xs text-text-muted">
                    Deletes all answers, scores, the rating and the peer feedback about this person, and starts again from step 1.
                    It cannot be undone. The reason is kept in the history.
                  </p>
                  <textarea
                    rows={2}
                    value={resetNote}
                    onChange={(e) => setResetNote(e.target.value)}
                    placeholder="Reason for resetting"
                    className={inputCls}
                  />
                  {resetError && <p className="text-sm text-rose-700">{resetError}</p>}
                  <button
                    type="button"
                    disabled={pending}
                    onClick={reset}
                    className="rounded-xl border border-rose-300 bg-white px-4 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                  >
                    Reset appraisal
                  </button>
                </div>
              )}
            </Card>

            <Card title="History">
              {model.history.length === 0 ? (
                <p className="text-sm text-text-muted">Nothing yet. The appraisee starts by writing their goals.</p>
              ) : (
                <ol className="space-y-3">
                  {[...model.history].reverse().map((h, i) => (
                    <li key={i} className="border-l-2 border-primary/40 pl-3 text-sm">
                      <time className="block text-xs text-text-muted">
                        {new Date(h.at).toLocaleString("en-GB", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                          timeZone: "Asia/Kuala_Lumpur",
                        })}
                      </time>
                      <span>
                        <b className="text-text-primary">{h.byName}</b> {h.verb}.
                      </span>
                      {h.note && <q className="mt-0.5 block italic text-text-secondary">{h.note}</q>}
                    </li>
                  ))}
                </ol>
              )}
            </Card>
          </>
        )}
      </div>

      <div className="mt-6 flex items-center justify-between">
        <button
          type="button"
          onClick={() => goStep(step - 1)}
          className={`rounded-xl border border-border px-4 py-2 text-sm font-medium text-text-secondary hover:bg-gray-50 ${step === 0 ? "invisible" : ""}`}
        >
          ← Back
        </button>
        <span className="text-xs text-text-muted">
          Step {step + 1} of {WIZ.length}
        </span>
        <button
          type="button"
          onClick={() => goStep(step + 1)}
          className={`rounded-xl bg-primary-dark px-4 py-2 text-sm font-medium text-white hover:bg-primary ${step === WIZ.length - 1 ? "invisible" : ""}`}
        >
          Next: {WIZ[Math.min(step + 1, WIZ.length - 1)].label} →
        </button>
      </div>
    </div>
  );
}
