import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { format } from "date-fns";
import { requireSession } from "@/lib/guard";
import { api } from "@/lib/api";
import { DESIGNATION_LABELS, RATING_BAND_SHORT_LABELS } from "@/lib/labels";
import { PME_QUESTIONS, PME_OJT_QUESTION } from "@/lib/pme-questions";
import { PrintButton } from "@/components/ui/PrintButton";
import type { Pme, StaffOption, Training } from "@/lib/db-types";

/**
 * A completed PME evaluation as a printable TAMCO form, for HR and auditors.
 * Same access as the PME page: the assigned supervisor or an admin (the API refuses anyone else).
 */
export default async function PmeEvaluationRecord({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  const { id } = await params;
  const pme = await api.get<Pme & { training: Training; supervisor: StaffOption | null }>(
    `/api/pme/${Number(id)}`,
    undefined,
    { on403: "/training/pme" }
  );
  if (pme.status !== "VERIFIED") redirect(`/training/pme/${pme.id}`);

  const d = (v: Date | null) => (v ? format(v, "d MMM yyyy") : "—");
  const cell = "border border-gray-400 px-2 py-1.5 align-top";
  const head = `${cell} bg-gray-100 text-left font-semibold`;

  const details: [string, string][] = [
    ["Staff name", pme.staffName],
    ["Staff No.", pme.staffNo],
    ["Designation", DESIGNATION_LABELS[pme.designation] ?? pme.designation],
    ["Department", pme.department],
    ["Training code", pme.training.trainingCode],
    ["Training title", pme.trainingTitle],
    ["Training dates", `${d(pme.training.startDate)} – ${d(pme.training.endDate)}`],
    ["Evaluation period", `${d(pme.fromDate)} – ${d(pme.toDate)}`],
  ];

  const questions = [
    { q: PME_QUESTIONS.level, rating: pme.levelRating, percent: pme.levelPercent, remark: pme.levelRemark },
    { q: PME_QUESTIONS.level2, rating: pme.levelRating2, percent: pme.levelPercent2, remark: pme.levelRemark2 },
    { q: PME_QUESTIONS.behavioral, rating: pme.behavioralRating, percent: pme.behavioralPercent, remark: pme.behavioralRemark },
    { q: PME_QUESTIONS.result, rating: pme.resultRating, percent: pme.resultPercent, remark: pme.resultRemark },
  ];

  return (
    <>
      <style>{`@page { size: A4 portrait; margin: 12mm; }`}</style>

      <div className="print:hidden sticky top-0 z-10 border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-[1000px] flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link
            href={`/training/pme/${pme.id}`}
            className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800"
          >
            <ArrowLeft size={15} /> Back to PME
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
          <h1 className="mt-1 text-[14px] font-bold tracking-wide">POST-TRAINING PERFORMANCE MONITORING EVALUATION (PME)</h1>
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

        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={`${head} w-8`}>No.</th>
              <th className={head}>Evaluation</th>
              <th className={`${head} w-36`}>Rating</th>
              <th className={`${head} w-16 text-right`}>Mark</th>
            </tr>
          </thead>
          <tbody>
            {questions.map(({ q, rating, percent, remark }) => (
              <tr key={q.number} className="break-inside-avoid">
                <td className={`${cell} tabular-nums`}>{q.number}</td>
                <td className={cell}>
                  <p className="text-[10.5px] font-semibold uppercase text-gray-600">{q.section}</p>
                  <p>{q.question}</p>
                  {q.number === 1 && pme.ojtConducted != null && (
                    <p className="mt-1.5">
                      {PME_OJT_QUESTION} <b>{pme.ojtConducted ? "Yes" : "No"}</b>
                      {pme.ojtDetails ? ` (${pme.ojtDetails})` : ""}
                    </p>
                  )}
                  {remark && (
                    <p className="mt-1.5">
                      <b>Remarks:</b> {remark}
                    </p>
                  )}
                </td>
                <td className={cell}>{rating ? RATING_BAND_SHORT_LABELS[rating] ?? rating : "—"}</td>
                <td className={`${cell} text-right tabular-nums`}>{percent ?? "—"}</td>
              </tr>
            ))}
            <tr>
              <td colSpan={3} className={`${head} text-right`}>
                Total mark
              </td>
              <td className={`${cell} text-right font-semibold tabular-nums`}>{pme.totalMark ?? "—"}</td>
            </tr>
            <tr>
              <td colSpan={3} className={`${head} text-right`}>
                Overall average
              </td>
              <td className={`${cell} text-right font-semibold tabular-nums`}>
                {pme.averageMark != null ? `${pme.averageMark.toFixed(1)}%` : "—"}
              </td>
            </tr>
          </tbody>
        </table>

        <section className="mt-10 grid grid-cols-2 gap-12 break-inside-avoid">
          {[
            ["Evaluated by (Supervisor / HOD)", pme.supervisor?.staffName ?? "", d(pme.evaluatedAt)],
            ["Verified by (HR)", "", ""],
          ].map(([label, name, date]) => (
            <div key={label}>
              <p className="mb-10 font-semibold">{label}:</p>
              <div className="border-t border-gray-500 pt-1">
                <p>Name: {name}</p>
                <p>Date: {date}</p>
              </div>
            </div>
          ))}
        </section>

        <footer className="mt-8 border-t border-gray-200 pt-2 text-[10.5px] text-gray-500">
          Evaluated in TAMCO LDMS on {d(pme.evaluatedAt)}. Printed on {format(new Date(), "d MMM yyyy, h:mm a")} by{" "}
          {session.staffName}.
        </footer>
      </article>
    </>
  );
}
