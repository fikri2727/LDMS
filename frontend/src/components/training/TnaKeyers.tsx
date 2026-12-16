"use client";

import { useMemo, useState, useTransition } from "react";
import { X } from "lucide-react";
import { SearchableSelect, type SearchableOption } from "@/components/ui/SearchableSelect";
import { setTnaRepresentatives } from "@/app/(app)/tna/actions";
import type { TnaPerson } from "@/components/training/TnaParts";

export interface KeyerDepartment {
  id: number;
  name: string;
  staffCount: number;
  hod: TnaPerson | null;
  keyers: TnaPerson[];
  /** Chosen by HR; false = the HOD from Organization. */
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

  return (
    <div className="grid gap-4 border-b border-border p-4 last:border-b-0 md:grid-cols-[1fr_2fr]">
      <div>
        <p className="font-medium text-text-primary">{d.name}</p>
        <p className="text-xs text-text-muted">{d.staffCount} staff</p>
        <p className="mt-2 text-xs text-text-muted">HOD</p>
        <p className="text-sm text-text-secondary">
          {d.hod?.staffName ?? <span className="text-amber-700">Not set. Choose someone here, or set the HOD in Organization.</span>}
        </p>
      </div>
      <div>
        <p className="mb-1 text-xs text-text-muted">
          Keys in the TNA · {d.chosen ? "chosen by HR" : d.hod ? "the HOD" : "nobody yet"}
          {d.chosen && (
            <button
              type="button"
              disabled={pending}
              onClick={() => save([])}
              className="ml-2 font-medium text-primary-dark hover:underline disabled:opacity-60"
            >
              Back to the HOD
            </button>
          )}
        </p>
        <div className="mb-2 flex flex-wrap gap-2">
          {d.keyers.map((k) => (
            <span
              key={k.id}
              className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 py-1 px-3 text-xs font-medium text-primary-dark"
            >
              {k.staffName} ({k.staffNo})
              {d.chosen && (
              <button
                type="button"
                disabled={pending}
                aria-label={`Remove ${k.staffName}`}
                onClick={() => save(ids.filter((i) => i !== k.id))}
                className="rounded-full p-0.5 hover:bg-white hover:text-rose-600"
              >
                <X size={13} />
              </button>
              )}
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
              if (v) save(d.chosen ? [...ids, Number(v)] : [Number(v)]);
            }}
            placeholder={pending ? "Saving..." : d.chosen ? "Add another person" : "Choose someone else (name or staff no.)"}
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
    </div>
  );
}
