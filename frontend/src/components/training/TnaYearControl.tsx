"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { closeTnaYear, setTnaYear } from "@/app/(app)/tna/actions";
import { useConfirm } from "@/components/ui/ConfirmProvider";

/**
 * HR: which year HODs key in, and closing it. The other years are read-only.
 * `suggest` is the year first offered to open; `unfinished` the departments that have not submitted yet.
 */
export function TnaYearControl({
  openYear,
  closed,
  suggest,
  unfinished,
}: {
  openYear: number;
  closed: boolean;
  suggest: number;
  unfinished: number;
}) {
  const [year, setYear] = useState(String(suggest));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const confirm = useConfirm();

  async function open() {
    setError(null);
    const y = Number(year);
    if (y === openYear && !closed) return setError(`${y} is already open.`);
    if (!(await confirm(`Open the ${y} TNA? HODs will key in ${y} from now on.${y === openYear ? "" : ` ${openYear} becomes read-only.`} Nothing is deleted.`))) return;
    start(async () => {
      const r = await setTnaYear(y);
      if (r && "actionError" in r) setError(r.actionError);
      else router.push("/tna");
    });
  }

  async function close() {
    setError(null);
    const left = unfinished ? ` ${unfinished} department(s) have not submitted yet and won't be able to.` : "";
    if (!(await confirm(`Close the ${openYear} TNA? Nobody can key in or change anything until you open it again.${left} Nothing is deleted.`))) return;
    start(async () => {
      const r = await closeTnaYear();
      if (r && "actionError" in r) setError(r.actionError);
      else router.refresh();
    });
  }

  return (
    <div className="mb-6 flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-surface p-4">
      <div className="min-w-56 flex-1">
        <p className="text-sm font-semibold text-text-primary">TNA year</p>
        <p className="text-sm text-text-secondary">
          {closed
            ? `${openYear} is closed. Nobody can key in a TNA until you open a year.`
            : `${openYear} is open. HODs key in the TNA for ${openYear}; other years can only be read.`}
        </p>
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
        onClick={open}
        className="rounded-xl border border-border px-4 py-2 text-sm font-medium text-text-secondary hover:bg-gray-50 disabled:opacity-60"
      >
        {pending ? "Please wait..." : `Open ${year}`}
      </button>
      {!closed && (
        <button
          type="button"
          disabled={pending}
          onClick={close}
          className="rounded-xl border border-rose-200 px-4 py-2 text-sm font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-60"
        >
          Close {openYear}
        </button>
      )}
      {error && <p className="w-full text-sm text-rose-600">{error}</p>}
    </div>
  );
}
