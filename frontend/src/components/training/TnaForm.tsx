"use client";

import { Fragment, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import {
  TNA_SECTIONS,
  TNA_SKILL_LEVELS,
  TNA_TRAINING_TYPE_LABELS,
  TNA_MONTHS,
  TNA_MAX_TASKS_PER_SECTION,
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
import { useConfirm } from "@/components/ui/ConfirmProvider";

export type { TnaRowState, TnaFormState };

export interface TeamMember {
  id: number;
  staffNo: string;
  staffName: string;
}

type SaveResult = void | { actionError: string };

/** Team TNA: who needs this training. "Whole team" or ticked one by one. */
function StaffPicker({
  members,
  value,
  readOnly,
  onChange,
}: {
  members: TeamMember[];
  value: number[];
  readOnly: boolean;
  onChange: (ids: number[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const chosen = new Set(value);
  const all = members.length > 0 && members.every((m) => chosen.has(m.id));
  const needle = q.trim().toUpperCase();
  const shown = members.filter((m) => !needle || m.staffName.toUpperCase().includes(needle) || m.staffNo.includes(needle));
  const names = members.filter((m) => chosen.has(m.id)).map((m) => m.staffName);

  return (
    <div className="rounded-xl bg-gray-50 px-3 py-2">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="font-medium text-text-primary">Who needs it?</span>
        {!readOnly && (
          <>
            <label className="flex items-center gap-1.5 text-text-secondary">
              <input
                type="checkbox"
                checked={all}
                onChange={(e) => onChange(e.target.checked ? members.map((m) => m.id) : [])}
                className="accent-primary-dark"
              />
              Whole team ({members.length})
            </label>
            <button type="button" onClick={() => setOpen(!open)} className="text-xs font-medium text-primary-dark hover:underline">
              {open ? "Hide names" : "Choose by name"}
            </button>
          </>
        )}
        <span className={`text-xs ${names.length ? "text-text-secondary" : "font-medium text-amber-700"}`}>
          {all
            ? "Whole team"
            : names.length
              ? `${names.length} staff: ${names.slice(0, 4).join(", ")}${names.length > 4 && !readOnly ? ` and ${names.length - 4} more` : names.length > 4 ? `, ${names.slice(4).join(", ")}` : ""}`
              : "Nobody ticked yet"}
        </span>
      </div>
      {open && !readOnly && (
        <div className="mt-2">
          {members.length > 8 && (
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Find a name or staff no."
              className="mb-2 w-full max-w-xs rounded-lg border border-border bg-surface px-2.5 py-1.5 text-sm"
            />
          )}
          <div className="grid max-h-56 gap-x-4 gap-y-1 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((m) => (
              <label key={m.id} className="flex items-center gap-2 text-sm text-text-secondary">
                <input
                  type="checkbox"
                  checked={chosen.has(m.id)}
                  onChange={(e) => onChange(e.target.checked ? [...value, m.id] : value.filter((i) => i !== m.id))}
                  className="accent-primary-dark"
                />
                <span className="truncate">
                  {m.staffName} <span className="text-text-muted">({m.staffNo})</span>
                </span>
              </label>
            ))}
            {shown.length === 0 && <p className="text-xs text-text-muted">No staff match.</p>}
          </div>
        </div>
      )}
    </div>
  );
}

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
  members,
  onChange,
}: {
  options: string[] | TnaOptionGroup[];
  rows: TnaRowState[];
  readOnly: boolean;
  members?: TeamMember[];
  onChange: (rows: TnaRowState[]) => void;
}) {
  const max = members ? 10 : TNA_MAX_TASKS_PER_SECTION;

  function updateRow(idx: number, patch: Partial<TnaRowState>) {
    onChange(rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }

  function addRow() {
    if (rows.length >= max) {
      alert(`You can add up to ${max} tasks in a section.`);
      return;
    }
    const last = rows[rows.length - 1];
    if (last && (!last.problem.trim() || !last.training)) {
      alert("Please complete previous task details!");
      return;
    }
    onChange([...rows, emptyRow()]);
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
                  {members && (
                    <tr className="border-t-0!">
                      <td />
                      <td colSpan={readOnly ? 7 : 8} className="px-3 pb-3">
                        <StaffPicker
                          members={members}
                          value={row.staffIds}
                          readOnly={readOnly}
                          onChange={(staffIds) => updateRow(idx, { staffIds })}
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
      {!readOnly && (
        <button
          type="button"
          onClick={addRow}
          className="flex items-center gap-1 text-xs font-medium text-primary-dark hover:text-primary"
        >
          <Plus size={13} /> Add Task
        </button>
      )}
    </div>
  );
}

/**
 * The TNA form: a person's own, or a department's Team TNA (with `members`, each row asks who needs it).
 * `mode` "key" sends it for approval; "review" is for the approver: approve with changes, or send back.
 */
export function TnaForm({
  action,
  initial,
  readOnly,
  mode = "key",
  submitLabel,
  confirmText,
  canSendBack = false,
  doneHref,
  trainingOptions,
  members,
}: {
  action?: (formData: FormData) => Promise<SaveResult>;
  initial: TnaFormState;
  readOnly: boolean;
  mode?: "key" | "review";
  submitLabel: string;
  confirmText?: string;
  /** Review: there is something to send back (also reopens an approved one). */
  canSendBack?: boolean;
  /** Where to go after saving. */
  doneHref?: string;
  trainingOptions: Record<TnaSectionKey, string[] | TnaOptionGroup[]>;
  members?: TeamMember[];
}) {
  const [state, setState] = useState<TnaFormState>(initial);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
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
            ...(members ? { staffIds: row.staffIds } : {}),
          })),
      ),
    );
  }

  async function send(kind: "approve" | "return") {
    setError(null);
    setSaved(false);
    const rows = TNA_SECTIONS.flatMap((s) => state[s.key]).filter((r) => !isBlankRow(r));
    if (kind === "return" && !note.trim()) return setError("Write a note saying what needs to change.");
    if (kind === "approve" && !rows.length) return setError("Add at least one training need first.");
    const unticked = members && rows.find((r) => !r.staffIds.length);
    if (kind === "approve" && unticked) return setError(`Tick who needs this training: ${unticked.training || "the new task"}.`);
    const text = kind === "return" ? "Send it back with your note?" : (confirmText ?? `${submitLabel}?`);
    if (!(await confirm(text))) return;
    const fd = new FormData();
    fd.set("payload", payload());
    fd.set("action", kind);
    fd.set("note", note);
    start(async () => {
      const r = await action?.(fd);
      if (r && "actionError" in r) return setError(r.actionError);
      setNote("");
      setSaved(true);
      if (doneHref) router.push(doneHref);
      else router.refresh();
    });
  }

  return (
    <form
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        void send("approve");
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
            members={members}
            onChange={(rows) => setState((prev) => ({ ...prev, [s.key]: rows }))}
          />
        </div>
      ))}

      {(!readOnly || canSendBack || error) && (
        <div className="space-y-3">
          {mode === "review" && canSendBack && (
            <label className="block max-w-xl">
              <span className="mb-1 block text-xs font-medium text-text-secondary">Note (needed when sending back)</span>
              <textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="What needs to change?"
                className="w-full rounded-xl border border-border px-2.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </label>
          )}
          {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
          {saved && !error && !pending && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved.</p>}
          <div data-tour="form-submit" className="flex w-fit flex-wrap gap-2">
            {!readOnly && (
              <button
                type="submit"
                disabled={pending}
                className="rounded-xl bg-primary-dark hover:bg-primary disabled:opacity-60 text-white text-sm font-medium px-5 py-2.5 transition-colors"
              >
                {pending ? "Saving..." : submitLabel}
              </button>
            )}
            {mode === "review" && canSendBack && (
              <button
                type="button"
                disabled={pending}
                onClick={() => void send("return")}
                className="rounded-xl border border-border text-sm font-medium px-5 py-2.5 text-text-secondary hover:bg-gray-50 disabled:opacity-60"
              >
                {readOnly ? "Reopen and send back" : "Send back"}
              </button>
            )}
          </div>
        </div>
      )}
    </form>
  );
}
