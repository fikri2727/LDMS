export type TnaSectionKey = "ESG" | "SELF" | "LEAD" | "DATA" | "FUNCTIONAL" | "BUSINESS" | "SPECIAL";

export const TNA_SECTIONS: { key: TnaSectionKey; label: string }[] = [
  { key: "ESG", label: "a. ESG (Environment-Social-Governance)" },
  { key: "SELF", label: "b. Soft Skills (Based on individual development competencies i.e, communication)" },
  {
    key: "LEAD",
    label:
      "c. Leadership Awareness (This area will inculcate the nurturing aspect of the talent hence inspiring others towards achieving excellence)",
  },
  { key: "DATA", label: "d. Data Driven" },
  {
    key: "FUNCTIONAL",
    label:
      "e. Functional Awareness (Based on job requirement in terms of knowledge and skills required to perform the duties; technical skills or knowledge) - Critical Priorities & Future Growth",
  },
  {
    key: "BUSINESS",
    label: "f. Digital Transformation & Innovation (Based on company digital objective and expansion requirement for future growth)",
  },
  { key: "SPECIAL", label: "g. Special Project (Short term project either functional or cross - functional)" },
];

export interface TnaOptionGroup {
  group: string;
  options: string[];
}

export interface TnaTrainingOptionRow {
  section: TnaSectionKey;
  groupName: string | null;
  label: string;
  order: number;
}

/**
 * Builds the section -> training-course dropdown shape (flat list, or grouped
 * into optgroups) from the admin-managed TnaTrainingOption rows in the DB.
 */
export function buildTrainingOptionsMap(
  rows: TnaTrainingOptionRow[]
): Record<TnaSectionKey, string[] | TnaOptionGroup[]> {
  const bySection = new Map<TnaSectionKey, TnaTrainingOptionRow[]>();
  for (const s of TNA_SECTIONS) bySection.set(s.key, []);
  for (const r of rows) bySection.get(r.section)?.push(r);

  const result = {} as Record<TnaSectionKey, string[] | TnaOptionGroup[]>;
  for (const s of TNA_SECTIONS) {
    const items = [...(bySection.get(s.key) ?? [])].sort((a, b) => a.order - b.order);
    const hasGroups = items.some((i) => i.groupName);
    if (!hasGroups) {
      result[s.key] = items.map((i) => i.label);
    } else {
      const groups: TnaOptionGroup[] = [];
      const byGroup = new Map<string, string[]>();
      for (const i of items) {
        const g = i.groupName ?? "OTHER";
        if (!byGroup.has(g)) {
          byGroup.set(g, []);
          groups.push({ group: g, options: byGroup.get(g)! });
        }
        byGroup.get(g)!.push(i.label);
      }
      result[s.key] = groups;
    }
  }
  return result;
}

const OTHER_PROJECT = "OTHER SPECIAL PROJECT (SELF-PROPOSED)";

/** Choices that open a "Please specify" box next to the list. */
export const needsDetail = (training: string) => training === "OTHERS" || training === OTHER_PROJECT;

/** How a choice is shown in the list. */
export const trainingLabel = (training: string) => (training === "OTHERS" ? "OTHERS – PLEASE SPECIFY" : training);

/** What is saved: the typed name for "Others"; the project name after its label for a self-proposed project. */
export const trainingToSave = (training: string, detail: string) =>
  training === "OTHERS" ? detail : needsDetail(training) ? `${training}: ${detail}` : training;

export function isGrouped(options: string[] | TnaOptionGroup[]): options is TnaOptionGroup[] {
  return options.length > 0 && typeof options[0] === "object";
}

export const TNA_SKILL_LEVELS: { value: number; label: string; description: string }[] = [
  { value: 1, label: "1 - Fundamental Awareness", description: "Basic knowledge" },
  { value: 2, label: "2 - Novice", description: "Little experience or competence in the skill" },
  { value: 3, label: "3 - Intermediate", description: "Has some competence but remains below level required" },
  { value: 4, label: "4 - Proficient", description: "Competent and confident in the area" },
  { value: 5, label: "5 - Expert", description: "An expert in that skill" },
];

export const TNA_TRAINING_TYPE_LABELS: Record<string, string> = {
  OJT: "1 - On Job Training",
  COACHING: "2 - Coaching",
  EXTERNAL: "3 - External / In-house",
};

export const TNA_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** For each department (the backend checks it too: services/tna.py). */
export const TNA_MAX_PER_SECTION = 5;

export const TNA_SECTION_SHORT_LABELS: Record<TnaSectionKey, string> = {
  ESG: "ESG",
  SELF: "Soft Skill",
  LEAD: "Leadership Awareness",
  DATA: "Data Driven",
  FUNCTIONAL: "Functional Awareness",
  BUSINESS: "Digital Transformation",
  SPECIAL: "Special Project",
};

/** One colour each. The order keeps neighbouring slices easy to tell apart, also for colour-blind readers. */
export const TNA_SECTION_COLORS: Record<TnaSectionKey, string> = {
  ESG: "#2A78D6",
  SELF: "#EB6834",
  LEAD: "#1BAF7A",
  DATA: "#EDA100",
  FUNCTIONAL: "#E87BA4",
  BUSINESS: "#008300",
  SPECIAL: "#4A3AA7",
};

export const TNA_TRAINING_TYPE_SHORT_LABELS: Record<string, string> = {
  EXTERNAL: "External/In-House",
  COACHING: "Coaching",
  OJT: "On Job Training",
};

/** Same colour order as the sections. */
export const TNA_TRAINING_TYPE_COLORS: Record<string, string> = {
  EXTERNAL: "#2A78D6",
  COACHING: "#EB6834",
  OJT: "#1BAF7A",
};

export interface TnaRowState {
  problem: string;
  training: string;
  trainingOther: string;
  target: number;
  current: number;
  type: string;
  month: string;
  /** Which departments it is for, when the form covers several. Empty = all of them. */
  departmentIds: number[];
  /** User ids of who needs this training (optional). */
  staffIds: number[];
}

export type TnaFormState = Record<TnaSectionKey, TnaRowState[]>;

export function emptyTnaFormState(): TnaFormState {
  const state = {} as TnaFormState;
  for (const s of TNA_SECTIONS) state[s.key] = [];
  return state;
}

export function defaultTnaRow(): TnaRowState {
  return { problem: "", training: "", trainingOther: "", target: 3, current: 1, type: "OJT", month: "Jan", departmentIds: [], staffIds: [] };
}

/** A brand-new TNA (no submission yet) starts with one blank task row per section, matching the legacy form. */
export function defaultTnaFormState(): TnaFormState {
  const state = emptyTnaFormState();
  for (const s of TNA_SECTIONS) state[s.key] = [defaultTnaRow()];
  return state;
}

/** A row nobody touched: not required, and left out when saving. */
export const isBlankRow = (r: TnaRowState) => !r.problem.trim() && !r.training && !r.staffIds.length;

/** How many of these rows (one section) each department gets. With names ticked, a row is only for their departments. */
export function rowsPerDepartment(
  rows: TnaRowState[],
  departments: { id: number; name: string }[],
  members: { id: number; departmentId: number | null }[],
) {
  const deptOf = new Map(members.map((m) => [m.id, m.departmentId]));
  return departments.map((d) => ({
    ...d,
    count: rows.filter(
      (r) =>
        !isBlankRow(r) &&
        (!r.departmentIds.length || r.departmentIds.includes(d.id)) &&
        (!r.staffIds.length || r.staffIds.some((s) => deptOf.get(s) === d.id)),
    ).length,
  }));
}

/** One saved training need. */
export interface SavedTnaItem {
  section: TnaSectionKey;
  problemStatement: string;
  training: string;
  targetSkill: number;
  currentSkill: number;
  trainingType: string;
  monthApply: string;
  departmentIds: number[];
  staffIds: number[];
}

/** The form as saved; nothing saved yet = one blank row per section. */
export function tnaFormState(items: SavedTnaItem[] | null | undefined): TnaFormState {
  if (!items?.length) return defaultTnaFormState();
  const state = emptyTnaFormState();
  for (const i of items)
    state[i.section].push({
      problem: i.problemStatement,
      training: i.training,
      trainingOther: "",
      target: i.targetSkill,
      current: i.currentSkill,
      type: i.trainingType,
      month: i.monthApply,
      departmentIds: i.departmentIds,
      staffIds: i.staffIds,
    });
  return state;
}
