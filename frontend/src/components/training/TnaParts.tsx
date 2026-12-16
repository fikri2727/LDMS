import Link from "next/link";
import { TNA_STATUS_LABELS } from "@/lib/labels";
import type { SavedTnaItem } from "@/lib/tna-options";

export interface TnaPerson {
  id: number;
  staffNo: string;
  staffName: string;
}

export type TnaRowStatus = "NOT_SUBMITTED" | "PENDING" | "RETURNED" | "APPROVED";

/** One line in a TNA list: a person's own TNA, or a department's Team TNA. */
export interface TnaListRow {
  type: "own" | "team";
  key: string;
  href: string;
  departmentId: number | null;
  department: string | null;
  staffNo: string | null;
  staffName: string | null;
  people: number;
  tnaId: number | null;
  status: TnaRowStatus;
  items: number;
  approver: TnaPerson | null;
  turn: boolean;
  submittedAt: Date | null;
  approvedAt: Date | null;
  approvedBy: string | null;
  keyedBy?: string | null;
  keyers?: string[];
}

export interface SavedTna {
  id: number;
  status: TnaRowStatus;
  returnNote: string | null;
  updatedAt: Date;
  approvedAt: Date | null;
  approvedBy: TnaPerson | null;
  items: SavedTnaItem[];
}

const TONE: Record<string, string> = {
  APPROVED: "bg-primary/10 text-primary-dark",
  PENDING: "bg-purple/10 text-purple",
  RETURNED: "bg-amber-100 text-amber-700",
  NOT_SUBMITTED: "bg-gray-100 text-text-secondary",
};

export function TnaStatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${TONE[status] ?? TONE.NOT_SUBMITTED}`}>
      {TNA_STATUS_LABELS[status] ?? status}
    </span>
  );
}

/** The note shown to whoever has to change the TNA. */
export function ReturnedNote({ tna }: { tna: SavedTna | null }) {
  if (tna?.status !== "RETURNED") return null;
  return (
    <p className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <b>Sent back:</b> {tna.returnNote}
    </p>
  );
}

function teamNote(r: TnaListRow) {
  if (r.keyedBy) return `Keyed in by ${r.keyedBy}`;
  return r.keyers?.length ? `To be keyed in by ${r.keyers.join(" or ")}` : "Nobody to key it in yet";
}

export function TnaList({ rows, empty }: { rows: TnaListRow[]; empty: string }) {
  return (
    <div className="bg-surface rounded-2xl border border-border overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-gray-50 text-left text-text-muted text-xs uppercase tracking-wide">
          <tr>
            <th className="px-4 py-3 font-medium">Staff</th>
            <th className="px-4 py-3 font-medium">Department</th>
            <th className="px-4 py-3 font-medium">Needs</th>
            <th className="px-4 py-3 font-medium">Status</th>
            <th className="px-4 py-3 font-medium">Approver</th>
            <th className="px-4 py-3" />
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((r) => (
            <tr key={r.key} className={r.turn ? "bg-primary/5" : "hover:bg-gray-50"}>
              <td className="px-4 py-3">
                <p className="font-medium text-text-primary">
                  {r.type === "team" ? `Team TNA (${r.people} factory staff)` : r.staffName}
                </p>
                <p className="text-xs text-text-muted">{r.type === "team" ? teamNote(r) : r.staffNo}</p>
              </td>
              <td className="px-4 py-3 text-text-secondary">{r.department ?? "—"}</td>
              <td className="px-4 py-3 tabular-nums text-text-secondary">{r.items || "—"}</td>
              <td className="px-4 py-3">
                <TnaStatusBadge status={r.status} />
              </td>
              <td className="px-4 py-3 text-text-secondary">{r.approver?.staffName ?? "HR"}</td>
              <td className="px-4 py-3 text-right whitespace-nowrap">
                <Link
                  href={r.href}
                  className={
                    r.turn
                      ? "rounded-xl bg-primary-dark px-3 py-1.5 text-xs font-medium text-white hover:bg-primary"
                      : "rounded-xl border border-border px-3 py-1.5 text-xs font-medium text-text-secondary hover:bg-gray-50"
                  }
                >
                  {r.turn ? "Review" : r.status === "NOT_SUBMITTED" ? "Key in for them" : "View"}
                </Link>
              </td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={6} className="px-4 py-6 text-center text-text-muted">
                {empty}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
