"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { format } from "date-fns";
import { TNA_STATUS_LABELS } from "@/lib/labels";
import {
  TNA_SECTION_SHORT_LABELS,
  TNA_TRAINING_TYPE_LABELS,
  TNA_SKILL_LEVELS,
  type TnaSectionKey,
} from "@/lib/tna-options";
import type { TnaListRow } from "@/components/training/TnaParts";

function skillLevelLabel(value: number) {
  return TNA_SKILL_LEVELS.find((l) => l.value === value)?.label ?? String(value);
}

/** One training need of a department. */
export interface TnaReportItem {
  department: string;
  keyedBy: string | null;
  status: string;
  submittedAt: Date | null;
  people: number;
  names: string;
  section: string;
  problemStatement: string;
  training: string;
  currentSkill: number;
  targetSkill: number;
  trainingType: string;
  monthApply: string;
}

const SUMMARY_COLUMNS: { header: string; width: number }[] = [
  { header: "No", width: 6 },
  { header: "Department", width: 34 },
  { header: "Staff", width: 10 },
  { header: "HOD", width: 32 },
  { header: "Status", width: 18 },
  { header: "Training Needs", width: 14 },
  { header: "Keyed In By", width: 32 },
  { header: "Submitted Date", width: 16 },
];

const DETAIL_COLUMNS: { header: string; width: number }[] = [
  { header: "No", width: 6 },
  { header: "Year", width: 8 },
  { header: "Department", width: 30 },
  { header: "Keyed In By", width: 28 },
  { header: "TNA Status", width: 16 },
  { header: "Submitted Date", width: 16 },
  { header: "Section", width: 22 },
  { header: "Problem Statement", width: 34 },
  { header: "Training Title", width: 30 },
  { header: "No. of Staff", width: 12 },
  { header: "Who Needs It", width: 44 },
  { header: "Current Skill Level", width: 26 },
  { header: "Target Skill Level", width: 26 },
  { header: "Skills Gap", width: 12 },
  { header: "Training Type", width: 20 },
  { header: "Estimated Month", width: 15 },
];

const day = (d: Date | null) => (d ? format(new Date(d), "dd/MM/yyyy") : "—");

export function DownloadTnaReportButton({
  year,
  rows,
  items,
}: {
  year: number;
  rows: TnaListRow[];
  items: TnaReportItem[];
}) {
  const [downloading, setDownloading] = useState(false);

  async function handleDownload() {
    setDownloading(true);
    try {
      const ExcelJS = (await import("exceljs")).default;
      const workbook = new ExcelJS.Workbook();

      const summarySheet = workbook.addWorksheet("TNA List");
      summarySheet.columns = SUMMARY_COLUMNS.map((c) => ({ header: c.header, width: c.width }));
      summarySheet.getRow(1).font = { bold: true };
      rows.forEach((r, i) => {
        summarySheet.addRow([
          i + 1,
          r.department,
          r.staffCount,
          r.hod?.staffName ?? "No HOD",
          TNA_STATUS_LABELS[r.status] ?? r.status,
          r.items,
          r.keyedBy ?? "—",
          day(r.submittedAt),
        ]);
      });
      summarySheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: SUMMARY_COLUMNS.length } };

      const detailSheet = workbook.addWorksheet("Training Needs Detail");
      detailSheet.columns = DETAIL_COLUMNS.map((c) => ({ header: c.header, width: c.width }));
      detailSheet.getRow(1).font = { bold: true };
      items.forEach((r, i) => {
        detailSheet.addRow([
          i + 1,
          year,
          r.department,
          r.keyedBy ?? "—",
          TNA_STATUS_LABELS[r.status] ?? r.status,
          day(r.submittedAt),
          TNA_SECTION_SHORT_LABELS[r.section as TnaSectionKey] ?? r.section,
          r.problemStatement,
          r.training,
          r.people || "—",
          r.names || "—",
          skillLevelLabel(r.currentSkill),
          skillLevelLabel(r.targetSkill),
          r.targetSkill - r.currentSkill,
          TNA_TRAINING_TYPE_LABELS[r.trainingType] ?? r.trainingType,
          r.monthApply,
        ]);
        detailSheet.getRow(i + 2).alignment = { wrapText: true, vertical: "top" };
      });
      detailSheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: DETAIL_COLUMNS.length } };

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `tna-report-${year}-${format(new Date(), "yyyyMMdd")}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleDownload}
      disabled={downloading}
      className="flex items-center gap-1.5 rounded-xl border border-border bg-surface text-sm font-medium px-4 py-2 text-text-secondary hover:bg-gray-50 disabled:opacity-60 transition-colors"
    >
      <Download size={16} /> {downloading ? "Preparing..." : "Download Report"}
    </button>
  );
}
