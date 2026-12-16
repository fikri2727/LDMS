import Link from "next/link";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/guard";
import { canManageTna } from "@/lib/rbac";
import { api } from "@/lib/api";
import { TnaList, TnaStatusBadge, type TnaListRow } from "@/components/training/TnaParts";

/** My Team TNA: the Team TNAs this person keys in (factory staff) and the staff whose TNA they approve. */
export default async function MyTeamTnaPage() {
  const session = await requireSession();
  if (canManageTna(session)) redirect("/tna"); // HR has the full list
  const year = new Date().getFullYear();
  const { teams, approvals, canPickReps } = await api.get<{ teams: TnaListRow[]; approvals: TnaListRow[]; canPickReps: boolean }>(
    "/api/tna/home",
    { year },
  );
  const waiting = [...teams, ...approvals].filter((r) => r.turn).length;

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-text-primary">My Team TNA — {year}</h1>
          <p className="mt-1 text-sm text-text-secondary">
            {waiting ? `${waiting} waiting for your approval.` : "Nothing is waiting for your approval."}
          </p>
        </div>
        {canPickReps && teams.length > 0 && (
          <Link
            href="/tna/representatives"
            className="rounded-xl border border-border px-4 py-2 text-sm font-medium text-text-secondary hover:bg-gray-50"
          >
            Choose who keys in
          </Link>
        )}
      </div>

      {teams.length > 0 && (
        <section className="mb-8">
          <h2 className="text-lg font-semibold text-text-primary">Factory staff</h2>
          <p className="mb-4 mt-0.5 max-w-3xl text-sm text-text-secondary">
            They don&apos;t key in their own TNA. Fill in one form for the department and tick who needs each training.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            {teams.map((r) => (
              <div key={r.key} className="rounded-2xl border border-border bg-surface p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-text-primary">{r.department}</p>
                    <p className="text-sm text-text-secondary">
                      {r.people} factory staff{r.items ? ` · ${r.items} training(s)` : ""}
                    </p>
                    <p className="mt-1 text-xs text-text-muted">{r.keyedBy ? `Keyed in by ${r.keyedBy}` : "Not started yet"}</p>
                  </div>
                  <TnaStatusBadge status={r.status} />
                </div>
                <Link
                  href={r.href}
                  className="mt-4 inline-flex rounded-xl bg-primary-dark px-4 py-2 text-sm font-medium text-white hover:bg-primary"
                >
                  {r.turn ? "Review" : r.status === "NOT_SUBMITTED" ? "Start Team TNA" : "Open"}
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}

      {approvals.length > 0 && (
        <section data-tour="tna-approvals">
          <h2 className="text-lg font-semibold text-text-primary">TNAs you approve</h2>
          <p className="mb-4 mt-0.5 max-w-3xl text-sm text-text-secondary">
            Open one to change it, approve it or send it back. If someone can&apos;t fill theirs in, you can key it in for them.
          </p>
          <TnaList rows={[...approvals].sort((a, b) => Number(b.turn) - Number(a.turn))} empty="" />
        </section>
      )}

      {!teams.length && !approvals.length && (
        <p className="rounded-2xl border border-border bg-surface px-4 py-10 text-center text-sm text-text-secondary">
          Your staff key in their own TNA and their HOD approves it, so there is nothing for you to do here.
        </p>
      )}
    </div>
  );
}
