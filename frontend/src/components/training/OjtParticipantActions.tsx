"use client";

import { useTransition } from "react";
import { RotateCcw, Trash2, UserX } from "lucide-react";
import { useConfirm } from "@/components/ui/ConfirmProvider";

export function OjtParticipantActions({
  onRemove,
  attendance,
  canMarkAbsent = false,
  completedNoRating = false,
  onMarkAbsent,
  onUndoAbsent,
}: {
  onRemove: () => Promise<void>;
  attendance?: string;
  /** OJT managers only: Mark absent (pending) / Undo absent (absent). */
  canMarkAbsent?: boolean;
  /** Completed with "Mark all as complete" (no answers), so it can be undone. */
  completedNoRating?: boolean;
  onMarkAbsent?: () => Promise<void>;
  onUndoAbsent?: () => Promise<void>;
}) {
  const [pending, startTransition] = useTransition();
  const confirm = useConfirm();

  return (
    <span className="flex items-center gap-1">
      {canMarkAbsent && attendance === "PENDING" && onMarkAbsent && (
        <button
          disabled={pending}
          title="Mark absent"
          onClick={async () => {
            if (await confirm("Mark this participant absent? No evaluation is expected from them.")) startTransition(onMarkAbsent);
          }}
          className="p-1.5 text-gray-400 hover:text-amber-600"
        >
          <UserX size={15} />
        </button>
      )}
      {canMarkAbsent && (attendance === "ABSENT" || completedNoRating) && onUndoAbsent && (
        <button
          disabled={pending}
          title={`Undo ${completedNoRating ? "complete" : "absent"} (back to pending evaluation)`}
          onClick={() => startTransition(onUndoAbsent)}
          className="p-1.5 text-gray-400 hover:text-primary-dark"
        >
          <RotateCcw size={15} />
        </button>
      )}
      <button
        disabled={pending}
        title="Remove participant"
        onClick={async () => {
          if (await confirm("Remove this participant from the OJT?")) startTransition(onRemove);
        }}
        className="p-1.5 text-gray-400 hover:text-red-600"
      >
        <Trash2 size={15} />
      </button>
    </span>
  );
}
