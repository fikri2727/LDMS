"use client";

import { useMemo, useState, useTransition } from "react";
import { X } from "lucide-react";
import { SearchableSelect, type SearchableOption } from "@/components/ui/SearchableSelect";
import { setTnaRepresentatives } from "@/app/(app)/tna/actions";
import type { TnaPerson } from "@/components/training/TnaParts";

export interface KeyerDepartment {
  id: number;
  name: string;
  team: number;
  hasHod: boolean;
  approvers: TnaPerson[];
  keyers: TnaPerson[];
  /** Chosen by hand; false = the supervisors from HR Master. */
  chosen: boolean;
}

function Department({ d, options }: { d: KeyerDepartment; options: SearchableOption[] }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ids = d.keyers.map((k) => k.id);

  function save(next: number[]) {
    setError(null);
    start(async () => {
      const r = await setTnaRepresentatives(d.id, next);
      if (r && "actionError" in r) setError(r.actionError);
    });
  }

  function remove(id: number) {
    if (ids.length === 1) setError("Somebody has to key it in. Add the new person first, then remove this one.");
    else save(ids.filter((i) => i !== id));
  }

  return (
    <div className="grid gap-4 border-b border-border p-4 last:border-b-0 md:grid-cols-[1fr_2fr]">
      <div>
        <p className="font-medium text-text-primary">{d.name}</p>
        <p className="text-xs text-text-muted">{d.team} factory staff</p>
        <p className="mt-2 text-xs text-text-muted">Approver</p>
        <p className="text-sm text-text-secondary">
          {d.approvers.map((a) => a.staffName).join(" or ") || "HR"}
          {d.hasHod ? " (HOD)" : ""}
        </p>
        {!d.hasHod && <p className="text-xs text-amber-700">No HOD set, so the supervisor of whoever keys it in approves.</p>}
      </div>
      <div>
        <p className="mb-1 text-xs text-text-muted">
          Keys in the Team TNA · {d.chosen ? "chosen by you" : "supervisors from HR Master"}
          {d.chosen && (
            <button
              type="button"
              disabled={pending}
              onClick={() => save([])}
              className="ml-2 font-medium text-primary-dark hover:underline disabled:opacity-60"
            >
              Back to the supervisors
            </button>
          )}
        </p>
        <div className="mb-2 flex flex-wrap gap-2">
          {d.keyers.map((k) => (
            <span
              key={k.id}
              className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 py-1 pl-3 pr-1.5 text-xs font-medium text-primary-dark"
            >
              {k.staffName} ({k.staffNo})
              <button
                type="button"
                disabled={pending}
                aria-label={`Remove ${k.staffName}`}
                onClick={() => remove(k.id)}
                className="rounded-full p-0.5 hover:bg-white hover:text-rose-600"
              >
                <X size={13} />
              </button>
            </span>
          ))}
        </div>
        {/* A new key after each change empties the search box. */}
        <div className="max-w-md">
          <SearchableSelect
            key={ids.join("-")}
            name={`keyer-${d.id}`}
            options={options.filter((o) => !ids.includes(Number(o.value)))}
            value=""
            onChange={(v) => {
              if (v) save([...ids, Number(v)]);
            }}
            placeholder={pending ? "Saving..." : "Add someone (name or staff no.)"}
            disabled={pending}
          />
        </div>
        {error && <p className="mt-1 text-xs text-rose-600">{error}</p>}
      </div>
    </div>
  );
}

export function TnaKeyers({ departments, staff }: { departments: KeyerDepartment[]; staff: TnaPerson[] }) {
  const options = useMemo(() => staff.map((s) => ({ value: String(s.id), label: `${s.staffName} (${s.staffNo})` })), [staff]);
  return (
    <div className="rounded-2xl border border-border bg-surface">
      {departments.map((d) => (
        <Department key={d.id} d={d} options={options} />
      ))}
      {departments.length === 0 && (
        <p className="px-4 py-6 text-center text-sm text-text-muted">None of your departments has factory staff.</p>
      )}
    </div>
  );
}
