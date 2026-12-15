import { RATING_COLORS, STATUS_LABEL, STATUS_TONE, fmt } from "@/lib/appraisal";

export function StatusPill({ status, turn }: { status: string; turn?: boolean }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_TONE[status] ?? STATUS_TONE.none}`}>
        {STATUS_LABEL[status] ?? status}
      </span>
      {turn && (
        <span className="inline-flex rounded-full bg-primary-dark px-2.5 py-0.5 text-xs font-semibold text-white">Your turn</span>
      )}
    </span>
  );
}

export interface RowScore {
  total: number;
  rating: number;
  label: string;
}

export function ScoreCell({ score }: { score: RowScore | null }) {
  if (!score) return <span className="text-text-muted">—</span>;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className="h-2 w-2 rounded-full" style={{ background: RATING_COLORS[score.rating] }} />
      <b className="tabular-nums text-text-primary">{fmt(score.total)}</b>
      <span className="text-xs text-text-muted">{score.label}</span>
    </span>
  );
}

export interface StaffRow {
  no: string;
  name: string;
  pos: string;
  grade: string;
  dept: string;
  union: boolean;
  status: string;
  statusLabel: string;
  turn: boolean;
  score: RowScore | null;
  appraiserNo: string | null;
  appraiserName: string;
  hodNo: string | null;
  hodName: string;
  canReport: boolean;
  updatedAt: Date | null;
  probation: boolean;
  joined: Date | null;
}

export function SectionHead({ eyebrow, title, text }: { eyebrow?: string; title: string; text?: string }) {
  return (
    <div className="mb-3">
      {eyebrow && <p className="text-xs font-semibold uppercase tracking-wide text-primary-dark">{eyebrow}</p>}
      <h2 className="text-lg font-semibold text-text-primary">{title}</h2>
      {text && <p className="mt-0.5 text-sm text-text-secondary">{text}</p>}
    </div>
  );
}
