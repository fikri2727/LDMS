import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { api } from "@/lib/api";
import type { TnaTrainingOption } from "@/lib/db-types";
import { TnaForm } from "@/components/training/TnaForm";
import { ReturnedNote, TnaStatusBadge, type SavedTna, type TnaPerson } from "@/components/training/TnaParts";
import { buildTrainingOptionsMap, tnaFormState } from "@/lib/tna-options";
import { reviewTna } from "@/app/(app)/tna/actions";

/** One person's TNA, for whoever approves it: change, approve, send back, or key it in for them. */
export default async function StaffTnaPage({ params }: { params: Promise<{ userId: string }> }) {
  const userId = Number((await params).userId);
  const year = new Date().getFullYear();
  const { user, tna, approver, trainingOptions } = await api.get<{
    user: TnaPerson & { department: { name: string } | null };
    approver: TnaPerson | null;
    tna: SavedTna | null;
    trainingOptions: TnaTrainingOption[];
  }>(`/api/tna/staff/${userId}`, { year }, { on403: "/tna" });
  const approved = tna?.status === "APPROVED";

  return (
    <div>
      <Link href="/tna/team" className="flex items-center gap-1.5 text-sm text-text-secondary hover:text-text-primary mb-4">
        <ArrowLeft size={15} /> Back to TNA
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-xl font-semibold text-text-primary">
            {user.staffName} ({user.staffNo}) — {year}
          </h1>
          <p className="text-sm text-text-secondary mt-1">
            {user.department?.name ?? "—"} · Approver: {approver?.staffName ?? "HR"}
          </p>
          <p className="text-sm text-text-secondary mt-1">
            {approved
              ? `Approved by ${tna.approvedBy?.staffName ?? "—"}. To change it, reopen it with a note.`
              : tna
                ? "Change anything you disagree with, then approve it. Or send it back with a note."
                : "Nothing submitted yet. You can key it in for them; it is approved when you save."}
          </p>
        </div>
        <TnaStatusBadge status={tna?.status ?? "NOT_SUBMITTED"} />
      </div>
      <ReturnedNote tna={tna} />
      <TnaForm
        action={reviewTna.bind(null, userId, year)}
        mode="review"
        initial={tnaFormState(tna?.items)}
        readOnly={approved}
        canSendBack={!!tna}
        submitLabel="Approve"
        confirmText={`Approve ${user.staffName}'s TNA? It will be locked.`}
        doneHref="/tna/team"
        trainingOptions={buildTrainingOptionsMap(trainingOptions)}
      />
    </div>
  );
}
