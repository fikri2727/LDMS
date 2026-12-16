"use client";

import { Fragment, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import {
  TNA_SECTIONS,
  TNA_SKILL_LEVELS,
  TNA_TRAINING_TYPE_LABELS,
  TNA_MONTHS,
  TNA_MAX_PER_SECTION,
  rowsPerDepartment,
  isBlankRow,
  isGrouped,
  defaultTnaRow as emptyRow,
  type TnaOptionGroup,
  type TnaSectionKey,
  type TnaRowState,
  type TnaFormState,
  needsDetail,
  trainingLabel,
  trainingToSave,
} from "@/lib/tna-options";
import { TnaWho, type TeamMember, type TnaDepartment } from "@/components/training/TnaWho";
import { useConfirm } from "@/components/ui/ConfirmProvider";

export type { TnaRowState, TnaFormState };

type SaveResult = void | { actionError: string };

function TrainingSelect({
  options,
  value,
  onChange,
  required,
}: {
  options: string[] | TnaOptionGroup[];
  value: string;
  onChange: (v: string) => void;
  required: boolean;
}) {
  // A saved item may reference a training that an admin has since renamed/removed
  // from the catalogue — keep it selectable so the historical value still displays.
  const known = isGrouped(options) ? options.flatMap((g) => g.options) : options;
  const missing = value && !known.includes(value) ? value : null;

  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      required={required}
      className="w-full rounded-xl border border-border px-2.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
    >
      <option value="">
        Select training
      </option>
      {missing && <option value={missing}>{missing} (no longer in catalogue)</option>}
      {isGrouped(options)
        ? options.map((g) => (
            <optgroup key={g.group} label={g.group}>
              {g.options.map((o) => (
                <option key={o} value={o}>
                  {trainingLabel(o)}
                </option>
              ))}
            </optgroup>
          ))
        : options.map((o) => (
            <option key={o} value={o}>
              {trainingLabel(o)}
            </option>
          ))}
    </select>
  );
}

function SectionTable({
  options,
  rows,
  readOnly,
  departments,
  members,
  onChange,
}: {
  options: string[] | TnaOptionGroup[];
  rows: TnaRowState[];
  readOnly: boolean;
  departments: TnaDepartment[];
  members: TeamMember[];
  onChange: (rows: TnaRowState[]) => void;
}) {
  const max = TNA_MAX_PER_SECTION;
  const perDept = rowsPerDepartment(rows, departments, members);
  const room = perDept.filter((d) => d.count < max);
  const over = perDept.filter((d) => d.count > max);

  function updateRow(idx: number, patch: Partial<TnaRowState>) {
    onChange(rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }

  function addRow() {
    if (room.length === 0) {
      alert(`You can add up to ${max} trainings in a section${departments.length > 1 ? " for each department" : ""}.`);
      return;
    }
    const last = rows[rows.length - 1];
    if (last && (!last.problem.trim() || !last.training)) {
      alert("Please complete previous task details!");
      return;
    }
    // Departments that already have the maximum are left out of the new row.
    onChange([...rows, { ...emptyRow(), departmentIds: room.length === departments.length ? [] : room.map((d) => d.id) }]);
  }

  function removeRow(idx: number) {
    onChange(rows.filter((_, i) => i !== idx));
  }

  return (
    <div className="mb-3">
      {rows.length === 0 ? (
        <p className="text-sm text-text-muted italic mb-2">No task added for this section.</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border mb-2">
          <table className="w-full text-sm min-w-[1000px]">
            <thead className="bg-gray-50 text-left text-text-muted text-xs uppercase tracking-wide">
              <tr>
                <th className="px-3 py-2 font-medium w-8">No.</th>
                <th className="px-3 py-2 font-medium min-w-[200px]">Problem Statement</th>
                <th className="px-3 py-2 font-medium min-w-[220px]">Training Required</th>
                <th className="px-3 py-2 font-medium w-32">Skills Target</th>
                <th className="px-3 py-2 font-medium w-32">Skills Current</th>
                <th className="px-3 py-2 font-medium w-16">Gap</th>
                <th className="px-3 py-2 font-medium w-44">How Will This Be Achieved?</th>
                <th className="px-3 py-2 font-medium w-28">When</th>
                {!readOnly && <th className="px-3 py-2 font-medium w-10" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((row, idx) => {
                const gap = row.target - row.current;
                const required = !isBlankRow(row);
                return (
                  <Fragment key={idx}>
                  <tr>
                    <td className="px-3 py-2 text-text-secondary align-top">{idx + 1}</td>
                    <td className="px-3 py-2 align-top">
                      <textarea
                        value={row.problem}
                        onChange={(e) => updateRow(idx, { problem: e.target.value })}
                        required={required}
                        disabled={readOnly}
                        rows={2}
                        className="w-full rounded-xl border border-border px-2.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary disabled:bg-gray-50"
                      />
                    </td>
                    <td className="px-3 py-2 align-top">
                      <fieldset disabled={readOnly} className="space-y-1.5">
                        <TrainingSelect
                          options={options}
                          value={row.training}
                          onChange={(v) => updateRow(idx, { training: v })}
                          required={required}
                        />
                        {needsDetail(row.training) && (
                          <input
                            value={row.trainingOther}
                            onChange={(e) => updateRow(idx, { trainingOther: e.target.value })}
                            required
                            placeholder="Please specify"
                            disabled={readOnly}
                            className="w-full rounded-xl border border-border px-2.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary disabled:bg-gray-50"
                          />
                        )}
                      </fieldset>
                    </td>
                    <td className="px-3 py-2 align-top">
                      <select
                        value={row.target}
                        onChange={(e) => updateRow(idx, { target: Number(e.target.value) })}
                        disabled={readOnly}
                        className="w-full rounded-xl border border-border px-2.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary disabled:bg-gray-50"
                      >
                        {TNA_SKILL_LEVELS.map((l) => (
                          <option key={l.value} value={l.value}>
                            {l.value}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2 align-top">
                      <select
                        value={row.current}
                        onChange={(e) => updateRow(idx, { current: Number(e.target.value) })}
                        disabled={readOnly}
                        className="w-full rounded-xl border border-border px-2.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary disabled:bg-gray-50"
                      >
                        {TNA_SKILL_LEVELS.map((l) => (
                          <option key={l.value} value={l.value}>
                            {l.value}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2 align-top text-center font-medium text-text-primary">{gap}</td>
                    <td className="px-3 py-2 align-top">
                      <select
                        value={row.type}
                        onChange={(e) => updateRow(idx, { type: e.target.value })}
                        disabled={readOnly}
                        className="w-full rounded-xl border border-border px-2.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary disabled:bg-gray-50"
                      >
                        {Object.entries(TNA_TRAINING_TYPE_LABELS).map(([v, l]) => (
                          <option key={v} value={v}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2 align-top">
                      <select
                        value={row.month}
                        onChange={(e) => updateRow(idx, { month: e.target.value })}
                        disabled={readOnly}
                        className="w-full rounded-xl border border-border px-2.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary disabled:bg-gray-50"
                      >
                        {TNA_MONTHS.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </td>
                    {!readOnly && (
                      <td className="px-3 py-2 align-top">
                        <button
                          type="button"
                          onClick={() => removeRow(idx)}
                          className="text-rose-500 hover:text-rose-600"
                        >
                          <Trash2 size={16} />
                        </button>
                      </td>
                    )}
                  </tr>
                  {members.length > 0 && (
                    <tr className="border-t-0!">
                      <td />
                      <td colSpan={readOnly ? 7 : 8} className="px-3 pb-3">
                        <TnaWho
                          departments={departments}
                          members={members}
                          departmentIds={row.departmentIds}
                          staffIds={row.staffIds}
                          readOnly={readOnly}
                          onChange={(patch) => updateRow(idx, patch)}
                        />
                      </td>
                    </tr>
                  )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {!readOnly && over.length > 0 && (
        <p className="mb-2 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">
          More than {max} trainings in this section for {over.map((d) => `${d.name} (${d.count})`).join(", ")}. Remove some
          {departments.length > 1 ? ", or click Change to choose other departments" : ""}.
        </p>
      )}
      {!readOnly && (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={addRow}
            className="flex items-center gap-1 text-xs font-medium text-primary-dark hover:text-primary"
          >
            <Plus size={13} /> Add Task
          </button>
          <span className="text-xs text-text-muted">
            Up to {max} in this section{departments.length > 1 ? " for each department" : ""}
          </span>
        </div>
      )}
    </div>
  );
}

/** The TNA of one or more departments. "Save draft" keeps it open; "Submit" makes it final (HR can reopen it). */
export function TnaForm({
  action,
  initial,
  readOnly,
  departments,
  trainingOptions,
  members,
}: {
  action: (formData: FormData) => Promise<SaveResult>;
  initial: TnaFormState;
  readOnly: boolean;
  departments: TnaDepartment[];
  trainingOptions: Record<TnaSectionKey, string[] | TnaOptionGroup[]>;
  members: TeamMember[];
}) {
  const [state, setState] = useState<TnaFormState>(initial);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [draft, setDraft] = useState(false);
  const [pending, start] = useTransition();
  const confirm = useConfirm();
  const router = useRouter();

  function payload() {
    return JSON.stringify(
      TNA_SECTIONS.flatMap((s) =>
        state[s.key]
          .filter((row) => !isBlankRow(row))
          .map((row, idx) => ({
            section: s.key,
            order: idx,
            problemStatement: row.problem,
            training: trainingToSave(row.training, row.trainingOther),
            targetSkill: row.target,
            currentSkill: row.current,
            trainingType: row.type,
            monthApply: row.month,
            departmentIds: row.departmentIds,
            staffIds: row.staffIds,
          })),
      ),
    );
  }

  async function send(kind: "draft" | "submit") {
    setError(null);
    setSaved(false);
    if (!TNA_SECTIONS.some((s) => state[s.key].some((r) => !isBlankRow(r)))) return setError("Add at least one training need first.");
    const tooMany = TNA_SECTIONS.find((s) => rowsPerDepartment(state[s.key], departments, members).some((d) => d.count > TNA_MAX_PER_SECTION));
    if (tooMany) return setError(`Too many trainings in section ${tooMany.label.split(" (")[0]}. The most is ${TNA_MAX_PER_SECTION} for each department.`);
    const what = departments.length > 1 ? `all ${departments.length} departments` : departments[0]?.name;
    if (
      kind === "submit" &&
      !(await confirm(`Submit the TNA of ${what}? It is final after this. Only HR can reopen it.`, { confirmLabel: "Submit" }))
    )
      return;
    const fd = new FormData();
    fd.set("payload", payload());
    fd.set("action", kind);
    setDraft(kind === "draft");
    start(async () => {
      const r = await action(fd);
      if (r && "actionError" in r) return setError(r.actionError);
      setSaved(true);
      if (kind === "submit") window.scrollTo({ top: 0 });
      router.refresh();
    });
  }

  return (
    <form
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        void send("submit");
      }}
      className="space-y-8"
    >
      <div data-tour="tna-scale" className="bg-surface rounded-2xl border border-border p-4 shadow-[var(--shadow-card)]">
        <h3 className="text-sm font-semibold text-text-muted uppercase tracking-wide mb-3">Level Description</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-text-muted text-xs uppercase tracking-wide">
              <tr>
                <th className="px-3 py-1.5 font-medium w-16">Level</th>
                <th className="px-3 py-1.5 font-medium w-40">Description</th>
                <th className="px-3 py-1.5 font-medium">Explanation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {TNA_SKILL_LEVELS.map((l) => (
                <tr key={l.value}>
                  <td className="px-3 py-1.5 text-text-primary font-medium">{l.value}</td>
                  <td className="px-3 py-1.5 text-text-primary">{l.label.replace(`${l.value} - `, "")}</td>
                  <td className="px-3 py-1.5 text-text-secondary">{l.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {TNA_SECTIONS.map((s) => (
        <div key={s.key} data-tour={s.key === "ESG" ? "tna-section" : undefined}>
          <h3 className="text-sm font-semibold text-text-primary mb-2">{s.label}</h3>
          <SectionTable
            options={trainingOptions[s.key]}
            rows={state[s.key]}
            readOnly={readOnly}
            departments={departments}
            members={members}
            onChange={(rows) => setState((prev) => ({ ...prev, [s.key]: rows }))}
          />
        </div>
      ))}

      {(!readOnly || error) && (
        <div className="space-y-3">
          {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
          {saved && draft && !pending && (
            <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Draft saved. You can come back and finish it later.</p>
          )}
          {!readOnly && (
            <div data-tour="form-submit" className="flex w-fit flex-wrap gap-2">
              <button
                type="submit"
                disabled={pending}
                className="rounded-xl bg-primary-dark hover:bg-primary disabled:opacity-60 text-white text-sm font-medium px-5 py-2.5 transition-colors"
              >
                {pending && !draft ? "Submitting..." : "Submit TNA"}
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => void send("draft")}
                className="rounded-xl border border-border bg-surface text-sm font-medium px-5 py-2.5 text-text-secondary hover:bg-gray-50 disabled:opacity-60"
              >
                {pending && draft ? "Saving..." : "Save draft"}
              </button>
            </div>
          )}
        </div>
      )}
    </form>
  );
}
