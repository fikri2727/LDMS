import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { format } from "date-fns";
import { requireSession } from "@/lib/guard";
import { canManageTraining } from "@/lib/rbac";
import { api } from "@/lib/api";
import { ATTENDANCE_LABELS, PLATFORM_LABELS, PROGRAM_LABELS } from "@/lib/labels";
import { computeDays } from "@/lib/training-code";
import { attendedDayNumbers, dayDate } from "@/lib/attendance";
import { PrintButton } from "@/components/ui/PrintButton";
import type { Department, Participation, Pme, Training, User } from "@/lib/db-types";

type TrainingDetail = Training & {
  participations: (Participation & { user: User & { department: Department | null }; pme: Pme | null })[];
};

/**
 * Training attendance record for HR and auditors: the training details, who attended which day,
 * attendance status, evaluation and remarks, with sign-off lines. Print it or save it as a PDF.
 */
export default async function TrainingAttendanceRecord({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  if (!canManageTraining(session)) redirect("/training");
  const { id } = await params;
  const { training } = await api.get<{ training: TrainingDetail }>(`/api/training/public/${Number(id)}`);

  const totalDays = computeDays(training.startDate, training.endDate);
  const multiDay = totalDays > 1;
  const days = Array.from({ length: totalDays }, (_, i) => i + 1);
  const rows = [...training.participations].sort((a, b) => a.user.staffName.localeCompare(b.user.staffName));
  const count = (status: string) => rows.filter((p) => p.attendance === status).length;
  const generated = format(new Date(), "d MMM yyyy, h:mm a");
  const landscape = totalDays > 3;

  const details: [string, string][] = [
    ["Training code", training.trainingCode],
    ["Training title", training.title],
    ["Program", PROGRAM_LABELS[training.program] ?? training.program],
    ["Platform", PLATFORM_LABELS[training.platform] ?? training.platform],
    [
      "Dates",
      `${format(training.startDate, "d MMM yyyy")} – ${format(training.endDate, "d MMM yyyy")} (${totalDays} day${totalDays === 1 ? "" : "s"})`,
    ],
    ["Time", `${training.startTime} – ${training.endTime}`],
    ["Venue", training.venue],
    ["Trainer", training.trainer],
    ["Training provider", training.trainingProvider ?? "—"],
    ["HRDC claimable", training.hrdcClaimable ? `Yes${training.hrdcGrantId ? ` · Grant ID ${training.hrdcGrantId}` : ""}` : "No"],
  ];

  const cell = "border border-gray-400 px-2 py-1.5 align-top";
  const head = `${cell} bg-gray-100 text-left font-semibold`;

  return (
    <>
      <style>{`@page { size: A4 ${landscape ? "landscape" : "portrait"}; margin: 12mm; }`}</style>

      <div className="print:hidden sticky top-0 z-10 border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-[1000px] flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link
            href={`/training/public/${training.id}`}
            className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800"
          >
            <ArrowLeft size={15} /> Back to training
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs text-gray-500">To download, choose &quot;Save as PDF&quot; as the printer.</span>
            <PrintButton />
          </div>
        </div>
      </div>

      <article
        className={`mx-auto my-6 bg-white px-10 py-9 text-[12.5px] leading-snug text-gray-900 shadow-sm print:my-0 print:max-w-none print:px-0 print:py-0 print:shadow-none ${
          landscape ? "max-w-[1100px]" : "max-w-[820px]"
        }`}
        style={{ fontFamily: "Arial, Helvetica, sans-serif" }}
      >
        <header className="mb-5 text-center">
          <Image
            src="/tamco-logo.png"
            alt="TAMCO"
            width={1024}
            height={305}
            unoptimized
            priority
            className="mx-auto mb-2 h-11 w-auto"
          />
          <p className="text-[15px] font-bold">TAMCO SWITCHGEAR (MALAYSIA) SDN. BHD</p>
          <h1 className="mt-1 text-[14px] font-bold tracking-wide">TRAINING ATTENDANCE RECORD</h1>
        </header>

        <table className="mb-4 w-full border-collapse">
          <tbody>
            {details.map(([k, v]) => (
              <tr key={k}>
                <th scope="row" className={`${head} w-44`}>
                  {k}
                </th>
                <td className={cell}>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <p className="mb-2">
          <b>{rows.length}</b> participant{rows.length === 1 ? "" : "s"}: <b>{count("COMPLETED")}</b>{" "}
          {ATTENDANCE_LABELS.COMPLETED.toLowerCase()}, <b>{count("ABSENT")}</b> absent, <b>{count("PENDING")}</b>{" "}
          {ATTENDANCE_LABELS.PENDING.toLowerCase()}.
          {multiDay && " ✓ = attended that day, ✗ = did not attend."}
        </p>

        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={`${head} w-8`}>No.</th>
              <th className={head}>Name</th>
              <th className={`${head} w-20`}>Staff No.</th>
              <th className={head}>Department</th>
              {multiDay &&
                days.map((d) => (
                  <th key={d} className={`${head} w-14 text-center`}>
                    Day {d}
                    <span className="block text-[10.5px] font-normal">{dayDate(training.startDate, d)}</span>
                  </th>
                ))}
              <th className={`${head} w-24`}>Attendance</th>
              <th className={`${head} w-24`}>Evaluation</th>
              <th className={head}>Remark</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p, i) => {
              const attended = new Set(p.attendance === "ABSENT" ? [] : attendedDayNumbers(p.attendedDays, totalDays));
              return (
                <tr key={p.id} className="break-inside-avoid">
                  <td className={`${cell} tabular-nums`}>{i + 1}</td>
                  <td className={cell}>{p.user.staffName}</td>
                  <td className={`${cell} tabular-nums`}>{p.user.staffNo}</td>
                  <td className={cell}>{p.user.department?.name ?? "—"}</td>
                  {multiDay &&
                    days.map((d) => (
                      <td key={d} className={`${cell} text-center font-semibold`}>
                        {p.attendance === "PENDING" ? "" : attended.has(d) ? "✓" : "✗"}
                      </td>
                    ))}
                  <td className={cell}>{ATTENDANCE_LABELS[p.attendance] ?? p.attendance}</td>
                  <td className={cell}>{p.courseRelevance != null ? "Submitted" : "—"}</td>
                  <td className={cell}>{p.remark ?? ""}</td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={20} className={`${cell} text-center text-gray-500`}>
                  No participants.
                </td>
              </tr>
            )}
          </tbody>
        </table>

        <section className="mt-10 grid grid-cols-2 gap-12 break-inside-avoid">
          {[
            ["Prepared by", session.staffName],
            ["Verified by (HR)", ""],
          ].map(([label, name]) => (
            <div key={label}>
              <p className="mb-10 font-semibold">{label}:</p>
              <div className="border-t border-gray-500 pt-1">
                <p>Name: {name}</p>
                <p>Date:</p>
              </div>
            </div>
          ))}
        </section>

        <footer className="mt-8 border-t border-gray-200 pt-2 text-[10.5px] text-gray-500">
          Printed from TAMCO LDMS on {generated} by {session.staffName}.
        </footer>
      </article>
    </>
  );
}
