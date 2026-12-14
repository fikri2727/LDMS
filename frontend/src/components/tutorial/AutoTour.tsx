"use client";

import { useEffect, useState } from "react";
import { Info } from "lucide-react";
import { TutorialTour, findTarget } from "@/components/tutorial/TutorialTour";
import type { TutorialStep } from "@/components/tutorial/steps";

const KEY = "tamco-tour-seen";

/** Whether this person has already seen this page's tour on this computer. */
export function tourSeen(id: string): boolean {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? "[]") as string[]).includes(id);
  } catch {
    return true; // storage blocked: don't keep popping the tour up
  }
}

export function markTourSeen(id: string) {
  try {
    const seen = JSON.parse(localStorage.getItem(KEY) ?? "[]") as string[];
    if (!seen.includes(id)) localStorage.setItem(KEY, JSON.stringify([...seen, id].slice(-200)));
  } catch {
    /* ignore */
  }
}

/**
 * A "Tutorial" button that also starts the tour by itself the first time someone opens the page
 * (or when `force` is set, e.g. straight after the first sign-in).
 */
export function AutoTour({
  id,
  steps,
  force = false,
  buttonClassName,
  label = "Tutorial",
}: {
  id: string;
  steps: TutorialStep[];
  force?: boolean;
  buttonClassName?: string;
  label?: string;
}) {
  const [active, setActive] = useState<TutorialStep[] | null>(null);

  const start = () => setActive(steps.filter((s) => !s.target || findTarget(s.target)));

  useEffect(() => {
    if (!force && tourSeen(id)) return;
    const t = setTimeout(() => {
      markTourSeen(id);
      setActive(steps.filter((s) => !s.target || findTarget(s.target)));
    }, 900); // let the page's entrance animation finish first
    return () => clearTimeout(t);
  }, [id, force, steps]);

  return (
    <>
      <button
        type="button"
        onClick={start}
        className={
          buttonClassName ??
          "inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/5 px-3 py-1.5 text-xs font-medium text-primary-dark hover:bg-primary/10"
        }
      >
        <Info size={14} /> {label}
      </button>
      {active && active.length > 0 && <TutorialTour steps={active} onClose={() => setActive(null)} />}
    </>
  );
}
