"use client";

import { OjtParticipantActions } from "@/components/training/OjtParticipantActions";

export function OjtParticipantActionsWrapper({
  ojtId,
  participationId,
  onRemove,
  attendance,
  canMarkAbsent = false,
  onMarkAbsent,
  onUndoAbsent,
}: {
  ojtId: number;
  participationId: number;
  onRemove: (ojtId: number, participationId: number) => Promise<void>;
  attendance?: string;
  canMarkAbsent?: boolean;
  onMarkAbsent?: (ojtId: number, participationId: number) => Promise<void>;
  onUndoAbsent?: (ojtId: number, participationId: number) => Promise<void>;
}) {
  return (
    <OjtParticipantActions
      onRemove={() => onRemove(ojtId, participationId)}
      attendance={attendance}
      canMarkAbsent={canMarkAbsent}
      onMarkAbsent={onMarkAbsent ? () => onMarkAbsent(ojtId, participationId) : undefined}
      onUndoAbsent={onUndoAbsent ? () => onUndoAbsent(ojtId, participationId) : undefined}
    />
  );
}
