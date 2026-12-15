import Link from "next/link";
import { headers } from "next/headers";
import { ArrowLeft, Download, Pencil, Eye } from "lucide-react";
import { format } from "date-fns";
import QRCode from "qrcode";
import { requireSession } from "@/lib/guard";
import { canEvaluateOnBehalf, canManageOjt } from "@/lib/rbac";
import { api } from "@/lib/api";
import { ojtNotEvaluated } from "@/lib/attendance";
import { TRAINER_TYPE_LABELS } from "@/lib/labels";
import { AddParticipantForm } from "@/components/training/AddParticipantForm";
import { CompleteAllButton } from "@/components/training/CompleteAllButton";
import { OjtParticipantActionsWrapper } from "@/components/training/OjtParticipantActionsWrapper";
import { CopyLinkButton } from "@/components/ui/CopyLinkButton";
import {
  ParticipantRows,
  ParticipantSearchInput,
  ParticipantSearchProvider,
  ParticipantSortTh,
} from "@/components/training/ParticipantSearch";
import { addOjtParticipant, completeAllOjt, markOjtAbsent, removeOjtParticipant, undoOjtAbsent } from "@/app/(app)/training/ojt/actions";
import type { Ojt, ParticipateOjt, StaffOption, User } from "@/lib/db-types";

type ParticipantRow = ParticipateOjt & { user: User; clerk: Pick<User, "id" | "staffNo" | "staffName"> | null };

/** What the Participants search matches against. */
function participantSearchText(p: ParticipantRow) {
  return `${p.user.staffName} ${p.user.staffNo} ${p.department ?? ""}`;
}

function ParticipantTable({
  title,
  rows,
  ojtId,
  currentUserId,
  manage,
  onBehalf,
}: {
  title: string;
  rows: ParticipantRow[];
  ojtId: number;
  currentUserId: number;
  manage: boolean;
  onBehalf: boolean;
}) {
  return (
    <div className="mb-6">
      <h4 className="text-xs font-semibold text-text-muted uppercase tracking-wide mb-2">{title}</h4>
      <div className="bg-surface rounded-2xl border border-border shadow-[var(--shadow-card)] overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-text-muted text-xs uppercase tracking-wide">
            <tr>
              <th className="px-4 py-3 font-medium w-12">No.</th>
              <ParticipantSortTh sortKey="staff" label="Staff" />
              <ParticipantSortTh sortKey="rateBefore" label="Rate Before OJT" />
              <ParticipantSortTh sortKey="rateAfter" label="Rate After OJT" />
              <ParticipantSortTh sortKey="keyInBy" label="Key In By" />
              <ParticipantSortTh sortKey="action" label="Actions" className="px-4 py-3 text-right [&>button]:ml-auto" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            <ParticipantRows
              colSpan={6}
              rows={rows.map((p) => ({
                id: p.id,
                search: participantSearchText(p),
                sort: {
                  staff: p.user.staffName,
                  rateBefore: p.q2 ?? -1, // not yet rated -> first when ascending
                  rateAfter: p.q3 ?? -1,
                  keyInBy: p.clerk?.staffName ?? "Self",
                  // Evaluate (still pending) first, then View (done), then anything else
                  action: p.attendance === "PENDING" ? 0 : p.attendance === "COMPLETED" ? 1 : 2,
                },
                cells: (
                  <>
                <td className="px-4 py-3 text-text-primary">
                  {p.user.staffName}
                  <span className="text-text-muted ml-1">({p.user.staffNo})</span>
                </td>
                {p.attendance === "ABSENT" ? (
                  <td colSpan={2} className="px-4 py-3">
                    <span className="inline-flex rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-600">Absent</span>
                  </td>
                ) : ojtNotEvaluated(p) ? (
                  <td colSpan={2} className="px-4 py-3">
                    <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                      Completed · not evaluated yet
                    </span>
                  </td>
                ) : (
                  <>
                    <td className="px-4 py-3 text-text-secondary">{p.q2 ?? "—"}</td>
                    <td className="px-4 py-3 text-text-secondary">{p.q3 ?? "—"}</td>
                  </>
                )}
                <td className="px-4 py-3 text-text-secondary">{p.clerk?.staffName ?? "Self"}</td>
                <td className="px-4 py-3 text-right">
                  <div className="flex items-center justify-end gap-2">
                    {(p.attendance === "PENDING" || ojtNotEvaluated(p)) && (p.userId === currentUserId || onBehalf) && (
                      <Link
                        href={`/training/ojt/${ojtId}/survey/${p.id}`}
                        title={p.userId === currentUserId ? undefined : "Fill in the evaluation on this participant's behalf"}
                        className="inline-flex rounded-xl bg-primary-dark text-white text-xs font-medium px-3 py-1.5 hover:bg-primary transition-colors"
                      >
                        Evaluate
                      </Link>
                    )}
                    {(manage || p.userId === currentUserId) && p.attendance === "COMPLETED" && !ojtNotEvaluated(p) && (
                      <Link
                        href={`/training/ojt/${ojtId}/survey/${p.id}`}
                        title="View evaluation"
                        className="flex items-center gap-1 rounded-xl border border-border text-xs font-medium px-2.5 py-1.5 text-text-secondary hover:bg-gray-50"
                      >
                        <Eye size={13} /> View
                      </Link>
                    )}
                    {(manage || p.userId === currentUserId) && (
                      <OjtParticipantActionsWrapper
                        ojtId={ojtId}
                        participationId={p.id}
                        onRemove={removeOjtParticipant}
                        attendance={p.attendance}
                        canMarkAbsent={manage}
                        completedNoRating={ojtNotEvaluated(p)}
                        onMarkAbsent={markOjtAbsent}
                        onUndoAbsent={undoOjtAbsent}
                      />
                    )}
                  </div>
                </td>
                  </>
                ),
              }))}
            />
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-text-muted text-sm">
                  None
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default async function OjtDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  const { id } = await params;
  const ojtId = Number(id);

  // Staff only receive their own participation row; managers get the full roster + staff options.
  const { ojt, staffOptions } = await api.get<{ ojt: Ojt & { participants: ParticipantRow[]; canManage?: boolean }; staffOptions: StaffOption[] }>(`/api/ojt/${ojtId}`);

  // Admin manages every OJT; a Clerk only the ones they keyed in or uploaded (the API decides).
  const manage = ojt.canManage ?? canManageOjt(session);
  const onBehalf = canEvaluateOnBehalf(session);
  const canEdit = manage || ojt.createdByUserId === session.userId;
  const backHref = manage ? "/training/ojt" : "/training";
  const backLabel = manage ? "Back to OJT Records" : "Back to My Training";

  let qrDataUrl: string | null = null;
  let checkinUrl: string | null = null;
  if (manage) {
    const hdrs = await headers();
    const host = hdrs.get("x-forwarded-host") ?? hdrs.get("host");
    const proto = hdrs.get("x-forwarded-proto") ?? (process.env.NODE_ENV === "production" ? "https" : "http");
    checkinUrl = `${proto}://${host}/checkin/ojt/${ojt.id}`;
    qrDataUrl = await QRCode.toDataURL(checkinUrl, { width: 240, margin: 1 });
  }

  // Regular staff only see their own participation row — not the full roster.
  const visibleParticipants = manage
    ? ojt.participants
    : ojt.participants.filter((p: ParticipantRow) => p.userId === session.userId);

  const pendingCount = ojt.participants.filter((p: ParticipantRow) => p.attendance === "PENDING").length;

  const permanent = visibleParticipants.filter((p: ParticipantRow) => p.user.designation !== "CONTRACT");
  const contract = visibleParticipants.filter((p: ParticipantRow) => p.user.designation === "CONTRACT");

  return (
    <div>
      <Link href={backHref} className="flex items-center gap-1.5 text-sm text-text-muted hover:text-text-secondary mb-4">
        <ArrowLeft size={15} /> {backLabel}
      </Link>

      <div className="flex items-start justify-between mb-6">
        <div>
          <p className="text-xs text-text-muted font-mono mb-1">{ojt.trainingCode}</p>
          <h2 className="text-xl font-semibold text-text-primary">{ojt.title}</h2>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {manage && (
            <Link
              href={`/print/ojt/${ojt.id}`}
              target="_blank"
              className="flex items-center gap-1.5 rounded-xl border border-border text-sm font-medium px-3 py-2 text-text-secondary hover:bg-gray-50"
            >
              <Download size={15} /> Download report
            </Link>
          )}
          {canEdit && (
            <Link
              href={`/training/ojt/${ojt.id}/edit`}
              className="flex items-center gap-1.5 rounded-xl border border-border text-sm font-medium px-3 py-2 text-text-secondary hover:bg-gray-50"
            >
              <Pencil size={15} /> Edit
            </Link>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-8 text-sm">
        <div>
          <p className="text-text-muted">Trainer Type</p>
          <p className="text-text-primary">{TRAINER_TYPE_LABELS[ojt.trainerType]}</p>
        </div>
        <div>
          <p className="text-text-muted">Trainer Name</p>
          <p className="text-text-primary">{ojt.trainerName}</p>
        </div>
        <div>
          <p className="text-text-muted">Venue</p>
          <p className="text-text-primary">{ojt.venue}</p>
        </div>
        <div>
          <p className="text-text-muted">Dates</p>
          <p className="text-text-primary">
            {format(ojt.startDate, "d MMM yyyy")} – {format(ojt.endDate, "d MMM yyyy")}
          </p>
        </div>
        <div>
          <p className="text-text-muted">Time</p>
          <p className="text-text-primary">
            {ojt.startTime} – {ojt.endTime}
          </p>
        </div>
        <div>
          <p className="text-text-muted">Total Days / Hours</p>
          <p className="text-text-primary">
            {ojt.totalDay} day(s) / {ojt.totalHour}h
          </p>
        </div>
      </div>

      {manage && qrDataUrl && checkinUrl && (
        <div className="mb-8 rounded-2xl border border-border bg-surface shadow-[var(--shadow-card)] p-5 flex flex-col sm:flex-row sm:items-center gap-5">
          {/* eslint-disable-next-line @next/next/no-img-element -- data: URL, next/image doesn't support this */}
          <img
            src={qrDataUrl}
            alt="Check-in QR code"
            width={140}
            height={140}
            className="rounded-lg border border-border"
          />
          <div>
            <h3 className="text-sm font-semibold text-text-muted uppercase tracking-wide mb-1">
              Self Check-in QR Code
            </h3>
            <p className="text-sm text-text-secondary mb-3">
              Staff scan this, enter their Staff ID, and go straight to their OJT evaluation — no login needed.
            </p>
            <div className="flex flex-wrap gap-3">
              <a
                href={qrDataUrl}
                download={`checkin-ojt-qr-${ojt.trainingCode}.png`}
                className="rounded-xl border border-border text-sm font-medium px-3 py-1.5 text-text-secondary hover:bg-gray-50"
              >
                Download QR
              </a>
              <a
                href={checkinUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-xl border border-border text-sm font-medium px-3 py-1.5 text-text-secondary hover:bg-gray-50"
              >
                Open link
              </a>
              <CopyLinkButton text={checkinUrl} />
            </div>
          </div>
        </div>
      )}

      {/* One search + sort for both tables (Permanent and Contract) */}
      <ParticipantSearchProvider items={visibleParticipants.map(participantSearchText)}>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-sm font-semibold text-text-muted uppercase tracking-wide">Participants</h3>
            <ParticipantSearchInput />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {manage && onBehalf && pendingCount > 0 && (
              <CompleteAllButton count={pendingCount} onComplete={completeAllOjt.bind(null, ojt.id)} />
            )}
            {manage && <AddParticipantForm staffOptions={staffOptions} onAdd={addOjtParticipant.bind(null, ojt.id)} />}
          </div>
        </div>

        <ParticipantTable title="Permanent Staff" rows={permanent} ojtId={ojtId} currentUserId={session.userId} manage={manage} onBehalf={onBehalf} />
        <ParticipantTable title="Contract Staff" rows={contract} ojtId={ojtId} currentUserId={session.userId} manage={manage} onBehalf={onBehalf} />
      </ParticipantSearchProvider>
    </div>
  );
}
