import Image from "next/image";
import { format } from "date-fns";
import { TRAINER_TYPE_LABELS } from "@/lib/labels";
import { ojtNotEvaluated } from "@/lib/attendance";
import type { Ojt, ParticipateOjt, User } from "@/lib/db-types";

export type OjtReportData = Ojt & {
  participants: (ParticipateOjt & { user: User; clerk: Pick<User, "staffName"> | null })[];
};

const average = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
const one = (n: number | null) => (n === null ? "—" : n.toFixed(1));

/** The OJT report itself: session details, totals, every participant with their evaluation, sign-off lines. */
export function OjtReport({ ojt, printedBy }: { ojt: OjtReportData; printedBy: string }) {
  const rows = [...ojt.participants].sort((a, b) => a.user.staffName.localeCompare(b.user.staffName));
  const completed = rows.filter((p) => p.attendance === "COMPLETED").length;
  const absent = rows.filter((p) => p.attendance === "ABSENT").length;
  const pending = rows.length - completed - absent;
  const rated = rows.filter((p) => p.q2 != null && p.q3 != null);
  const before = average(rated.map((p) => p.q2!));
  const after = average(rated.map((p) => p.q3!));
  const manHours = +(ojt.totalDay * ojt.totalHour * completed).toFixed(2);

  const details: [string, string][] = [
    ["Training code", ojt.trainingCode],
    ["Training title", ojt.title],
    ["Trainer", `${ojt.trainerName} (${TRAINER_TYPE_LABELS[ojt.trainerType] ?? ojt.trainerType})`],
    ["Venue", ojt.venue],
    [
      "Dates",
      `${format(ojt.startDate, "d MMM yyyy")} – ${format(ojt.endDate, "d MMM yyyy")} (${ojt.totalDay} day${ojt.totalDay === 1 ? "" : "s"})`,
    ],
    ["Time", `${ojt.startTime} – ${ojt.endTime} (${ojt.totalHour} hour${ojt.totalHour === 1 ? "" : "s"} a day)`],
  ];
  const totals: [string, string | number][] = [
    ["Participants", rows.length],
    ["Completed", completed],
    ["Absent", absent],
    ["Pending", pending],
    ["Man-hours (completed)", manHours],
    ["Evaluated", rated.length],
    ["Average skill before", one(before)],
    ["Average skill after", one(after)],
  ];

  const cell = "border border-gray-400 px-2 py-1.5 align-top";
  const head = `${cell} bg-gray-100 text-left font-semibold`;

  return (
    <article
      className="mx-auto my-6 max-w-[820px] bg-white px-10 py-9 text-[12px] leading-snug text-gray-900 shadow-sm print:my-0 print:max-w-none print:px-0 print:py-0 print:shadow-none"
      style={{ fontFamily: "Arial, Helvetica, sans-serif" }}
    >
      <header className="mb-5 text-center">
        <Image src="/tamco-logo.png" alt="TAMCO" width={1024} height={305} unoptimized priority className="mx-auto mb-2 h-11 w-auto" />
        <p className="text-[15px] font-bold">TAMCO SWITCHGEAR (MALAYSIA) SDN. BHD</p>
        <h1 className="mt-1 text-[14px] font-bold tracking-wide">ON JOB TRAINING (OJT) REPORT</h1>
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

      <dl className="mb-4 grid grid-cols-4 border-l border-t border-gray-400">
        {totals.map(([k, v]) => (
          <div key={k} className="border-b border-r border-gray-400 px-2 py-1.5">
            <dt className="text-[10.5px] text-gray-600">{k}</dt>
            <dd className="text-[14px] font-bold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>

      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th className={`${head} w-9`}>No.</th>
            <th className={head}>Name</th>
            <th className={`${head} w-18`}>Staff No.</th>
            <th className={`${head} w-28`}>Department</th>
            <th className={`${head} w-20`}>Status</th>
            <th className={`${head} w-14 text-center`}>Skill before</th>
            <th className={`${head} w-14 text-center`}>Skill after</th>
            <th className={`${head} w-44`}>What was learned</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p, i) => (
            <tr key={p.id} className="break-inside-avoid">
              <td className={`${cell} tabular-nums`}>{i + 1}</td>
              <td className={cell}>{p.user.staffName}</td>
              <td className={`${cell} tabular-nums`}>{p.user.staffNo}</td>
              <td className={cell}>{p.department ?? "—"}</td>
              <td className={cell}>{p.attendance === "COMPLETED" ? "Completed" : p.attendance === "ABSENT" ? "Absent" : "Pending"}</td>
              <td className={`${cell} text-center tabular-nums`}>{p.q2 ?? "—"}</td>
              <td className={`${cell} text-center tabular-nums`}>{p.q3 ?? "—"}</td>
              <td className={`${cell} break-words`}>{p.q1 || (ojtNotEvaluated(p) ? "Not evaluated yet" : "—")}</td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={8} className={`${cell} text-center text-gray-500`}>
                No participants.
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <p className="mt-2 text-[10.5px] text-gray-600">Skill is self-rated from 1 (lowest) to 5 (highest).</p>

      <section className="mt-10 grid grid-cols-2 gap-12 break-inside-avoid">
        {[
          ["Prepared by", printedBy],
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
        Printed from TAMCO LDMS on{" "}
        {new Date().toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kuala_Lumpur" })} by {printedBy}.
      </footer>
    </article>
  );
}
