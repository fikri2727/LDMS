import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, DoorOpen } from "lucide-react";
import { api } from "@/lib/api";
import type { ExitRow } from "@/components/exit/types";

interface Mine {
  mine: ExitRow[];
  team: ExitRow[];
  hr: boolean;
}

function Row({ r }: { r: ExitRow }) {
  return (
    <Link
      href={`/exit/${r.id}`}
      className="flex items-center justify-between gap-3 rounded-xl border border-border bg-white px-4 py-3 text-sm hover:border-primary/50 hover:shadow-md"
    >
      <span>
        <span className="font-medium text-text-primary">{r.name}</span>{" "}
        <span className="text-text-muted">({r.staffNo})</span>
        <span className="block text-xs text-text-muted">
          {r.position || "—"} · {r.department || "—"} · last day {r.endDate || "—"}
        </span>
      </span>
      <span className="flex items-center gap-2">
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${r.status === "submitted" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>
          {r.statusLabel}
        </span>
        <ArrowRight size={16} className="text-primary" />
      </span>
    </Link>
  );
}

/** Staff: straight to their own form. HOD: their staff's submitted interviews. HR: the admin page. */
export default async function ExitHome() {
  const m = await api.get<Mine>("/api/exit/mine");
  const open = m.mine.find((r) => r.status === "draft");
  if (open) redirect(`/exit/${open.id}`);
  if (m.hr && m.team.length === 0 && m.mine.length === 0) redirect("/exit/admin");

  return (
    <div className="space-y-8">
      {m.hr && (
        <Link href="/exit/admin" className="inline-flex items-center gap-1.5 rounded-lg bg-primary-dark px-4 py-2 text-sm font-semibold text-white hover:bg-primary">
          All exit interviews (HR) <ArrowRight size={15} />
        </Link>
      )}
      {m.mine.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-semibold text-text-primary">My exit interview</h2>
          <div className="grid gap-2">{m.mine.map((r) => <Row key={r.id} r={r} />)}</div>
        </section>
      )}
      {m.team.length > 0 && (
        <section>
          <h2 className="text-lg font-semibold text-text-primary">My department</h2>
          <p className="mb-3 text-sm text-text-secondary">Submitted exit interviews of staff in your department.</p>
          <div className="grid gap-2">{m.team.map((r) => <Row key={r.id} r={r} />)}</div>
        </section>
      )}
      {m.mine.length === 0 && m.team.length === 0 && !m.hr && (
        <div className="rounded-2xl border border-border bg-white p-10 text-center">
          <DoorOpen className="mx-auto text-text-muted" size={40} />
          <p className="mt-3 font-medium text-text-primary">No exit interview for you</p>
          <p className="mt-1 text-sm text-text-secondary">HR starts an exit interview when a staff member is leaving.</p>
        </div>
      )}
    </div>
  );
}
