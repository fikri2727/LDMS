import Link from "next/link";
import { redirect } from "next/navigation";
import { BarChart3, ClipboardCheck } from "lucide-react";
import { api } from "@/lib/api";
import { appraisalHref, fmt, fmtDate } from "@/lib/appraisal";
import { PeerPicker, type PeerItem } from "@/components/appraisal/PeerPicker";
import { ScoreCell, SectionHead, StatusPill, type StaffRow } from "@/components/appraisal/ui";
import { StaffTable } from "@/components/appraisal/StaffTable";
import { TeamTable } from "@/components/appraisal/TeamTable";
import { AutoTour } from "@/components/tutorial/AutoTour";
import { APPRAISAL_TOUR } from "@/components/tutorial/steps";

interface PeerRequest {
  no: string;
  name: string;
  pos: string;
  dept: string;
  done: boolean;
}

interface Home {
  cycle: { year: number; status: string; open: boolean } | null;
  hr: boolean;
  masterEmpty: boolean;
  me: { no: string; name: string; pos?: string; grade?: string; union?: boolean };
  mine:
    | null
    | { none: true; reason: string }
    | (StaffRow & { none: false; type: string });
  /** My own appraisals of earlier years. */
  past: (StaffRow & { year: number })[];
  team: StaffRow[];
  division: StaffRow[];
  probation: { mine: StaffRow | null; staff: StaffRow[]; myPeers: PeerItem[]; peerRequests: PeerRequest[] };
  peerRequests: PeerRequest[];
  myPeers: PeerItem[];
  peerMax: number;
  peerMinManagers: number;
}

const NEXT_TEXT: Record<string, (m: StaffRow) => string> = {
  none: () => "Start by writing your goals.",
  draft: () => "Fill in every part of your appraisal, then send it to your appraiser to review.",
  appraiser: (m) => `${m.appraiserName} is reviewing your appraisal.`,
  hod: (m) => `${m.hodName} will discuss your appraisal with you, then approve it. You can still add your comment.`,
  done: () => "Your appraisal is complete.",
};

/** My own appraisal: where it is, who handles it, the score, and the button to open it. */
function MyCard({ m }: { m: StaffRow }) {
  return (
    <div className="flex flex-wrap items-center gap-x-8 gap-y-4 rounded-2xl border border-border bg-surface p-5">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
        <ClipboardCheck size={24} />
      </span>
      <dl className="grid flex-1 grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-xs text-text-muted">Status</dt>
          <dd className="mt-0.5">
            <StatusPill status={m.status} turn={m.turn} />
          </dd>
        </div>
        <div>
          <dt className="text-xs text-text-muted">Appraiser</dt>
          <dd className="mt-0.5 font-medium text-text-primary">{m.appraiserName}</dd>
        </div>
        <div>
          <dt className="text-xs text-text-muted">Head of Division</dt>
          <dd className="mt-0.5 font-medium text-text-primary">{m.hodName}</dd>
        </div>
        <div>
          <dt className="text-xs text-text-muted">Score</dt>
          <dd className="mt-0.5 font-medium tabular-nums text-text-primary">
            {m.score ? `${fmt(m.score.total)} · ${m.score.label}` : "—"}
          </dd>
        </div>
      </dl>
      <div className="flex gap-2">
        {m.canReport && (
          <Link
            href={appraisalHref(m.no, m.probation, true)}
            className="rounded-xl border border-border px-4 py-2 text-sm font-medium text-text-secondary hover:bg-gray-50"
          >
            Report
          </Link>
        )}
        <Link
          href={appraisalHref(m.no, m.probation)}
          className="rounded-xl bg-primary-dark px-4 py-2 text-sm font-medium text-white hover:bg-primary"
        >
          {m.status === "none" ? "Start my appraisal" : "Open my appraisal"}
        </Link>
      </div>
    </div>
  );
}

/** Choose colleagues for my own peer feedback. */
function MyPeers({ h, peers, canEdit, probation }: { h: Home; peers: PeerItem[]; canEdit: boolean; probation?: boolean }) {
  return (
    <>
      <SectionHead
        eyebrow="My peer feedback · not part of the score"
        title="Choose colleagues to give you feedback"
        text={`Pick up to ${h.peerMax} colleagues you work with, including at least ${h.peerMinManagers} managers. Each one answers 6 short questions about working with you.`}
      />
      <div className="rounded-2xl border border-border bg-surface p-5">
        <PeerPicker
          peers={peers}
          canEdit={canEdit}
          max={h.peerMax}
          minManagers={h.peerMinManagers}
          probation={probation}
        />
      </div>
    </>
  );
}

/** Colleagues who chose me to give them feedback. */
function PeerRequests({ rows, probation }: { rows: PeerRequest[]; probation?: boolean }) {
  return (
    <>
      <SectionHead
        eyebrow={probation ? "Peer feedback · probation" : "Peer feedback"}
        title={`Feedback requests (${rows.length})${
          rows.some((p) => !p.done) ? ` · ${rows.filter((p) => !p.done).length} waiting for you` : ""
        }`}
        text="These colleagues chose you to give peer feedback on their appraisal. It does not change their score."
      />
      <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
        <table className="w-full text-sm">
          <tbody className="divide-y divide-border">
            {rows.map((p) => (
              <tr key={p.no} className={p.done ? "" : "bg-primary/5"}>
                <td className="px-4 py-3">
                  <p className="font-medium text-text-primary">{p.name}</p>
                  <p className="text-xs text-text-muted">
                    {p.no} · {p.pos}
                  </p>
                </td>
                <td className="px-4 py-3 text-text-secondary">{p.dept}</td>
                <td className="px-4 py-3">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${p.done ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}
                  >
                    {p.done ? "Submitted" : "Not yet given"}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  <Link
                    href={`/appraisal/peer/${p.no}${probation ? "?kind=probation" : ""}`}
                    className={
                      p.done
                        ? "rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-text-secondary hover:bg-gray-50"
                        : "rounded-lg bg-primary-dark px-3 py-1.5 text-xs font-medium text-white hover:bg-primary"
                    }
                  >
                    {p.done ? "View or change" : "Give feedback"}
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** My own appraisals of earlier years: read only. */
function PastAppraisals({ rows }: { rows: Home["past"] }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
      <table className="w-full text-sm">
        <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-text-muted">
          <tr>
            <th className="px-4 py-3 font-medium">Year</th>
            <th className="px-4 py-3 font-medium">Appraiser</th>
            <th className="px-4 py-3 font-medium">Status</th>
            <th className="px-4 py-3 font-medium">Score</th>
            <th className="px-4 py-3" />
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((r) => (
            <tr key={r.year}>
              <td className="px-4 py-3 font-medium text-text-primary">{r.year}</td>
              <td className="px-4 py-3 text-text-secondary">{r.appraiserName}</td>
              <td className="px-4 py-3">
                <StatusPill status={r.status} />
              </td>
              <td className="px-4 py-3">
                <ScoreCell score={r.score} />
              </td>
              <td className="px-4 py-3 text-right whitespace-nowrap">
                {r.canReport && (
                  <Link
                    href={appraisalHref(r.no, false, true, r.year)}
                    className="mr-2 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-text-secondary hover:bg-gray-50"
                  >
                    Report
                  </Link>
                )}
                <Link
                  href={appraisalHref(r.no, false, false, r.year)}
                  className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-text-secondary hover:bg-gray-50"
                >
                  View
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function AppraisalHome({ searchParams }: { searchParams: Promise<{ stay?: string }> }) {
  const h = await api.get<Home>("/api/appraisal/home");
  // HR admins with no appraisal work of their own (e.g. the System Administrator) go straight to HR admin.
  const nothingHere = !h.mine && h.past.length === 0 && h.team.length === 0 && h.division.length === 0 && h.peerRequests.length === 0 && !h.probation.mine && h.probation.staff.length === 0 && h.probation.peerRequests.length === 0;
  if (h.hr && nothingHere && (await searchParams).stay !== "1") redirect("/appraisal/admin");
  const year = h.cycle?.year;

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-primary-dark">
            {year ? `Appraisal ${year}${h.cycle?.open ? "" : " · closed"}` : "Appraisal"}
          </p>
          <h1 className="text-2xl font-semibold text-text-primary">Performance Appraisal</h1>
          <p className="mt-1 text-sm text-text-secondary">
            {h.me.name}
            {h.me.pos ? ` · ${h.me.pos}` : ""}
            {h.me.grade ? ` · ${h.me.grade}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        <AutoTour id={`appraisal:${h.me.no ?? ""}`} steps={APPRAISAL_TOUR} />
        {h.hr && (
          <Link
            href="/appraisal/admin"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-4 py-2 text-sm font-medium text-text-secondary hover:bg-gray-50"
          >
            <BarChart3 size={16} /> HR admin
          </Link>
        )}
        </div>
      </div>

      {/* Probation appraisals: separate from the yearly cycle, always open */}
      {h.probation.mine && (
        <section>
          <SectionHead
            eyebrow={`My probation appraisal${h.probation.mine.joined ? ` · joined ${fmtDate(h.probation.mine.joined)}` : ""}`}
            title={NEXT_TEXT[h.probation.mine.status](h.probation.mine)}
          />
          <MyCard m={h.probation.mine} />
          <div className="mt-6">
            <MyPeers h={h} peers={h.probation.myPeers} canEdit probation />
          </div>
        </section>
      )}
      {h.probation.peerRequests.length > 0 && (
        <section>
          <PeerRequests rows={h.probation.peerRequests} probation />
        </section>
      )}
      {h.probation.staff.length > 0 && (
        <section>
          <SectionHead
            eyebrow="Probation appraisals"
            title={`Staff on probation (${h.probation.staff.length})`}
            text="Same steps as the yearly appraisal: the staff member, the supervisor, then the Head of Division. Rows marked &quot;Your turn&quot; are waiting for you."
          />
          <TeamTable rows={h.probation.staff} />
        </section>
      )}

      {!h.cycle ? (
        <div className="rounded-2xl border border-border bg-surface p-6">
          <h2 className="text-lg font-semibold text-text-primary">The appraisal cycle has not started yet</h2>
          <p className="mt-1 text-sm text-text-secondary">
            HR opens the appraisal cycle. {h.hr ? "Open it from HR admin." : "You'll be able to start your appraisal then."}
          </p>
          {h.masterEmpty && h.hr && (
            <p className="mt-2 text-sm text-amber-700">
              The HR Master is empty. Upload HR&apos;s employee report in HR Master first: it decides who is appraised and who
              their appraiser and Head of Division are.
            </p>
          )}
        </div>
      ) : (
        <>
          {/* My appraisal */}
          {!(h.probation.mine && h.mine?.none) && (
          <section data-tour="appr-mine">
            {!h.mine ? (
              <SectionHead eyebrow="My appraisal" title="No appraisal for you" text="Your staff number is not in the HR Master." />
            ) : h.mine.none ? (
              <SectionHead eyebrow="My appraisal" title="No appraisal for you" text={h.mine.reason} />
            ) : (
              <>
                <SectionHead eyebrow={`My appraisal · ${h.mine.type} ${year}`} title={NEXT_TEXT[h.mine.status](h.mine)} />
                <MyCard m={h.mine} />
              </>
            )}
          </section>
          )}

          {/* Peer feedback I chose */}
          {h.mine && !h.mine.none && (
            <section data-tour="appr-peers">
              <MyPeers h={h} peers={h.myPeers} canEdit={!!h.cycle.open} />
            </section>
          )}

          {/* Feedback others asked me for */}
          {h.peerRequests.length > 0 && (
            <section data-tour="appr-requests">
              <PeerRequests rows={h.peerRequests} />
            </section>
          )}

          {/* As appraiser */}
          {h.team.length > 0 && (
            <section data-tour="appr-team">
              <SectionHead
                eyebrow="As appraiser"
                title={`My team (${h.team.length})`}
                text='Your direct staff. Rows marked "Your turn" are waiting for you.'
              />
              <TeamTable rows={h.team} />
            </section>
          )}

          {/* As Head of Division */}
          {h.division.length > 0 && (
            <section data-tour="appr-division">
              <SectionHead
                eyebrow="As Head of Division"
                title="Division approvals"
                text="Appraisals in your division come here after the appraiser has reviewed them. Discuss each one with the staff member, make the last changes, then approve. Or send it back to the appraiser."
              />
              <StaffTable
                rows={h.division.filter((r) => r.status === "hod")}
                second="appraiser"
                empty="No appraisals are waiting for your approval."
              />
              <details className="mt-4">
                <summary className="cursor-pointer text-sm font-medium text-primary-dark">
                  Everyone in your division ({h.division.length})
                </summary>
                <div className="mt-3">
                  <StaffTable
                    rows={h.division}
                    second="appraiser"
                    empty="Nobody in your division yet."
                  />
                </div>
              </details>
            </section>
          )}
        </>
      )}

      {h.past.length > 0 && (
        <section>
          <SectionHead eyebrow="Earlier years" title="My past appraisals" text="To read or print. They can't be changed." />
          <PastAppraisals rows={h.past} />
        </section>
      )}
    </div>
  );
}
