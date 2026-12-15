import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { format } from "date-fns";
import { requireSession } from "@/lib/guard";
import { canManageTraining } from "@/lib/rbac";
import { api } from "@/lib/api";
import { PROGRAM_LABELS } from "@/lib/labels";
import { PrintButton } from "@/components/ui/PrintButton";
import { RATING_LABELS, RATING_QUESTIONS } from "@/components/training/SurveyResults";
import type { Participation, StaffOption, Training } from "@/lib/db-types";

/**
 * A submitted Post-Training Survey as a printable TAMCO form ("Save as PDF" in the print dialog).
 * Same access as the survey page: the participant themself or a training admin (the API refuses anyone else).
 */
export default async function SurveyRecord({ params }: { params: Promise<{ trainingId: string; participationId: string }> }) {
  const session = await requireSession();
  const { trainingId, participationId } = await params;
  const tid = Number(trainingId);
  const p = await api.get<Participation & { training: Training; user: StaffOption }>(
    `/api/training/public/${tid}/participations/${Number(participationId)}`,
    undefined,
    { on403: `/training/public/${tid}` },
  );
  const back = `/training/public/${tid}/survey/${p.id}`;
  if (p.attendance !== "COMPLETED" || (p.userId !== session.userId && !canManageTraining(session))) redirect(back);

  const t = p.training;
  const d = (v: Date | null) => (v ? format(v, "d MMM yyyy") : "—");
  const cell = "border border-gray-400 px-2 py-1.5 align-top";
  const head = `${cell} bg-gray-100 text-left font-semibold`;

  const details: [string, string][] = [
    ["Staff name", p.user.staffName],
    ["Staff No.", p.user.staffNo],
    ["Training code", t.trainingCode],
    ["Training title", t.title],
    ["Program", PROGRAM_LABELS[t.program] ?? t.program],
    ["Training dates", `${d(t.startDate)} – ${d(t.endDate)}`],
    ["Venue", t.venue || "—"],
    ["Trainer", t.trainer || "—"],
  ];

  const scores = RATING_QUESTIONS.map((q) => p[q.name as keyof Participation] as number | null);
  const rated = scores.filter((s): s is number => s != null);
  const average = rated.length ? (rated.reduce((a, b) => a + b, 0) / rated.length).toFixed(1) : "—";

  const texts: [string, string, string | null][] = [
    ["Identify what you have learnt from the course", "Kenalpasti perkara yang telah anda pelajari dalam kursus ini", p.whatLearnt],
    [
      "Explain your personal action plans on how to apply what you have learnt on the job",
      "Terangkan bagaimana anda akan mengaplikasikan perkara yang telah anda pelajari dalam tugas anda",
      p.actionPlan,
    ],
    ["Comment & suggestions (if any)", "Komen dan cadangan (jika ada)", p.commentSuggestions],
  ];

  return (
    <>
      <style>{`@page { size: A4 portrait; margin: 12mm; }`}</style>

      <div className="print:hidden sticky top-0 z-10 border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-[1000px] flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link href={back} className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800">
            <ArrowLeft size={15} /> Back to survey
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs text-gray-500">To download, choose &quot;Save as PDF&quot; as the printer.</span>
            <PrintButton />
          </div>
        </div>
      </div>

      <article
        className="mx-auto my-6 max-w-[820px] bg-white px-10 py-9 text-[12.5px] leading-snug text-gray-900 shadow-sm print:my-0 print:max-w-none print:px-0 print:py-0 print:shadow-none"
        style={{ fontFamily: "Arial, Helvetica, sans-serif" }}
      >
        <header className="mb-5 text-center">
          <Image src="/tamco-logo.png" alt="TAMCO" width={1024} height={305} unoptimized priority className="mx-auto mb-2 h-11 w-auto" />
          <p className="text-[15px] font-bold">TAMCO SWITCHGEAR (MALAYSIA) SDN. BHD</p>
          <h1 className="mt-1 text-[14px] font-bold tracking-wide">POST-TRAINING SURVEY</h1>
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

        <table className="mb-4 w-full border-collapse">
          <thead>
            <tr>
              <th className={`${head} w-8`}>No.</th>
              <th className={head}>Evaluation</th>
              <th className={`${head} w-16 text-center`}>Score</th>
              <th className={`${head} w-28`}>Rating</th>
            </tr>
          </thead>
          <tbody>
            {RATING_QUESTIONS.map((q, i) => (
              <tr key={q.name} className="break-inside-avoid">
                <td className={`${cell} tabular-nums`}>{i + 1}</td>
                <td className={cell}>
                  {q.en}
                  <span className="block text-[11px] italic text-gray-500">{q.bm}</span>
                </td>
                <td className={`${cell} text-center tabular-nums`}>{scores[i] ?? "—"}</td>
                <td className={cell}>{scores[i] ? RATING_LABELS[scores[i]!] : "—"}</td>
              </tr>
            ))}
            <tr>
              <td colSpan={2} className={`${head} text-right`}>
                Average (out of 5)
              </td>
              <td className={`${cell} text-center font-semibold tabular-nums`}>{average}</td>
              <td className={cell} />
            </tr>
          </tbody>
        </table>
        <p className="mb-4 text-[11px] text-gray-600">Scale: 1 Poor · 2 Fair · 3 Good · 4 Very Good · 5 Excellent</p>

        {texts.map(([en, bm, answer]) => (
          <div key={en} className="mb-3 break-inside-avoid border border-gray-400">
            <p className="bg-gray-100 px-2 py-1.5 font-semibold">
              {en}
              <span className="block text-[11px] font-normal italic text-gray-500">{bm}</span>
            </p>
            <p className="min-h-[3rem] whitespace-pre-wrap px-2 py-2">{answer || "—"}</p>
          </div>
        ))}

        <p className="mt-6 text-[11px] text-gray-500">
          Submitted {p.keyedInById ? "on the participant's behalf by an administrator" : "by the participant"} in LDMS on{" "}
          {format(p.updatedAt, "d MMM yyyy, h:mm a")}. Printed {format(new Date(), "d MMM yyyy")}.
        </p>
      </article>
    </>
  );
}
