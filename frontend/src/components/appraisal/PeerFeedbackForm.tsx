"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { submitPeerFeedback } from "@/app/appraisal/actions";
import { fmtDate } from "@/lib/appraisal";

export interface PeerFormModel {
  cycle: { year: number; open: boolean };
  emp: { no: string; name: string; pos?: string; dept?: string };
  answers: Record<string, string>;
  submittedAt: string | Date | null;
  questions: { id: string; text: string; short: string; opts: [string, string][] | null }[];
}

export function PeerFeedbackForm({ no, model, probation = false }: { no: string; model: PeerFormModel; probation?: boolean }) {
  const [answers, setAnswers] = useState<Record<string, string>>(model.answers);
  const [errors, setErrors] = useState<string[]>([]);
  const [done, setDone] = useState<string | null>(
    model.submittedAt ? `Submitted on ${fmtDate(model.submittedAt)}. You can change it and submit again.` : null,
  );
  const [pending, start] = useTransition();
  const router = useRouter();
  const locked = !model.cycle.open;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const missing = model.questions.map((q, i) => (!(answers[q.id] ?? "").trim() ? `Answer question ${i + 1}.` : "")).filter(Boolean);
    if (missing.length) {
      setErrors(missing);
      return;
    }
    setErrors([]);
    start(async () => {
      const r = await submitPeerFeedback(no, answers, probation);
      if (r.error) setErrors(r.errors?.length ? r.errors : [r.error]);
      else {
        setDone("Feedback submitted. Thank you.");
        setTimeout(() => router.push("/appraisal"), 900);
      }
    });
  }

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/appraisal" className="mb-4 inline-flex items-center gap-1.5 text-sm text-text-muted hover:text-text-secondary">
        <ArrowLeft size={15} /> Back to appraisal home
      </Link>
      <p className="text-xs font-semibold uppercase tracking-wide text-primary-dark">Peer feedback · not part of the score</p>
      <h1 className="text-2xl font-semibold text-text-primary">Peer feedback for {model.emp.name}</h1>
      <p className="mt-1 text-sm text-text-secondary">
        {model.emp.no}
        {model.emp.pos ? ` · ${model.emp.pos}` : ""}
        {model.emp.dept ? ` · ${model.emp.dept}` : ""}. Your name is shown with your answers to {model.emp.name}, their
        supervisor, Head of Division and HR.
      </p>

      <form onSubmit={submit} className="mt-6 space-y-4">
        {model.questions.map((q, i) => (
          <div key={q.id} className="rounded-2xl border border-border bg-surface p-4">
            <p className="text-xs font-semibold text-text-muted">Question {i + 1}</p>
            <label htmlFor={`pf_${q.id}`} className="mt-1 block text-sm font-medium text-text-primary">
              {q.text}
            </label>
            {q.opts ? (
              <div className="mt-3 flex flex-wrap gap-2" role="radiogroup">
                {q.opts.map(([v, l]) => (
                  <label
                    key={v}
                    className={`cursor-pointer rounded-xl border px-3 py-1.5 text-sm ${
                      answers[q.id] === v ? "border-primary-dark bg-primary-dark text-white" : "border-border text-text-secondary hover:bg-gray-50"
                    }`}
                  >
                    <input
                      type="radio"
                      name={q.id}
                      value={v}
                      checked={answers[q.id] === v}
                      disabled={locked}
                      onChange={() => setAnswers((a) => ({ ...a, [q.id]: v }))}
                      className="sr-only"
                    />
                    {l}
                  </label>
                ))}
              </div>
            ) : (
              <textarea
                id={`pf_${q.id}`}
                rows={6}
                disabled={locked}
                value={answers[q.id] ?? ""}
                onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
                placeholder={"Start: …\nStop: …\nContinue: …"}
                className="mt-3 w-full rounded-xl border border-border px-3 py-2 text-sm"
              />
            )}
          </div>
        ))}
        {errors.length > 0 && (
          <ul className="list-disc rounded-xl bg-rose-50 py-2 pl-7 pr-3 text-sm text-rose-700">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}
        {done && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{done}</p>}
        {!locked && (
          <button
            type="submit"
            disabled={pending}
            className="rounded-xl bg-primary-dark px-5 py-2.5 text-sm font-medium text-white hover:bg-primary disabled:opacity-60"
          >
            {pending ? "Submitting…" : "Submit feedback"}
          </button>
        )}
      </form>
    </div>
  );
}
