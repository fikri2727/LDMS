import Link from "next/link";
import { redirect } from "next/navigation";
import { Plus } from "lucide-react";
import { requireSession } from "@/lib/guard";
import { canManageTraining } from "@/lib/rbac";
import { api } from "@/lib/api";
import { PROGRAM_LABELS } from "@/lib/labels";
import { computeDays, computeHours } from "@/lib/training-code";
import { attendedDayCount, ojtNotEvaluated } from "@/lib/attendance";
import { MyTrainingTable, type MyTrainingRow } from "@/components/training/MyTrainingTable";
import { MyTrainingStats } from "@/components/training/MyTrainingStats";
import { WhatIsOjtButton } from "@/components/training/WhatIsOjtButton";
import type { Ojt, ParticipateOjt, Participation, Training } from "@/lib/db-types";

interface MyTrainingData {
  trainings: (Training & { participations: Participation[] })[];
  ojts: (Ojt & { participants: ParticipateOjt[] })[];
  elearningAssignments: { moduleId: number; createdAt: Date; module: { title: string } }[];
  elearningCompletions: {
    moduleId: number;
    completedAt: Date;
    certificate: { id: number } | null;
    module: { title: string } | null;
  }[];
  moduleHours: Record<number, number>;
}

export default async function TrainingIndexPage() {
  const session = await requireSession();

  if (canManageTraining(session)) {
    redirect("/training/public");
  }

  const { trainings, ojts, elearningAssignments, elearningCompletions, moduleHours } = await api.get<MyTrainingData>(
    "/api/training/my"
  );

  // Build from the union of assignments and completions — a completed module's
  // assignment may since have been removed by an admin, but the completion record
  // (and the hours/credit for it) must still show up here.
  const assignmentByModuleId = new Map(elearningAssignments.map((a) => [a.moduleId, a]));
  const completionByModuleId = new Map(elearningCompletions.map((c) => [c.moduleId, c]));
  const elearningModuleIds = new Set([...assignmentByModuleId.keys(), ...completionByModuleId.keys()]);
  const elearningRows: MyTrainingRow[] = await Promise.all(
    [...elearningModuleIds].map(async (moduleId): Promise<MyTrainingRow> => {
      const assignment = assignmentByModuleId.get(moduleId);
      const completion = completionByModuleId.get(moduleId);
      const title = assignment?.module.title ?? completion?.module?.title ?? "Untitled Module";
      const hours = moduleHours[moduleId] ?? 0;
      const date = (completion?.completedAt ?? assignment?.createdAt ?? new Date()).toISOString();
      return {
        id: moduleId,
        type: "elearning",
        program: "E-Learning",
        title,
        href: `/elearning/learner/modules/${moduleId}`,
        startDate: date,
        endDate: date,
        hoursPerDay: hours,
        totalHours: hours,
        status: completion ? "COMPLETED" : "PENDING",
        evaluateHref: null,
        editHref: null,
        certificateHref: completion?.certificate ? `/elearning/learner/certificates/${completion.certificate.id}` : null,
      };
    })
  );

  const rows: MyTrainingRow[] = [
    ...trainings.map((t): MyTrainingRow => {
      const participation = t.participations[0];
      const hoursPerDay = computeHours(t.startTime, t.endTime);
      return {
        id: t.id,
        type: "training",
        program: PROGRAM_LABELS[t.program],
        title: t.title,
        href: `/training/public/${t.id}`,
        startDate: t.startDate.toISOString(),
        endDate: t.endDate.toISOString(),
        hoursPerDay,
        // Only the days this staff member attended (multi-day trainings).
        totalHours: attendedDayCount(participation?.attendedDays, computeDays(t.startDate, t.endDate)) * hoursPerDay,
        status: participation?.attendance ?? "PENDING",
        evaluateHref:
          participation && participation.attendance === "PENDING"
            ? `/training/public/${t.id}/survey/${participation.id}`
            : null,
        editHref: null,
        certificateHref: null,
      };
    }),
    ...ojts.map((o): MyTrainingRow => {
      const participant = o.participants[0];
      const status = participant?.attendance ?? "PENDING";
      const isOwner = o.createdByUserId === session.userId;
      return {
        id: o.id,
        type: "ojt",
        program: "OJT",
        title: o.title,
        href: `/training/ojt/${o.id}`,
        startDate: o.startDate.toISOString(),
        endDate: o.endDate.toISOString(),
        hoursPerDay: o.totalHour,
        totalHours: o.totalDay * o.totalHour,
        status,
        evaluateHref:
          participant && (status === "PENDING" || ojtNotEvaluated(participant)) ? `/training/ojt/${o.id}/survey/${participant.id}` : null,
        editHref: isOwner ? `/training/ojt/${o.id}/edit` : null,
        certificateHref: null,
      };
    }),
    ...elearningRows,
  ].sort((a, b) => new Date(b.startDate).getTime() - new Date(a.startDate).getTime());

  const completedRows = rows.filter((r) => r.status === "COMPLETED");
  const stats = {
    total: rows.length,
    pending: rows.filter((r) => r.status === "PENDING").length,
    completed: completedRows.length,
    totalHours: completedRows.reduce((sum, r) => sum + r.totalHours, 0),
  };

  return (
    <div>
      <div data-tour="my-stats" className="mb-6">
        <MyTrainingStats {...stats} />
      </div>

      <div className="flex items-center justify-between mb-4">
        <p className="text-text-muted text-sm">{rows.length} training record(s)</p>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <WhatIsOjtButton />
          <Link
            href="/training/ojt/new?self=1"
            data-tour="add-my-ojt"
            className="flex items-center gap-1.5 rounded-xl bg-primary-dark hover:bg-primary text-white text-sm font-medium px-4 py-2 transition-colors"
          >
            <Plus size={16} /> Add My OJT
          </Link>
        </div>
      </div>
      <div data-tour="my-list"><MyTrainingTable rows={rows} /></div>
    </div>
  );
}
