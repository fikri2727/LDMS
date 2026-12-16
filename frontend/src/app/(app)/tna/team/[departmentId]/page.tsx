import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { api } from "@/lib/api";
import type { TnaTrainingOption } from "@/lib/db-types";
import { TnaForm, type TeamMember } from "@/components/training/TnaForm";
import { ReturnedNote, TnaStatusBadge, type SavedTna, type TnaPerson } from "@/components/training/TnaParts";
import { buildTrainingOptionsMap, tnaFormState } from "@/lib/tna-options";
import { saveTeamTna } from "@/app/(app)/tna/actions";

/** Team TNA: one form for a department's factory staff, ticking who needs each training. */
export default async function TeamTnaPage({ params }: { params: Promise<{ departmentId: string }> }) {
  const departmentId = Number((await params).departmentId);
  const year = new Date().getFullYear();
  const t = await api.get<{
    department: { id: number; name: string };
    tna: SavedTna | null;
    keyedBy: TnaPerson | null;
    approver: TnaPerson | null;
    members: TeamMember[];
    canKey: boolean;
    canReview: boolean;
    selfApproves: boolean;
    trainingOptions: TnaTrainingOption[];
  }>(`/api/tna/team/${departmentId}`, { year }, { on403: "/tna" });
  const status = t.tna?.status ?? "NOT_SUBMITTED";
  const approver = t.approver?.staffName ?? "HR";
  // Reviewing = it was sent and I approve it. Otherwise I'm keying it in.
  const review = t.canReview && (status === "PENDING" || status === "APPROVED" || !t.canKey);
  const readOnly = status === "APPROVED" || (!review && !t.canKey);
  const version = t.tna ? t.tna.updatedAt.toISOString() : "";
  const keyConfirm = t.selfApproves
    ? "Save this Team TNA? You are the HOD, so it is approved straight away."
    : `Send this Team TNA to ${approver} for approval?`;

  return (
    <div>
      <Link href="/tna/team" className="flex items-center gap-1.5 text-sm text-text-secondary hover:text-text-primary mb-4">
        <ArrowLeft size={15} /> Back to TNA
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-xl font-semibold text-text-primary">
            Team TNA: {t.department.name} — {year}
          </h1>
          <p className="text-sm text-text-secondary mt-1">
            {t.members.length} factory staff · {t.keyedBy ? `Keyed in by ${t.keyedBy.staffName} · ` : ""}Approver: {approver}
          </p>
          <p className="text-sm text-text-secondary mt-1">
            {status === "APPROVED"
              ? `Approved by ${t.tna?.approvedBy?.staffName ?? "—"} and locked.${review ? " To change it, reopen it with a note." : ""}`
              : review
                ? "Change anything you disagree with, then approve it. Or send it back with a note."
                : "Add each training once and tick who needs it. The skill levels are for the team as a whole."}
          </p>
        </div>
        <TnaStatusBadge status={status} />
      </div>
      <ReturnedNote tna={t.tna} />
      <TnaForm
        action={saveTeamTna.bind(null, departmentId, year, version, review)}
        mode={review ? "review" : "key"}
        initial={tnaFormState(t.tna?.items)}
        readOnly={readOnly}
        canSendBack={review && !!t.tna}
        submitLabel={review ? "Approve" : t.selfApproves ? "Save and approve" : "Send for approval"}
        confirmText={review ? "Approve this Team TNA? It will be locked." : keyConfirm}
        doneHref="/tna/team"
        trainingOptions={buildTrainingOptionsMap(t.trainingOptions)}
        members={t.members}
      />
    </div>
  );
}
