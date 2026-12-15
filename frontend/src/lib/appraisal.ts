/**
 * Performance Appraisal rules for the browser: the live score and "still to do" list while typing.
 * The backend (app/services/appraisal.py) has the same rules and enforces them on every save and step.
 * Scoring matches "Blank - New Appraisal 2026_v1.1.xlsx".
 */

export const GOAL_POINTS: Record<string, number> = { EX: 100, ON: 75, PA: 55, BE: 25 };
export const GOAL_LABELS: Record<string, string> = {
  EX: "Exceeds Target",
  ON: "On Target",
  PA: "Partially On Target",
  BE: "Below Target",
};
export const BEHAV_POINTS: Record<string, number> = { S: 100, D: 0 };
export const BEHAV_LABELS: Record<string, string> = { S: "Strength", D: "Development Area" };
export const RATINGS = [
  { n: 5, label: "Exceptional", min: 90, range: "90.00 – 100.00" },
  { n: 4, label: "High Performer", min: 70, range: "70.00 – 89.99" },
  { n: 3, label: "Performer", min: 50, range: "50.00 – 69.99" },
  { n: 2, label: "Average", min: 30, range: "30.00 – 49.99" },
  { n: 1, label: "Below Average", min: 0, range: "0.00 – 29.99" },
];
export const RATING_COLORS: Record<number, string> = {
  5: "#0f766e",
  4: "#16a34a",
  3: "#2563eb",
  2: "#d97706",
  1: "#dc2626",
};
export const GOAL_COUNT = 5;
export const DEV_GOAL_MAX = 5;
export const BEHAVIOURS = [
  {
    name: "Integrity & Accountability",
    desc: "Acts ethically; honors commitments; takes ownership of outcomes; maintains confidentiality; admits and learns from mistakes.",
  },
  {
    name: "Communication & Collaboration",
    desc: "Able to accurately scope out length & difficulty of tasks and projects; sets goals & objectives; develops schedules; anticipates and adjusts for problems or roadblocks.",
  },
  {
    name: "Problem-Solving & Decision-Making",
    desc: "Ability to put plans into action and accepts new challenges without fear; seizes opportunities to do things better and faster.",
  },
  {
    name: "Adaptability & Continuous Improvement",
    desc: "Reliability in following through assignments and tasks completion.",
  },
  { name: "Work Quality & Customer Focus", desc: "Output standards, timeliness, service mindset, reliability." },
];
export const STEPS = ["Appraisee fills in", "Appraiser reviews", "Head of Division discusses and approves"];
/** Probation appraisal: the same form, but it ends when the supervisor or Head of Division approves. */
export const PROBATION_STEPS = ["Staff member fills in", "Supervisor or Head of Division approves"];
/** Link to someone's appraisal (or its report), yearly or probation. */
export const appraisalHref = (no: string, probation?: boolean, report?: boolean) =>
  `/appraisal/${no}${report ? "/report" : ""}${probation ? "?kind=probation" : ""}`;
export const STATUS_LABEL: Record<string, string> = {
  none: "Not started",
  draft: "With appraisee",
  appraiser: "With appraiser",
  hod: "With Head of Division",
  done: "Completed",
};
export const STATUS_TONE: Record<string, string> = {
  none: "bg-gray-100 text-text-muted",
  draft: "bg-amber-50 text-amber-700",
  appraiser: "bg-sky-50 text-sky-700",
  hod: "bg-indigo-50 text-indigo-700",
  done: "bg-emerald-50 text-emerald-700",
};
export const STATUS_COLOR: Record<string, string> = {
  done: "#10b981",
  hod: "#6366f1",
  appraiser: "#0ea5e9",
  draft: "#f59e0b",
  none: "#d1d5db",
};

export interface Goal {
  goal: string;
  objective: string;
  result: string;
  weight: number | null;
  eval: string | null;
  selfEval?: string | null;
  selfWeight?: number | null;
  apprEval?: string | null;
  apprWeight?: number | null;
}
export interface DevGoal {
  goal: string;
  objective: string;
  result: string;
  eval: string | null;
  selfEval?: string | null;
}
export interface Behav {
  rating: string | null;
  goals: string;
  self?: string | null;
  appr?: string | null;
}
export interface AppraisalData {
  goals: Goal[];
  devGoals: DevGoal[];
  behav: Behav[];
  next: { h1: string; h2: string };
  dev: { summary: string; plans: string };
  comments: { appraiser: string; appraisee: string };
  dates: { planning: string; review: string };
}

export interface Score {
  weightTotal: number;
  weightOk: boolean;
  goalsScore: number;
  goalsPart: number;
  behavCount: number;
  behavComplete: boolean;
  behavScore: number;
  behavUsed: number;
  behavPart: number;
  total: number;
  rating: (typeof RATINGS)[number];
  goalCount: number;
  unrated: number;
}

/** Excel ROUNDUP for positive numbers; toFixed strips float noise like 82.59999999999999. */
export function roundUp(x: number, digits: number) {
  const f = Math.pow(10, digits);
  return Math.ceil(Number((x * f).toFixed(9))) / f;
}

export function ratingFor(score: number) {
  return RATINGS.find((r) => score >= r.min) ?? RATINGS[RATINGS.length - 1];
}

export function computeScore(goals: { weight: number | null; eval: string | null }[], behaviours: (string | null)[]): Score {
  const w = (g: { weight: number | null }) => Number(g.weight) || 0;
  const weightTotal = goals.reduce((s, g) => s + w(g), 0);
  const weightOk = Math.abs(weightTotal - 100) < 1e-9;
  const goalsScore = goals.reduce((s, g) => s + (w(g) / 100) * (GOAL_POINTS[g.eval ?? ""] || 0), 0);
  const goalsPart = (goalsScore / 100) * 60;
  const behavCount = behaviours.filter((b) => b === "S" || b === "D").length;
  const behavComplete = behavCount === 5;
  const behavScore = roundUp(behaviours.reduce((s, b) => s + (BEHAV_POINTS[b ?? ""] || 0), 0) / 5, 3);
  const behavUsed = behavComplete ? behavScore : 0;
  const behavPart = (behavUsed / 100) * 40;
  const total = roundUp(goalsPart + behavPart, 2);
  const weighted = goals.filter((g) => w(g) > 0);
  return {
    weightTotal,
    weightOk,
    goalsScore,
    goalsPart,
    behavCount,
    behavComplete,
    behavScore,
    behavUsed,
    behavPart,
    total,
    rating: ratingFor(total),
    goalCount: weighted.length,
    unrated: weighted.filter((g) => !GOAL_POINTS[g.eval ?? ""]).length,
  };
}

export const scoreOf = (d: AppraisalData) => computeScore(d.goals, d.behav.map((b) => b.rating));

export const fmt = (n: number, d = 2) => Number(n).toFixed(d);
const trimNum = (n: number) => `${+n.toFixed(2)}`;

/** What must be complete before a step (same messages as the backend). */
export function actionChecks(action: string, d: AppraisalData, managersChosen: number, minManagers = 2): string[] {
  const r = scoreOf(d);
  const titled = d.goals.filter((g) => g.goal.trim()).length;
  const weightedUntitled = d.goals.some((g) => Number(g.weight) > 0 && !g.goal.trim());
  const wt = trimNum(r.weightTotal);
  let out: (string | false)[] = [];
  if (action === "submit")
    out = [
      titled < 3 && `Write at least 3 performance goals (you have ${titled}).`,
      d.goals.some((g) => g.goal.trim() && !g.objective.trim()) && "Every goal needs an objective.",
      !r.weightOk && `Goal weights must total 100% (now ${wt}%).`,
      r.unrated > 0 && `Evaluate every weighted goal (${r.unrated} still to evaluate).`,
      weightedUntitled && "Every weighted goal needs a goal title.",
      !r.behavComplete && `Rate all 5 behaviours in Part II (${5 - r.behavCount} still to rate).`,
      managersChosen < minManagers &&
        `Choose at least ${minManagers} managers for peer feedback (you have ${managersChosen}).`,
    ];
  else if (action === "toHod")
    out = [
      !r.weightOk && `Goal weights must total 100% (now ${wt}%).`,
      r.goalCount < 3 && "Give at least 3 goals a weight.",
      r.unrated > 0 && `Evaluate every weighted goal (${r.unrated} still to evaluate).`,
      weightedUntitled && "Every weighted goal needs a goal title.",
      !r.behavComplete && `Rate all 5 behaviours (${5 - r.behavCount} still to rate).`,
      !(d.dev.summary.trim() || d.dev.plans.trim()) && "Write the development plans in Part V.",
    ];
  else if (action === "approve")
    out = [
      !r.weightOk && `Goal weights must total 100% (now ${wt}%).`,
      r.goalCount < 3 && "At least 3 goals need a weight.",
      r.unrated > 0 && `Evaluate every weighted goal (${r.unrated} still to evaluate).`,
      !r.behavComplete && `Rate all 5 behaviours (${5 - r.behavCount} still to rate).`,
    ];
  else if (action === "approveProbation")
    out = actionChecks("toHod", d, managersChosen, minManagers);
  return out.filter((m): m is string => !!m);
}

export const ACTION_LABEL: Record<string, string> = {
  submit: "Send to appraiser",
  toHod: "Send to Head of Division",
  backToAppraisee: "Send back to appraisee",
  approve: "Approve",
  approveProbation: "Approve",
  hodBack: "Send back to appraiser",
};
export const PRIMARY_ACTIONS = new Set(["submit", "toHod", "approve", "approveProbation"]);

export const PEER_QS = [
  { id: "q1", short: "Collaborates", text: "This person collaborates effectively with others in order to achieve together." },
  { id: "q2", short: "Dares to disrupt", text: "This person dares to disrupt, challenges the status quo, and acts upon innovative ideas." },
  { id: "q3", short: "Different perspectives", text: "This person's actions and decisions embrace different perspectives." },
  { id: "q4", short: "Acts like an owner", text: "This person takes responsibility and acts like an owner in everything they do." },
  { id: "q5", short: "Individual results", text: "Based on your interactions, how would you evaluate this person's individual results?" },
  {
    id: "q6",
    short: "Start / stop / continue",
    text: "In addition to your responses above, what specific actions do you recommend this person start, stop and continue?",
  },
];
export const ANSWER_LABEL: Record<string, string> = {
  often: "Often",
  almost: "Almost Always",
  below: "Below Expectations",
  meet: "Meet Expectations",
  exceed: "Exceed Expectations",
};

export const fmtDate = (v: string | Date | null | undefined) =>
  v ? new Date(v).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";

/** "001A - FINANCE & ACCOUNTS" -> ["001A", "FINANCE & ACCOUNTS"] */
export function deptSplit(dept: string): [string, string] {
  const i = dept.indexOf(" - ");
  return i > 0 ? [dept.slice(0, i), dept.slice(i + 3)] : ["", dept];
}
