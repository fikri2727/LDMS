"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import { RATING_BAND_LABELS, RATING_BAND_RANGES, RATING_BAND_SHORT_LABELS } from "@/lib/labels";
import { PME_QUESTIONS, PME_OJT_QUESTION } from "@/lib/pme-questions";
import { useConfirm } from "@/components/ui/ConfirmProvider";

function extractPercent(text: string): number | null {
  const match = text.match(/\d+(\.\d+)?/);
  return match ? Number(match[0]) : null;
}

/** The rating band a percentage falls in (90% sits between Very Good and Excellent, so it has none). */
function bandFor(n: number): string | null {
  return Object.entries(RATING_BAND_RANGES).find(([, [lo, hi]]) => n >= lo && n <= hi)?.[0] ?? null;
}

const BAND_COLOR: Record<string, string> = {
  POOR: "#f43f5e",
  FAIR: "#f59e0b",
  SATISFACTORY: "#eab308",
  GOOD: "#84cc16",
  VERY_GOOD: "#22c55e",
  EXCELLENT: "#1d8e72",
};

/** Coloured track: each band's share of 0-100 in its colour. */
const SLIDER_TRACK = `linear-gradient(to right, ${Object.entries(RATING_BAND_RANGES)
  .sort((a, b) => a[1][0] - b[1][0])
  .map(([k, [lo, hi]]) => `${BAND_COLOR[k] ?? "#9ca3af"} ${lo}% ${Math.min(hi + 1, 100)}%`)
  .join(", ")})`;

function SubmitButton() {
  const { pending } = useFormStatus();
  const confirm = useConfirm();
  return (
    <button
      type="submit"
      disabled={pending}
      onClick={async (e) => {
        e.preventDefault();
        const form = e.currentTarget.form;
        if (await confirm("Submit this PME evaluation? You won't be able to change it afterwards.")) {
          form?.requestSubmit();
        }
      }}
      className="w-full rounded-xl bg-primary-dark hover:bg-primary disabled:opacity-60 text-white text-sm font-medium py-2.5 transition-colors"
    >
      {pending ? "Submitting..." : "Submit"}
    </button>
  );
}

function DisplayField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-semibold text-text-primary mb-1">{label}</p>
      <div className="w-full rounded-xl border border-border bg-gray-50 px-2.5 py-1.5 text-xs text-text-secondary">
        {value || "—"}
      </div>
    </div>
  );
}

function RatingQuestion({
  prefix,
  number,
  question,
  remarkRequired = false,
}: {
  prefix: string;
  number: number;
  question: string;
  remarkRequired?: boolean;
}) {
  const [selectedBand, setSelectedBand] = useState<string | null>(null);
  const [percentText, setPercentText] = useState("");
  const percentRef = useRef<HTMLInputElement>(null);

  const range = selectedBand ? RATING_BAND_RANGES[selectedBand] : null;
  const enteredNumber = extractPercent(percentText);
  const outOfRange =
    range != null && enteredNumber != null && (enteredNumber < range[0] || enteredNumber > range[1]);

  useEffect(() => {
    if (!percentRef.current) return;
    if (outOfRange && range) {
      percentRef.current.setCustomValidity(
        `Must be between ${range[0]}% and ${range[1]}% to match the selected rating.`
      );
    } else {
      percentRef.current.setCustomValidity("");
    }
  }, [outOfRange, range]);

  return (
    <div className="rounded-2xl border border-border bg-surface p-4 mb-4">
      <p className="text-sm text-text-primary mb-3">
        {number}. {question} <span className="text-rose-500">*</span>
      </p>
      <div className="space-y-1.5 mb-3">
        {Object.entries(RATING_BAND_LABELS).map(([v, l]) => (
          <label key={v} className="flex items-start gap-2 text-xs text-text-secondary cursor-pointer">
            <input
              type="radio"
              name={`${prefix}Rating`}
              value={v}
              required
              checked={selectedBand === v}
              onChange={() => {
                setSelectedBand(v);
                const [lo, hi] = RATING_BAND_RANGES[v];
                if (enteredNumber == null || enteredNumber < lo || enteredNumber > hi) setPercentText(`${lo}%`);
              }}
              className="mt-0.5 text-primary focus:ring-primary"
            />
            <span className="font-medium">{l}</span>
          </label>
        ))}
      </div>
      <div className="mb-2 rounded-xl border border-border bg-gray-50/70 px-3 pb-2 pt-3">
        <div className="flex items-center gap-3">
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={enteredNumber ?? (range ? range[0] : 0)}
            aria-label="Percentage"
            onChange={(e) => {
              let v = Number(e.target.value);
              if (!bandFor(v)) v = (enteredNumber ?? 0) < v ? v + 1 : v - 1; // skip 90%
              setPercentText(`${v}%`);
              const b = bandFor(v);
              if (b) setSelectedBand(b);
            }}
            className="pme-slider h-2 flex-1 cursor-pointer appearance-none rounded-full"
            style={{ background: SLIDER_TRACK, opacity: enteredNumber == null ? 0.55 : 1 }}
          />
          <span className="w-12 text-right text-sm font-semibold tabular-nums text-text-primary">
            {enteredNumber == null ? "–" : `${enteredNumber}%`}
          </span>
        </div>
        <div className="relative mr-[3.75rem] mt-1 h-3 text-[10px] text-text-muted">
          {[0, 50, 60, 70, 80, 90, 100].map((t) => (
            <span key={t} className="absolute -translate-x-1/2 tabular-nums" style={{ left: `${t}%` }}>
              {t}
            </span>
          ))}
        </div>
        <p className="mt-1 text-[11px] text-text-muted">Slide to set the percentage, or type it below. The rating follows the slider.</p>
      </div>
      <input
        ref={percentRef}
        type="text"
        name={`${prefix}Percent`}
        required
        value={percentText}
        onChange={(e) => setPercentText(e.target.value)}
        disabled={!selectedBand}
        placeholder={
          selectedBand
            ? `eg ${range![0]}% = ${RATING_BAND_SHORT_LABELS[selectedBand].split(" (")[0]}`
            : "Select a rating above first"
        }
        className="w-full rounded-xl border border-border bg-surface px-2.5 py-1.5 text-xs text-text-primary disabled:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-primary"
      />
      {range && (
        <p className={`text-[11px] mt-1 mb-3 ${outOfRange ? "text-rose-600" : "text-text-muted"}`}>
          {outOfRange
            ? `Must be between ${range[0]}% and ${range[1]}% to match "${RATING_BAND_SHORT_LABELS[selectedBand!]}".`
            : `Enter a value between ${range[0]}% and ${range[1]}%.`}
        </p>
      )}
      {!range && <div className="mb-3" />}
      <p className="text-xs font-medium text-text-secondary mb-1">
        Remarks{" "}
        {remarkRequired ? (
          <span className="text-rose-500">*</span>
        ) : (
          <span className="text-text-muted font-normal">(optional)</span>
        )}
      </p>
      <textarea
        name={`${prefix}Remark`}
        required={remarkRequired}
        rows={2}
        className="w-full rounded-xl border border-border bg-surface px-2.5 py-1.5 text-xs text-text-primary focus:outline-none focus:ring-2 focus:ring-primary"
      />
    </div>
  );
}

export function PmeEvaluationForm({
  action,
  employee,
}: {
  action: (formData: FormData) => Promise<void>;
  employee: {
    staffName: string;
    staffNo: string;
    department: string;
    trainingTitle: string;
    periodStart: string;
    periodEnd: string;
  };
}) {
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function handleSubmit(formData: FormData) {
    setError(null);
    startTransition(async () => {
      try {
        await action(formData);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Something went wrong.");
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    });
  }

  return (
    <form action={handleSubmit} className="max-w-2xl">
      {error && (
        <p className="mb-4 text-sm text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{error}</p>
      )}

      <div className="rounded-2xl border border-border bg-surface p-4 mb-4">
        <h3 className="text-xs font-semibold text-text-muted uppercase tracking-wide mb-3">Employee Information</h3>
        <div className="space-y-3">
          <DisplayField label="Employee Name" value={employee.staffName} />
          <DisplayField label="Staff No" value={employee.staffNo} />
          <DisplayField label="Department" value={employee.department} />
          <DisplayField label="Training Title" value={employee.trainingTitle} />
          <div className="grid grid-cols-2 gap-3">
            <DisplayField label="Evaluation Period Start" value={employee.periodStart} />
            <DisplayField label="Evaluation Period End" value={employee.periodEnd} />
          </div>
          <p className="text-[11px] text-text-muted">
            The evaluation period is calculated automatically — 3 months starting the day after the training ends.
          </p>
        </div>
      </div>

      <h3 className="text-xs font-semibold text-text-muted uppercase tracking-wide mb-2">
        {PME_QUESTIONS.level.section}
      </h3>
      <RatingQuestion prefix="level" number={PME_QUESTIONS.level.number} question={PME_QUESTIONS.level.question} />

      <div className="rounded-2xl border border-border bg-surface p-4 mb-4">
        <p className="text-xs font-medium text-text-secondary mb-2">{PME_OJT_QUESTION}</p>
        <div className="flex gap-4 mb-3">
          <label className="flex items-center gap-1.5 text-xs text-text-secondary">
            <input type="radio" name="ojtConducted" value="yes" className="text-primary focus:ring-primary" />
            Yes
          </label>
          <label className="flex items-center gap-1.5 text-xs text-text-secondary">
            <input type="radio" name="ojtConducted" value="no" className="text-primary focus:ring-primary" />
            No
          </label>
        </div>
        <p className="text-[11px] text-text-secondary mb-1">
          If yes, please specify the date, time, and location of the training. If not, kindly provide the reason.
        </p>
        <textarea
          name="ojtDetails"
          rows={2}
          className="w-full rounded-xl border border-border bg-surface px-2.5 py-1.5 text-xs text-text-primary focus:outline-none focus:ring-2 focus:ring-primary"
        />
      </div>

      <h3 className="text-xs font-semibold text-text-muted uppercase tracking-wide mb-2">
        {PME_QUESTIONS.level2.section}
      </h3>
      <RatingQuestion prefix="level2" number={PME_QUESTIONS.level2.number} question={PME_QUESTIONS.level2.question} />

      <h3 className="text-xs font-semibold text-text-muted uppercase tracking-wide mb-2">
        {PME_QUESTIONS.behavioral.section}
      </h3>
      <RatingQuestion
        prefix="behavioral"
        number={PME_QUESTIONS.behavioral.number}
        question={PME_QUESTIONS.behavioral.question}
      />

      <h3 className="text-xs font-semibold text-text-muted uppercase tracking-wide mb-2">
        {PME_QUESTIONS.result.section}
      </h3>
      <RatingQuestion prefix="result" number={PME_QUESTIONS.result.number} question={PME_QUESTIONS.result.question} />

      <div className="pt-2">
        <SubmitButton />
      </div>
    </form>
  );
}
