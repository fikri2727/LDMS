"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { searchStaff, setPeers, type StaffHit } from "@/app/appraisal/actions";
import { useConfirm } from "@/components/ui/ConfirmProvider";

export interface PeerItem {
  no: string;
  name: string;
  pos?: string;
  dept?: string;
  manager: boolean;
  answered: boolean;
}

/** The staff member chooses up to 10 colleagues (at least 2 managers) to give peer feedback. */
export function PeerPicker({
  peers,
  canEdit,
  max,
  minManagers,
  probation = false,
  onChanged,
}: {
  peers: PeerItem[];
  canEdit: boolean;
  max: number;
  minManagers: number;
  probation?: boolean;
  onChanged?: (peers: PeerItem[]) => void;
}) {
  const [list, setList] = useState(peers);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<StaffHit[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const confirm = useConfirm();
  const seq = useRef(0);

  useEffect(() => {
    const term = q.trim();
    const id = ++seq.current;
    const t = setTimeout(async () => {
      const res = term.length >= 2 ? await searchStaff(term) : [];
      if (id === seq.current) setHits(res);
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  const managers = list.filter((p) => p.manager).length;
  const need = Math.max(0, minManagers - managers);
  const answered = list.filter((p) => p.answered).length;

  function save(next: PeerItem[]) {
    const before = list;
    setList(next);
    setError(null);
    start(async () => {
      const r = await setPeers(next.map((p) => p.no), probation);
      if (r.error) {
        setList(before);
        setError(r.error);
      } else {
        onChanged?.(next);
        router.refresh();
      }
    });
  }

  async function remove(p: PeerItem) {
    if (p.answered && !(await confirm(`${p.name} has already answered. Remove them and delete their answers?`))) return;
    save(list.filter((x) => x.no !== p.no));
  }

  const shown = hits.filter((h) => !list.some((p) => p.no === h.no)).slice(0, 8);

  return (
    <div>
      <p className="text-sm text-text-secondary">
        {list.length} of {max} colleagues chosen{list.length ? ` · ${answered} answered` : canEdit ? ". Add the colleagues you work with most." : ""}
      </p>
      <p className={`mt-1 text-xs font-medium ${need ? "text-amber-700" : "text-emerald-700"}`}>
        {need
          ? `At least ${minManagers} managers are needed (${managers} chosen).${canEdit ? " You can add them now or later." : ""}`
          : `✓ ${managers} manager${managers === 1 ? "" : "s"} chosen.`}
      </p>

      {list.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {list.map((p) => (
            <span key={p.no} className="inline-flex items-center gap-2 rounded-full border border-border bg-surface py-1 pl-3 pr-1.5 text-xs">
              <b className="text-text-primary">{p.name}</b>
              {p.manager && <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">MANAGER</span>}
              <span className={p.answered ? "text-emerald-700" : "text-text-muted"}>{p.answered ? "Answered" : "Waiting"}</span>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => remove(p)}
                  disabled={pending}
                  aria-label={`Remove ${p.name}`}
                  className="rounded-full p-0.5 text-text-muted hover:bg-gray-100 hover:text-rose-600"
                >
                  <X size={14} />
                </button>
              )}
            </span>
          ))}
        </div>
      )}

      {canEdit && list.length < max && (
        <div className="mt-3 max-w-md">
          <label className="relative block">
            <span className="sr-only">Add a colleague (name or staff ID)</span>
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Add a colleague (name or staff ID)"
              className="w-full rounded-xl border border-border bg-surface py-2 pl-9 pr-3 text-sm"
            />
          </label>
          {q.trim().length >= 2 && (
            <div className="mt-1 max-h-64 overflow-y-auto rounded-xl border border-border bg-surface shadow-sm">
              {shown.length === 0 && <p className="px-3 py-2 text-xs text-text-muted">No staff match.</p>}
              {shown.map((h) => (
                <button
                  key={h.no}
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    setQ("");
                    save([...list, { no: h.no, name: h.name, pos: h.pos, dept: h.dept, manager: h.manager, answered: false }]);
                  }}
                  className="block w-full px-3 py-2 text-left hover:bg-gray-50"
                >
                  <span className="text-sm font-medium text-text-primary">
                    {h.name}
                    {h.manager && (
                      <span className="ml-2 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">MANAGER</span>
                    )}
                  </span>
                  <span className="block text-xs text-text-muted">
                    {h.no} · {h.pos} · {h.dept}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {error && <p className="mt-2 text-sm text-rose-600">{error}</p>}
    </div>
  );
}
