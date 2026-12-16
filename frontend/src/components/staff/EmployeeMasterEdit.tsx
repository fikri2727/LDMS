"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { History, Loader2, X } from "lucide-react";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import { loadMasterEdit, saveMasterEdit, type MasterChoices, type MasterEditForm, type MasterEditResult, type MasterEditRow } from "@/app/master/actions";

export const input = "mt-1 w-full rounded-lg border border-border bg-white px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

export function Field({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <label className={`block ${wide ? "sm:col-span-2" : ""}`}>
      <span className="text-xs font-medium text-text-muted">{label}</span>
      {children}
    </label>
  );
}

/** Free text with suggestions from the values already in the master. */
function Suggest({ id, value, options, onChange }: { id: string; value: string; options: string[]; onChange: (v: string) => void }) {
  return (
    <>
      <input list={id} value={value} onChange={(e) => onChange(e.target.value)} className={input} />
      <datalist id={id}>
        {options.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
    </>
  );
}

/** One of the values already in the master. */
function Pick({ value, options, onChange }: { value: string; options: string[]; onChange: (v: string) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={input}>
      <option value="">—</option>
      {options.map((o) => (
        <option key={o}>{o}</option>
      ))}
    </select>
  );
}

/** The fields of one employee, for the Edit and the Add dialog. */
export function MasterFields({
  v,
  form,
  set,
  adding = false,
}: {
  v: MasterEditRow;
  form: MasterChoices;
  set: (patch: Partial<MasterEditRow>) => void;
  adding?: boolean;
}) {
  const label = (k: string) => form.labels[k] ?? k;
  const req = (k: string) => label(k) + (adding ? " *" : "");
  return (
    <>
      <Field label={req("full_name")} wide>
        <input value={v.full_name} onChange={(e) => set({ full_name: e.target.value })} className={input} />
      </Field>
      <Field label={label("job_position")}>
        <input value={v.job_position ?? ""} onChange={(e) => set({ job_position: e.target.value })} className={input} />
      </Field>
      <Field label={label("job_grade")}>
        <input value={v.job_grade ?? ""} onChange={(e) => set({ job_grade: e.target.value })} className={input} />
      </Field>
      <Field label={req("department")}>
        <select value={v.department ?? ""} onChange={(e) => set({ department: e.target.value })} className={input}>
          <option value="">—</option>
          {[...new Set([...(v.department ? [v.department] : []), ...form.departments])].map((d) => (
            <option key={d} value={d}>
              {d}
              {!form.departments.includes(d) ? " (not in LDMS)" : ""}
            </option>
          ))}
        </select>
      </Field>
      <Field label={label("section")}>
        <input value={v.section ?? ""} onChange={(e) => set({ section: e.target.value })} className={input} />
      </Field>
      <Field label={label("supervisor_no")} wide>
        <div className="mt-1">
          <SearchableSelect
            name="supervisor"
            value={v.supervisor_no ?? ""}
            onChange={(x) => set({ supervisor_no: x })}
            emptyLabel="— No supervisor —"
            options={form.supervisors.map((s) => ({ value: s.no, label: `${s.name} (${s.no})` }))}
          />
        </div>
      </Field>
      <Field label={label("status")}>
        <select value={v.status ?? ""} onChange={(e) => set({ status: e.target.value })} className={input}>
          {form.statuses.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </Field>
      {/* These two decide who is in the appraisal, so a new employee gets them from the list. */}
      <Field label={req("employment_type")}>
        {adding ? (
          <Pick value={v.employment_type ?? ""} options={form.employmentTypes} onChange={(x) => set({ employment_type: x })} />
        ) : (
          <Suggest id="m-emp" value={v.employment_type ?? ""} options={form.employmentTypes} onChange={(x) => set({ employment_type: x })} />
        )}
      </Field>
      <Field label={req("category")}>
        {adding ? (
          <Pick value={v.category ?? ""} options={form.categories} onChange={(x) => set({ category: x })} />
        ) : (
          <Suggest id="m-cat" value={v.category ?? ""} options={form.categories} onChange={(x) => set({ category: x })} />
        )}
      </Field>
      <Field label={label("branch")}>
        <Suggest id="m-br" value={v.branch ?? ""} options={form.branches} onChange={(x) => set({ branch: x })} />
      </Field>
      <Field label={label("date_joined")}>
        <input type="date" value={v.date_joined} onChange={(e) => set({ date_joined: e.target.value })} className={input} />
      </Field>
      {!adding && (
        <Field label={label("date_resigned")}>
          <input
            type="date"
            value={v.date_resigned}
            disabled={v.status !== "Resigned"}
            onChange={(e) => set({ date_resigned: e.target.value })}
            className={`${input} disabled:bg-gray-50`}
          />
        </Field>
      )}
      <Field label={label("work_email")}>
        <input type="email" value={v.work_email ?? ""} onChange={(e) => set({ work_email: e.target.value })} className={input} />
      </Field>
      <Field label={req("gender")}>
        <select value={v.gender ?? ""} onChange={(e) => set({ gender: e.target.value })} className={input}>
          <option value="">—</option>
          <option value="M">Male</option>
          <option value="F">Female</option>
        </select>
      </Field>
      <Field label={label("nationality")}>
        <input value={v.nationality ?? ""} onChange={(e) => set({ nationality: e.target.value })} className={input} />
      </Field>
    </>
  );
}

/** HR Master: edit one employee. LDMS follows, exactly as if this one row had been uploaded. */
export function EmployeeMasterEdit({ employeeNo, onClose }: { employeeNo: string; onClose: () => void }) {
  const router = useRouter();
  const [form, setForm] = useState<MasterEditForm | null>(null);
  const [v, setV] = useState<MasterEditRow | null>(null);
  const [err, setErr] = useState("");
  const [done, setDone] = useState<MasterEditResult | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    let live = true;
    loadMasterEdit(employeeNo).then((r) => {
      if (!live) return;
      if (r.error || !r.form) setErr(r.error ?? "Could not load this employee.");
      else {
        setForm(r.form);
        setV(r.form.row);
      }
    });
    return () => {
      live = false;
    };
  }, [employeeNo]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const set = (patch: Partial<MasterEditRow>) => setV((x) => (x ? { ...x, ...patch } : x));

  function save() {
    if (!v || !form) return;
    setErr("");
    start(async () => {
      const r = await saveMasterEdit(employeeNo, v);
      if (r.error) setErr(r.error);
      else {
        setDone(r);
        router.refresh();
      }
    });
  }

  const label = (k: string) => form?.labels[k] ?? k;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:p-8" onMouseDown={onClose}>
      <div className="w-full max-w-3xl rounded-2xl bg-white shadow-2xl" onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-modal>
        <div className="flex items-start justify-between gap-3 border-b border-border px-6 py-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-primary-dark">Edit employee</p>
            <h2 className="text-lg font-semibold text-text-primary">
              {v?.full_name ?? "…"} <span className="font-normal text-text-muted">({employeeNo})</span>
            </h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-text-muted hover:bg-gray-100">
            <X size={18} />
          </button>
        </div>

        {!v || !form ? (
          <div className="flex items-center justify-center gap-2 p-12 text-sm text-text-muted">
            {err ? <span className="text-rose-600">{err}</span> : <><Loader2 size={16} className="animate-spin" /> Loading…</>}
          </div>
        ) : done ? (
          <div className="space-y-4 p-6 text-sm">
            {Object.keys(done.changed ?? {}).length === 0 ? (
              <p className="text-text-secondary">Nothing was changed.</p>
            ) : (
              <>
                <p className="font-semibold text-emerald-700">Saved in the HR Master.</p>
                <ul className="space-y-1">
                  {Object.entries(done.changed ?? {}).map(([k, [a, b]]) => (
                    <li key={k}>
                      <span className="text-text-muted">{label(k)}:</span> <s className="text-text-muted">{a || "—"}</s> → <b>{b || "—"}</b>
                    </li>
                  ))}
                </ul>
                <p className="text-text-secondary">
                  {done.newInLdms
                    ? "This person was not in LDMS, so they were added with the first-time password."
                    : done.ldms && done.ldms.length > 0
                      ? `LDMS updated too: ${done.ldms.map((c) => `${c.field} → ${c.to ?? "—"}`).join(", ")}.`
                      : "Nothing in LDMS needed to change (LDMS only keeps name, email, gender, nationality, department, supervisor and status)."}
                </p>
                {done.warnings?.map((w) => (
                  <p key={w} className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">{w}</p>
                ))}
              </>
            )}
            <div className="flex justify-end">
              <button type="button" onClick={onClose} className="rounded-lg bg-primary-dark px-4 py-2 font-semibold text-white hover:bg-primary">
                Done
              </button>
            </div>
          </div>
        ) : (
          <div className="p-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <MasterFields v={v} form={form} set={set} />
              <label className="flex items-center gap-2 self-end pb-2 text-sm">
                <input type="checkbox" checked={v.in_appraisal} onChange={(e) => set({ in_appraisal: e.target.checked })} className="h-4 w-4" />
                Include in Appraisal
              </label>
            </div>

            <p className="mt-5 rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-900">
              LDMS follows these changes (name, email, gender, nationality, department, supervisor and status). Setting
              Status to Resigned closes their LDMS login. The next HR report upload still wins, so fix it in the HR
              system too.
            </p>
            {err && <p className="mt-3 whitespace-pre-line text-sm text-rose-600">{err}</p>}

            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={onClose} className="rounded-lg border border-border px-4 py-2 text-sm text-text-secondary hover:bg-gray-50">
                Cancel
              </button>
              <button
                type="button"
                onClick={save}
                disabled={pending}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary-dark px-4 py-2 text-sm font-semibold text-white hover:bg-primary disabled:opacity-50"
              >
                {pending && <Loader2 size={15} className="animate-spin" />} Save changes
              </button>
            </div>

            {form.history.length > 0 && (
              <div className="mt-6 border-t border-border pt-4">
                <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-text-muted">
                  <History size={14} /> Earlier edits
                </p>
                <ul className="mt-2 space-y-2 text-xs text-text-secondary">
                  {form.history.map((h, i) => (
                    <li key={i}>
                      <b className="text-text-primary">
                        {new Date(h.at).toLocaleString("en-MY", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kuala_Lumpur" })}
                      </b>{" "}
                      by {h.by ?? "unknown"}:{" "}
                      {Object.entries(h.changed)
                        .map(([k, [a, b]]) => `${label(k)} ${a || "—"} → ${b || "—"}`)
                        .join("; ")}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
