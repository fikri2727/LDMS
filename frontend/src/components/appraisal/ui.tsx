import Link from "next/link";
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
}

/** A list of staff with status, score and Open / Report buttons (team, division). */
export function StaffTable({
  rows,
  second,
  empty,
}: {
  rows: StaffRow[];
  second: { label: string; value: (r: StaffRow) => string };
  empty: string;
}) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
      <table className="w-full text-sm">
        <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-text-muted">
          <tr>
            <th className="px-4 py-3 font-medium">Staff</th>
            <th className="px-4 py-3 font-medium">{second.label}</th>
            <th className="px-4 py-3 font-medium">Status</th>
            <th className="px-4 py-3 font-medium">Score</th>
            <th className="px-4 py-3" />
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.length === 0 && (
            <tr>
              <td colSpan={5} className="px-4 py-6 text-center text-text-muted">
                {empty}
              </td>
            </tr>
          )}
          {rows.map((r) => (
            <tr key={r.no} className={r.turn ? "bg-primary/5" : "hover:bg-gray-50"}>
              <td className="px-4 py-3">
                <p className="font-medium text-text-primary">{r.name}</p>
                <p className="text-xs text-text-muted">{r.no}</p>
              </td>
              <td className="px-4 py-3 text-text-secondary">{second.value(r)}</td>
              <td className="px-4 py-3">
                <StatusPill status={r.status} turn={r.turn} />
              </td>
              <td className="px-4 py-3">
                <ScoreCell score={r.score} />
              </td>
              <td className="px-4 py-3 text-right whitespace-nowrap">
                {r.canReport && (
                  <Link
                    href={`/appraisal/${r.no}/report`}
                    className="mr-2 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-text-secondary hover:bg-gray-50"
                  >
                    Report
                  </Link>
                )}
                <Link
                  href={`/appraisal/${r.no}`}
                  className={
                    r.turn
                      ? "rounded-lg bg-primary-dark px-3 py-1.5 text-xs font-medium text-white hover:bg-primary"
                      : "rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-text-secondary hover:bg-gray-50"
                  }
                >
                  {r.turn ? "Open" : "View"}
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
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
