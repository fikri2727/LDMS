import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { api } from "@/lib/api";
import {
  ANSWER_LABEL,
  BEHAV_LABELS,
  BEHAVIOURS,
  GOAL_LABELS,
  PEER_QS,
  STATUS_LABEL,
  appraisalHref,
  computeScore,
  fmt,
  fmtDate,
  scoreOf,
} from "@/lib/appraisal";
import type { FormModel } from "@/components/appraisal/AppraisalForm";
import { PrintButton } from "@/components/appraisal/PrintButton";

/** The blue of the TAMCO logo, and a darker step of it for the lines. */
const BLUE = "#0b7bc0";
const BLUE_DARK = "#075a8d";

function Band({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-4 break-inside-avoid px-2 py-1 text-sm font-medium uppercase text-white" style={{ background: BLUE }}>
      {children}
    </div>
  );
}
function H2({ children }: { children: React.ReactNode }) {
  return (
    <>
      <hr className="mb-4 mt-6 border-t-2" style={{ borderColor: BLUE_DARK }} />
      <h2 className="mb-3 text-lg" style={{ color: BLUE }}>
        {children}
      </h2>
    </>
  );
}
function Table({ head, rows }: { head: string[]; rows: (string | null | undefined)[][] }) {
  return (
    <table className="mt-2 w-full break-inside-avoid border-collapse text-sm">
      <thead>
        <tr>
          {head.map((h, i) => (
            <th key={i} className="border border-gray-700 px-2 py-1 text-left font-semibold text-white" style={{ background: BLUE }}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            {r.map((c, j) => (
              <td key={j} className={`whitespace-pre-wrap border border-gray-700 px-2 py-1 align-top ${j === 0 ? "w-48 font-semibold" : ""}`}>
                {c || "—"}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The individual report, in the layout of the prototype's PDF. Printed or saved as PDF from the browser. */
export default async function ReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ no: string }>;
  searchParams: Promise<{ kind?: string; year?: string }>;
}) {
  const { no } = await params;
  const search = await searchParams;
  const prob = search.kind === "probation";
  const asked = Number(search.year) || undefined;
  const kind = prob ? "probation" : "yearly";
  const m = await api.get<FormModel>(`/api/appraisal/form/${encodeURIComponent(no)}`, { kind, year: asked }, { on403: "/appraisal" });
  if (!m.canReport) redirect(appraisalHref(no, prob, false, asked));
  const year = m.cycle.year;
  const d = m.data;
  const fin = scoreOf(d);
  const hasSelf = d.goals.some((g) => "selfEval" in g);
  const self = hasSelf
    ? computeScore(
        d.goals.map((g) => ({ weight: g.selfWeight ?? null, eval: g.selfEval ?? null })),
        d.behav.map((b) => b.self ?? null),
      )
    : null;
  const rate = (r: typeof fin) => `${r.rating.label} (${fmt(r.total)})`;
  const approved = m.status === "done" ? [...m.history].reverse().find((h) => /approved/.test(h.verb)) : null;
  const goals = [
    ...d.goals.filter((g) => g.goal.trim()).map((g) => ({ ...g, cat: "Performance Goal", weighted: true })),
    ...d.devGoals.filter((g) => g.goal.trim()).map((g) => ({ ...g, weight: null, cat: "Development Goal", weighted: false })),
  ];
  const peers = m.peers.filter((p) => p.answered && p.answers);

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={appraisalHref(no, prob, false, asked)} className="inline-flex items-center gap-1.5 text-sm text-text-muted hover:text-text-secondary">
          <ArrowLeft size={15} /> Back to appraisal
        </Link>
        <PrintButton />
      </div>

      <article className="mx-auto max-w-3xl bg-white p-8 text-[#141414] shadow-sm print:max-w-none print:p-0 print:shadow-none">
        <Image src="/tamco-logo.png" alt="TAMCO" width={1024} height={305} priority unoptimized className="float-right mb-2 ml-4 h-10 w-auto" />
        {m.status !== "done" && <p className="mb-2 text-sm font-bold text-gray-500">Not final: {STATUS_LABEL[m.status]}</p>}
        <h1 className="text-3xl" style={{ color: BLUE }}>
          {m.emp.name}
        </h1>
        <p className="mt-1 text-sm">
          {prob ? "Probation" : year} Performance &amp; Development Review
          <br />
          {prob ? `Date joined: ${fmtDate(m.emp.joined) || "—"}` : `1 Jan ${year} to 31 Dec ${year}`}
          <br />
          Evaluated By {m.appraiser.name}
        </p>

        <H2>Current Employment Details</H2>
        <dl className="grid grid-cols-[10rem_1fr] gap-x-4 gap-y-1 text-sm">
          {[
            ["Staff No", m.emp.no],
            ["Department", m.emp.dept],
            ["Job", `${m.emp.pos}${m.emp.grade ? ` · ${m.emp.grade}` : ""}`],
            ["Manager", m.appraiser.name],
            ["Location", m.emp.loc || "—"],
            ["Head of Division", m.hod.name],
          ].map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-right">{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>

        <H2>Overall Rating</H2>
        <Table
          head={["", "Employee", "Manager"]}
          rows={[
            ["Overall Rating", self ? rate(self) : "—", rate(fin)],
            ["Comments", d.comments.appraisee, d.comments.appraiser],
          ]}
        />

        <H2>Goals</H2>
        {goals.length === 0 && <p className="text-sm">No goals entered.</p>}
        {goals.map((g, i) => (
          <div key={i} className="break-inside-avoid">
            <Band>{g.goal}</Band>
            <dl className="mt-2 grid grid-cols-[14rem_1fr] gap-x-4 gap-y-1 text-sm">
              {[
                ["What are the expected outcomes of this goal?", g.objective],
                ["Results achieved", g.result],
                ["Goal Category", g.cat],
                ...(g.weighted ? [["Weight", `${Number(g.weight) || 0}%`]] : []),
                ...(prob
                  ? []
                  : [
                      ["Start Date", `1 Jan ${year}`],
                      ["Target Completion Date", `31 Dec ${year}`],
                    ]),
              ].map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-right">{k}</dt>
                  <dd className="whitespace-pre-wrap">{v}</dd>
                </div>
              ))}
            </dl>
            <Table
              head={["", "Employee", "Manager"]}
              rows={[["Performance Rating", GOAL_LABELS[g.selfEval ?? ""] ?? "—", GOAL_LABELS[g.eval ?? ""] ?? "—"]]}
            />
          </div>
        ))}

        <H2>Personal Attributes and Core Competencies</H2>
        {BEHAVIOURS.map((b, i) => (
          <div key={b.name} className="break-inside-avoid">
            <h3 className="mt-3 font-semibold" style={{ color: BLUE }}>
              {b.name}
            </h3>
            <Table
              head={["Competency", "Employee", "Manager"]}
              rows={[["Proficiency Level", BEHAV_LABELS[d.behav[i].self ?? ""] ?? "—", BEHAV_LABELS[d.behav[i].rating ?? ""] ?? "—"]]}
            />
          </div>
        ))}

        <H2>Development Plans</H2>
        <Table
          head={["", "Manager"]}
          rows={[
            ["Strengths and areas of development", d.dev.summary],
            ["Key development plans for the next 12 months", d.dev.plans],
          ]}
        />
        <h2 className="mb-1 mt-5 text-lg" style={{ color: BLUE }}>
          Performance Goals for Next Year
        </h2>
        <Table
          head={["", "Employee"]}
          rows={[
            ["First half (January to June)", d.next.h1],
            ["Second half (July to December)", d.next.h2],
          ]}
        />

        <H2>Peer Feedback</H2>
        {peers.length === 0 && <p className="text-sm">No peer feedback received.</p>}
        {peers.map((p) => (
          <div key={p.no} className="break-inside-avoid">
            <Band>{p.name}</Band>
            {PEER_QS.map((q) => (
              <div key={q.id} className="mt-2 text-sm">
                <p>{q.text}</p>
                <p className="ml-6 whitespace-pre-wrap font-medium">
                  {q.id === "q6" ? p.answers?.[q.id] : ANSWER_LABEL[p.answers?.[q.id] ?? ""] ?? "—"}
                </p>
              </div>
            ))}
          </div>
        ))}

        <H2>Approval</H2>
        {d.comments.hod.trim() && (
          <div className="mb-3">
            <Table head={["", "Head of Division"]} rows={[["Comments", d.comments.hod]]} />
          </div>
        )}
        <p className="text-sm">
          {approved ? `Approved by ${approved.byName} on ${fmtDate(approved.at)}.` : "Not yet approved by the Head of Division."}
          {d.dates.review && (
            <>
              <br />
              Review discussion date: {fmtDate(d.dates.review)}
            </>
          )}
        </p>
        <p className="mt-8 text-center text-xs text-gray-500">Private &amp; Confidential</p>
      </article>
    </div>
  );
}
