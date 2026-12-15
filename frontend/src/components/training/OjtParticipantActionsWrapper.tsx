"use client";

import { OjtParticipantActions } from "@/components/training/OjtParticipantActions";

export function OjtParticipantActionsWrapper({
  ojtId,
  participationId,
  onRemove,
  attendance,
  canMarkAbsent = false,
  completedNoRating = false,
  onMarkAbsent,
  onUndoAbsent,
}: {
  ojtId: number;
  participationId: number;
  onRemove: (ojtId: number, participationId: number) => Promise<void>;
  attendance?: string;
  canMarkAbsent?: boolean;
  completedNoRating?: boolean;
  onMarkAbsent?: (ojtId: number, participationId: number) => Promise<void>;
  onUndoAbsent?: (ojtId: number, participationId: number) => Promise<void>;
}) {
  return (
    <OjtParticipantActions
      onRemove={() => onRemove(ojtId, participationId)}
      attendance={attendance}
      canMarkAbsent={canMarkAbsent}
      completedNoRating={completedNoRating}
      onMarkAbsent={onMarkAbsent ? () => onMarkAbsent(ojtId, participationId) : undefined}
      onUndoAbsent={onUndoAbsent ? () => onUndoAbsent(ojtId, participationId) : undefined}
    />
  );
}
