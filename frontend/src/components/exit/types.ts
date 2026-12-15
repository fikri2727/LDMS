export interface Option {
  key: string;
  label: string;
}

export interface ExitSpec {
  categories: string[];
  reasons: Option[];
  questions: Option[];
  ratingItems: Option[];
  ratings: string[];
  durations: string[];
}

export interface ExitHeader {
  name: string;
  staffNo: string;
  position: string;
  department: string;
  supervisor: string;
  startDate: string;
  endDate: string;
}

export interface ExitAnswers {
  category?: string;
  reasons?: string[];
  othersText?: string;
  plans?: string;
  likedMost?: string;
  likedLeast?: string;
  recommend?: string;
  reapply?: string;
  ratings?: Record<string, string>;
  comments?: string;
  submittedByNo?: string;
}

export interface ExitModel {
  id: number;
  status: "draft" | "submitted";
  statusLabel: string;
  header: ExitHeader;
  duration: string;
  answers: ExitAnswers;
  submittedAt: Date | null;
  updatedAt: Date;
  access: "hr" | "owner" | "hod";
  /** After the last day of a submitted interview the person is marked Resigned (LDMS + HR Master). */
  resign: { endDate: string; applied: string; admin: boolean };
  canEdit: boolean;
  isHr: boolean;
  spec: ExitSpec;
  hrNotes?: string;
  startedBy?: string | null;
}

export interface ExitRow {
  id: number;
  name: string;
  staffNo: string;
  position: string;
  department: string;
  endDate: string;
  status: "draft" | "submitted";
  statusLabel: string;
  category: string;
  reasons: string[];
  ratings: Record<string, string>;
  submittedAt: Date | null;
  createdAt: Date;
}
