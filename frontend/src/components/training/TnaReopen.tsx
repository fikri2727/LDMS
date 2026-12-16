"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { reopenDepartmentTna } from "@/app/(app)/tna/actions";

/** HR: open a submitted TNA again, with a note for whoever keys it in. */
export function TnaReopen({ departmentId, year }: { departmentId: number; year: number }) {
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  function reopen() {
    setError(null);
    if (!note.trim()) return setError("Write a note saying what needs to change.");
    start(async () => {
      const r = await reopenDepartmentTna(departmentId, year, note);
      if (r && "actionError" in r) setError(r.actionError);
      else router.refresh();
    });
  }

  return (
    <div className="mb-6 rounded-2xl border border-border bg-surface p-4">
      <p className="text-sm font-semibold text-text-primary">HR: reopen this TNA</p>
      <p className="text-xs text-text-muted">The HOD can change it and submit it again. They see your note.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="What needs to change?"
          aria-label="Note"
          className="min-w-64 flex-1 rounded-xl border border-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
        />
        <button
          type="button"
          disabled={pending}
          onClick={reopen}
          className="rounded-xl border border-border px-4 py-2 text-sm font-medium text-text-secondary hover:bg-gray-50 disabled:opacity-60"
        >
          {pending ? "Please wait..." : "Reopen"}
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-rose-600">{error}</p>}
    </div>
  );
}
