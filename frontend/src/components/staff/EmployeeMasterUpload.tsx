"use client";

import { useState, useTransition } from "react";
import { AlertTriangle } from "lucide-react";
import type { MasterPreview } from "@/app/master/actions";
import { useConfirm } from "@/components/ui/ConfirmProvider";

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-border bg-gray-50/60 px-3 py-2">
      <p className="text-lg font-semibold text-text-primary leading-tight">{value}</p>
      <p className="text-xs text-text-muted">{label}</p>
    </div>
  );
}

/** HR's choices in the preview, sent with Confirm & Apply. Keys are "staffNo|field". */
interface Choices {
  skip: Set<string>;
  edit: Record<string, string>;
  skipNew: Set<string>;
}

const keyOf = (staffNo: string, field: string) => `${staffNo}|${field}`;

/** The value LDMS will get, edited in place: a list for Gender and Status, suggestions for Department. */
function ValueEditor({
  field,
  label,
  value,
  edited,
  onChange,
}: {
  field: string;
  label: string;
  value: string;
  edited: boolean;
  onChange: (v: string) => void;
}) {
  const cls = `w-full min-w-40 rounded-lg border px-2 py-1 text-xs font-medium ${
    edited ? "border-amber-400 bg-amber-50 text-amber-900" : "border-border text-primary-dark"
  }`;
  if (field === "gender" || field === "status") {
    const opts = field === "gender" ? ["Male", "Female"] : ["Active", "Resigned"];
    return (
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={cls}>
        {opts.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    );
  }
  return (
    <input
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      list={field === "department" ? "master-departments" : undefined}
      inputMode={field === "supervisor" ? "numeric" : undefined}
      placeholder={field === "supervisor" ? "Staff no." : undefined}
      className={cls}
    />
  );
}

function Changes({
  preview,
  choices,
  setChoices,
}: {
  preview: MasterPreview;
  choices: Choices;
  setChoices: (c: Choices) => void;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const rows = q
    ? preview.updates.filter(
        (u) =>
          u.staffNo.includes(q) ||
          u.staffName.toLowerCase().includes(q) ||
          u.changes.some((c) => c.field.toLowerCase().includes(q) || (c.to ?? "").toLowerCase().includes(q)),
      )
    : preview.updates;
  if (preview.updates.length === 0) return null;

  const allKeys = preview.updates.flatMap((u) => u.changes.map((c) => keyOf(u.staffNo, c.key)));
  const shownKeys = rows.flatMap((u) => u.changes.map((c) => keyOf(u.staffNo, c.key)));
  const ticked = allKeys.length - choices.skip.size;
  const allShownTicked = shownKeys.every((k) => !choices.skip.has(k));

  function toggle(k: string) {
    const skip = new Set(choices.skip);
    if (!skip.delete(k)) skip.add(k);
    setChoices({ ...choices, skip });
  }
  function toggleShown() {
    const skip = new Set(choices.skip);
    shownKeys.forEach((k) => (allShownTicked ? skip.add(k) : skip.delete(k)));
    setChoices({ ...choices, skip });
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-2 mb-1">
        <div>
          <p className="text-sm font-semibold text-text-primary">LDMS staff to update ({preview.updates.length})</p>
          <p className="text-xs text-text-muted">
            {ticked} of {allKeys.length} changes ticked. Untick to keep what LDMS has now, or click a value in the last column
            to correct it before applying (Supervisor by staff number).
          </p>
        </div>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search ID, name, field or value"
          className="rounded-lg border border-border px-2 py-1 text-xs w-56"
        />
      </div>
      <datalist id="master-departments">
        {(preview.departments ?? []).map((d) => (
          <option key={d} value={d} />
        ))}
      </datalist>
      <div className="max-h-96 overflow-auto rounded-xl border border-border">
        <table className="w-full text-xs">
          <thead className="sticky top-0 z-10 bg-gray-50 text-left text-text-muted">
            <tr>
              <th className="px-3 py-2 w-8">
                <input
                  type="checkbox"
                  checked={allShownTicked}
                  onChange={toggleShown}
                  aria-label={q ? "Tick or untick all shown" : "Tick or untick all"}
                  className="h-4 w-4 accent-primary-dark"
                />
              </th>
              <th className="px-3 py-2 font-medium">Staff</th>
              <th className="px-3 py-2 font-medium">Field</th>
              <th className="px-3 py-2 font-medium">Now in LDMS</th>
              <th className="px-3 py-2 font-medium">From master (LDMS will get)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.flatMap((u) =>
              u.changes.map((c, i) => {
                const k = keyOf(u.staffNo, c.key);
                const on = !choices.skip.has(k);
                const edited = k in choices.edit;
                return (
                  <tr key={k} className={on ? "" : "bg-gray-50 text-text-muted"}>
                    <td className="px-3 py-1.5 align-top">
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() => toggle(k)}
                        aria-label={`Apply ${c.field} for ${u.staffName}`}
                        className="h-4 w-4 accent-primary-dark"
                      />
                    </td>
                    <td className="px-3 py-1.5 align-top">
                      {i === 0 && (
                        <>
                          <span className="text-text-muted">{u.staffNo}</span>{" "}
                          <span className="font-medium text-text-primary">{u.staffName}</span>
                        </>
                      )}
                    </td>
                    <td className="px-3 py-1.5 align-top text-text-secondary">{c.field}</td>
                    <td className="px-3 py-1.5 align-top text-text-muted break-all">{c.from ?? "(blank)"}</td>
                    <td className="px-3 py-1.5 align-top">
                      {!on ? (
                        <span className="line-through break-all">{c.to}</span>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <ValueEditor
                            field={c.key}
                            label={`${c.field} for ${u.staffName}`}
                            value={edited ? choices.edit[k] : (c.to ?? "")}
                            edited={edited}
                            onChange={(v) => setChoices({ ...choices, edit: { ...choices.edit, [k]: v } })}
                          />
                          {edited && (
                            <button
                              type="button"
                              onClick={() => {
                                const edit = { ...choices.edit };
                                delete edit[k];
                                setChoices({ ...choices, edit });
                              }}
                              className="shrink-0 text-[11px] text-text-muted hover:text-text-primary"
                            >
                              Undo
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              }),
            )}
          </tbody>
        </table>
      </div>
      {Object.keys(choices.edit).length > 0 && (
        <p className="mt-1 text-xs text-amber-700">
          {Object.keys(choices.edit).length} value(s) corrected. The corrected value goes to LDMS only; the HR Master keeps the
          value from HR&apos;s file.
        </p>
      )}
    </div>
  );
}

export function EmployeeMasterUpload({
  previewAction,
  applyAction,
}: {
  previewAction: (fd: FormData) => Promise<{ preview?: MasterPreview; error?: string }>;
  applyAction: (fd: FormData) => Promise<{ result?: MasterPreview; error?: string }>;
}) {
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [preview, setPreview] = useState<MasterPreview | null>(null);
  const [upload, setUpload] = useState<FormData | null>(null);
  const [choices, setChoices] = useState<Choices>({ skip: new Set(), edit: {}, skipNew: new Set() });
  const [formKey, setFormKey] = useState(0);
  const [pending, startTransition] = useTransition();
  const confirm = useConfirm();

  function cancel() {
    setPreview(null);
    setUpload(null);
    setChoices({ skip: new Set(), edit: {}, skipNew: new Set() });
  }

  const changeCount = preview ? preview.updates.reduce((n, u) => n + u.changes.length, 0) - choices.skip.size : 0;
  const staffTouched = preview
    ? preview.updates.filter((u) => u.changes.some((c) => !choices.skip.has(keyOf(u.staffNo, c.key)))).length
    : 0;
  const newCount = preview ? preview.newStaff.length - choices.skipNew.size : 0;

  async function apply() {
    if (!upload || !preview) return;
    const ok = await confirm(
      `Save this file as the Employee Master and update LDMS? ${changeCount} change(s) for ${staffTouched} staff will be applied and ${newCount} new staff added. Unticked changes are left as they are in LDMS.`,
    );
    if (!ok) return;
    const fd = new FormData();
    for (const [k, v] of upload.entries()) fd.append(k, v);
    // Only send edits that really differ from the master's value.
    const edit: Record<string, string> = {};
    for (const [k, v] of Object.entries(choices.edit)) {
      const [no, field] = k.split("|");
      const original = preview.updates.find((u) => u.staffNo === no)?.changes.find((c) => c.key === field)?.to ?? "";
      if (v.trim() !== original.trim()) edit[k] = v;
    }
    fd.set("decisions", JSON.stringify({ skip: [...choices.skip], edit, skipNew: [...choices.skipNew] }));
    startTransition(async () => {
      const r = await applyAction(fd);
      if (r.error) {
        setError(r.error);
        return;
      }
      cancel();
      const p = r.result!;
      setDone(
        `Employee Master saved (${p.fileRows} employees). LDMS: ${p.updates.length} staff updated, ${p.newStaff.length} new staff added.`,
      );
      setFormKey((k) => k + 1);
    });
  }

  const nothingForLdms = preview && preview.updates.length === 0 && preview.newStaff.length === 0;

  return (
    <div>
      {error && (
        <p className="text-sm text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 mb-4 whitespace-pre-wrap">
          {error}
        </p>
      )}
      {done && <p className="text-sm text-primary-dark bg-primary/10 rounded-xl px-3 py-2 mb-4">{done}</p>}

      {preview ? (
        <div className="space-y-5 rounded-2xl border border-border bg-surface p-4">
          <div>
            <h3 className="text-sm font-semibold text-text-primary">Check before applying</h3>
            <p className="text-xs text-text-muted">Nothing has been saved yet.</p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <Stat label="Employees in file" value={preview.fileRows} />
            <Stat label="Working" value={preview.active} />
            <Stat label="Resigned" value={preview.resigned} />
            <Stat label="In Appraisal" value={preview.inAppraisal} />
          </div>
          <p className="text-xs text-text-muted">
            Master: {preview.masterNew} new, {preview.masterChanged} changed, {preview.masterUnchanged} unchanged since the
            last upload. Appraisal includes everyone working except interns and Factory contract staff.
          </p>

          {preview.warnings.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 space-y-1">
              {preview.warnings.map((w) => (
                <p key={w} className="flex gap-1.5">
                  <AlertTriangle size={14} className="shrink-0 mt-0.5" /> {w}
                </p>
              ))}
            </div>
          )}

          {nothingForLdms ? (
            <p className="text-sm text-text-secondary">LDMS already matches this file. Only the master will be saved.</p>
          ) : (
            <>
              {preview.newStaff.length > 0 && (
                <div>
                  <p className="text-sm font-semibold text-primary-dark mb-1">
                    New staff to add to LDMS ({newCount} of {preview.newStaff.length} ticked)
                  </p>
                  <div className="max-h-48 overflow-y-auto rounded-xl border border-border divide-y divide-border">
                    {preview.newStaff.map((p) => {
                      const on = !choices.skipNew.has(p.staffNo);
                      return (
                        <label
                          key={p.staffNo}
                          className={`flex flex-wrap items-center gap-x-2 px-3 py-1.5 text-xs cursor-pointer ${on ? "" : "bg-gray-50 text-text-muted"}`}
                        >
                          <input
                            type="checkbox"
                            checked={on}
                            onChange={() => {
                              const skipNew = new Set(choices.skipNew);
                              if (!skipNew.delete(p.staffNo)) skipNew.add(p.staffNo);
                              setChoices({ ...choices, skipNew });
                            }}
                            className="h-4 w-4 accent-primary-dark"
                          />
                          <span className="text-text-muted">{p.staffNo}</span>
                          <span className={`font-medium ${on ? "text-text-primary" : "line-through"}`}>{p.staffName}</span>
                          {p.department && <span className="text-text-muted">{p.department}</span>}
                        </label>
                      );
                    })}
                  </div>
                  <p className="text-xs text-text-muted mt-1">
                    They get the default password and the Staff role. Check their Designation on the Staff List. Unticked ones
                    are not added; they will be listed again next upload.
                  </p>
                </div>
              )}
              <Changes preview={preview} choices={choices} setChoices={setChoices} />
            </>
          )}

          <p className="text-xs text-text-muted">
            LDMS only takes fields that changed in the master. Edits made in LDMS are never copied back to the master.
          </p>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={apply}
              disabled={pending}
              className="rounded-xl bg-primary-dark hover:bg-primary disabled:opacity-60 text-white text-sm font-medium px-4 py-2 transition-colors"
            >
              {pending ? "Applying..." : "Confirm & Apply"}
            </button>
            <button
              type="button"
              onClick={cancel}
              disabled={pending}
              className="rounded-xl border border-border text-sm font-medium px-4 py-2 text-text-secondary hover:bg-gray-50"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <form
          key={formKey}
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const file = fd.get("file") as File | null;
            if (!file || file.size === 0) {
              setError("Please choose the employee report to upload.");
              return;
            }
            setError(null);
            setDone(null);
            startTransition(async () => {
              const r = await previewAction(fd);
              if (r.preview) {
                setPreview(r.preview);
                setUpload(fd);
                setChoices({ skip: new Set(), edit: {}, skipNew: new Set() });
              } else setError(r.error ?? "Something went wrong.");
            });
          }}
          className="flex flex-wrap items-end gap-3 max-w-xl"
        >
          <div className="flex-1 min-w-56">
            <label className="block text-sm font-medium text-text-secondary mb-1">HR employee report (.xlsx)</label>
            <input
              type="file"
              name="file"
              accept=".xlsx"
              required
              className="w-full text-sm text-text-secondary file:mr-3 file:rounded-xl file:border-0 file:bg-primary/10 file:text-primary-dark file:px-3 file:py-1.5 file:text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={pending}
            className="rounded-xl bg-primary-dark hover:bg-primary disabled:opacity-60 text-white text-sm font-medium px-4 py-2 transition-colors"
          >
            {pending ? "Checking..." : "Check File"}
          </button>
        </form>
      )}
    </div>
  );
}
