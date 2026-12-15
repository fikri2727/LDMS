"use client";

import { useState, useTransition } from "react";
import { CheckCheck } from "lucide-react";
import { useConfirm } from "@/components/ui/ConfirmProvider";

/** OJT, admin only: complete everyone still pending in one click (no ratings are filled in). */
export function CompleteAllButton({
  count,
  onComplete,
}: {
  count: number;
  onComplete: () => Promise<{ count: number } | { actionError: string }>;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const confirm = useConfirm();

  async function run() {
    const ok = await confirm(
      `Mark ${count} pending participant${count === 1 ? "" : "s"} as complete? They can still fill in their own evaluation later. Absent staff and those already evaluated are not changed.`,
      { title: "Mark all as complete", confirmLabel: "Mark complete" },
    );
    if (!ok) return;
    setError(null);
    startTransition(async () => {
      const r = await onComplete();
      if ("actionError" in r) setError(r.actionError);
    });
  }

  return (
    <span className="inline-flex items-center gap-2">
      {error && <span className="text-sm text-rose-600">{error}</span>}
      <button
        type="button"
        disabled={pending}
        onClick={run}
        className="flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-2 text-sm font-medium text-text-secondary hover:bg-gray-50 disabled:opacity-60"
      >
        <CheckCheck size={15} /> {pending ? "Saving…" : `Mark all as complete (${count})`}
      </button>
    </span>
  );
}
