"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, X } from "lucide-react";
import { addMasterEmployee, loadMasterNew, type MasterAddResult, type MasterChoices, type MasterEditRow } from "@/app/master/actions";
import { Field, MasterFields, input } from "./EmployeeMasterEdit";

const blank = (form?: MasterChoices | null): MasterEditRow => ({
  employee_no: "",
  full_name: "",
  gender: "",
  nationality: "Malaysia",
  department: "",
  branch: form?.branches.length === 1 ? form.branches[0] : "",
  category: "",
  employment_type: "",
  status: "Probation",
  job_position: "",
  job_grade: "",
  section: "",
  supervisor_no: "",
  work_email: "",
  date_joined: "",
  date_resigned: "",
  in_appraisal: false,
});

/** HR Master: add one new employee by hand. They are added to LDMS too, exactly as if this one row had been uploaded. */
export function EmployeeMasterAdd({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [form, setForm] = useState<MasterChoices | null>(null);
  const [v, setV] = useState<MasterEditRow>(() => blank());
  const [err, setErr] = useState("");
  const [done, setDone] = useState<MasterAddResult | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    let live = true;
    loadMasterNew().then((r) => {
      if (!live) return;
      if (r.form) {
        setForm(r.form);
        setV(blank(r.form));
      } else setErr(r.error ?? "Could not open the form. Try again.");
    });
    return () => {
      live = false;
    };
  }, []);

  function save() {
    setErr("");
    const missing = [
      !v.employee_no.trim() && "Employee Number",
      !v.full_name.trim() && "Full Name",
      !v.department && "Department",
      !v.employment_type && "Employee Status",
      !v.category && "Category",
      !v.gender && "Gender",
    ].filter(Boolean);
    if (missing.length) return setErr(`Please fill in: ${missing.join(", ")}.`);
    start(async () => {
      const r = await addMasterEmployee(v.employee_no, v);
      if (r.error) return setErr(r.error);
      setDone(r);
      router.refresh();
    });
  }

  return (
    // Clicking outside does not close it, so a half-filled form is not lost by accident.
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:p-8">
      <div className="w-full max-w-3xl rounded-2xl bg-white shadow-2xl" role="dialog" aria-modal aria-label="Add staff">
        <div className="flex items-start justify-between gap-3 border-b border-border px-6 py-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-primary-dark">HR Master</p>
            <h2 className="text-lg font-semibold text-text-primary">Add staff</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-text-muted hover:bg-gray-100">
            <X size={18} />
          </button>
        </div>

        {done ? (
          <div className="space-y-4 p-6 text-sm">
            <p className="font-semibold text-emerald-700">
              {done.fullName} ({done.employeeNo}) is added to the HR Master.
            </p>
            <ul className="list-disc space-y-1 pl-5 text-text-secondary">
              <li>
                {done.newInLdms
                  ? "Added to LDMS too. They can sign in with their staff number and the first-time password."
                  : "They were already in LDMS, so their LDMS details were updated."}
              </li>
              <li>{done.inAppraisal ? "Included in the appraisal." : "Not included in the appraisal. Use the pencil on their row to change it."}</li>
            </ul>
            {done.warnings?.map((w) => (
              <p key={w} className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">
                {w}
              </p>
            ))}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setV(blank(form));
                  setDone(null);
                }}
                className="rounded-lg border border-border px-4 py-2 text-text-secondary hover:bg-gray-50"
              >
                Add another
              </button>
              <button type="button" onClick={onClose} className="rounded-lg bg-primary-dark px-4 py-2 font-semibold text-white hover:bg-primary">
                Done
              </button>
            </div>
          </div>
        ) : !form ? (
          <div className="flex items-center justify-center gap-2 p-12 text-sm text-text-muted">
            {err ? <span className="text-rose-600">{err}</span> : <><Loader2 size={16} className="animate-spin" /> Loading…</>}
          </div>
        ) : (
          <form
            className="p-6"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Employee Number *" wide>
                <input
                  autoFocus
                  inputMode="numeric"
                  value={v.employee_no}
                  onChange={(e) => setV({ ...v, employee_no: e.target.value })}
                  placeholder="e.g. 001234"
                  className={input}
                />
              </Field>
              <MasterFields v={v} form={form} set={(patch) => setV((x) => ({ ...x, ...patch }))} adding />
            </div>
            <p className="mt-5 rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-900">
              They are added to LDMS straight away with the first-time password. The appraisal includes them automatically,
              except interns, consultants and factory contract staff. Add them in the HR system too: when a report with their
              number is uploaded, the report wins.
            </p>
            {err && <p className="mt-3 whitespace-pre-line text-sm text-rose-600">{err}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={onClose} className="rounded-lg border border-border px-4 py-2 text-sm text-text-secondary hover:bg-gray-50">
                Cancel
              </button>
              <button
                type="submit"
                disabled={pending}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary-dark px-4 py-2 text-sm font-semibold text-white hover:bg-primary disabled:opacity-50"
              >
                {pending && <Loader2 size={15} className="animate-spin" />} Add staff
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
