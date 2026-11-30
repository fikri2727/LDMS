"use client";

import { useMemo, useState } from "react";
import { BellRing, Copy, Download, Mail, X } from "lucide-react";
import { differenceInCalendarDays, format } from "date-fns";

export interface HodReminderRow {
  id: number;
  staffName: string;
  staffNo: string;
  trainingTitle: string;
  periodStart: string;
  periodEnd: string;
  hodName?: string;
  hodNo: string | null;
  hodEmail: string | null;
}

interface HodGroup {
  key: string;
  name: string;
  no: string | null;
  email: string | null;
  rows: HodReminderRow[];
}

const fmt = (iso: string) => format(new Date(iso), "d MMM yyyy");

function overdue(iso: string) {
  const d = differenceInCalendarDays(new Date(), new Date(iso));
  return d > 0 ? `${d} day${d === 1 ? "" : "s"} overdue` : "Due";
}

function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function subject(g: HodGroup) {
  return `Reminder: ${g.rows.length} PME evaluation${g.rows.length === 1 ? "" : "s"} waiting for you in LDMS`;
}

function link() {
  return `${window.location.origin}/training/pme`;
}

function plainEmail(g: HodGroup) {
  const lines = g.rows.map(
    (r, i) =>
      `${i + 1}. ${r.staffName} (${r.staffNo}) - ${r.trainingTitle} - period ends ${fmt(r.periodEnd)} (${overdue(r.periodEnd)})`,
  );
  return [
    `Dear ${g.name},`,
    "",
    `This is a friendly reminder that the following PME (Performance Monitoring Evaluation) ${g.rows.length === 1 ? "is" : "are"} due and waiting for your evaluation in LDMS:`,
    "",
    ...lines,
    "",
    `Please log in to LDMS > Training Records > PME to complete ${g.rows.length === 1 ? "it" : "them"}:`,
    link(),
    "",
    "Thank you.",
  ].join("\n");
}

function htmlEmail(g: HodGroup) {
  const cell = 'style="border:1px solid #d1d5db;padding:6px 10px;font-size:13px"';
  const head = 'style="border:1px solid #d1d5db;padding:6px 10px;font-size:13px;background:#f3f4f6;text-align:left"';
  const rows = g.rows
    .map(
      (r, i) =>
        `<tr><td ${cell}>${i + 1}</td><td ${cell}>${escapeHtml(r.staffName)}</td><td ${cell}>${escapeHtml(r.staffNo)}</td>` +
        `<td ${cell}>${escapeHtml(r.trainingTitle)}</td><td ${cell}>${fmt(r.periodEnd)}</td>` +
        `<td ${cell} style="color:#b91c1c">${overdue(r.periodEnd)}</td></tr>`,
    )
    .join("");
  return (
    `<div style="font-family:Arial,sans-serif;font-size:14px">` +
    `<p>Dear ${escapeHtml(g.name)},</p>` +
    `<p>This is a friendly reminder that the following PME (Performance Monitoring Evaluation) ${g.rows.length === 1 ? "is" : "are"} due and waiting for your evaluation in LDMS:</p>` +
    `<table style="border-collapse:collapse"><tr><th ${head}>No.</th><th ${head}>Staff</th><th ${head}>Staff No.</th>` +
    `<th ${head}>Training</th><th ${head}>Period End</th><th ${head}>Status</th></tr>${rows}</table>` +
    `<p>Please log in to LDMS &gt; Training Records &gt; PME to complete ${g.rows.length === 1 ? "it" : "them"}: ` +
    `<a href="${link()}">${link()}</a></p><p>Thank you.</p></div>`
  );
}

async function copyRich(html: string, text: string) {
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        "text/html": new Blob([html], { type: "text/html" }),
        "text/plain": new Blob([text], { type: "text/plain" }),
      }),
    ]);
  } catch {
    await navigator.clipboard.writeText(text);
  }
}

/** Admin: remind HODs about due PMEs. One ready-made email per HOD, plus an Excel list by HOD. */
export function HodReminder({ rows }: { rows: HodReminderRow[] }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const groups = useMemo(() => {
    const map = new Map<string, HodGroup>();
    for (const r of rows) {
      const key = r.hodNo ?? "none";
      if (!map.has(key))
        map.set(key, { key, name: r.hodName ?? "No HOD / supervisor set", no: r.hodNo, email: r.hodEmail, rows: [] });
      map.get(key)!.rows.push(r);
    }
    return [...map.values()].sort((a, b) => b.rows.length - a.rows.length || a.name.localeCompare(b.name));
  }, [rows]);

  if (rows.length === 0) return null;

  async function copy(g: HodGroup) {
    await copyRich(htmlEmail(g), plainEmail(g));
    setNote(`Email for ${g.name} copied. Paste it (Ctrl+V) into a new email.`);
  }

  async function email(g: HodGroup) {
    // Copy the formatted table too: Outlook can't receive a table through a mailto link.
    await copyRich(htmlEmail(g), plainEmail(g));
    const to = g.email ?? "";
    let url = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject(g))}&body=${encodeURIComponent(plainEmail(g))}`;
    if (url.length > 1800) {
      url = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject(g))}`;
      setNote(`The list for ${g.name} is long, so it was copied instead. Press Ctrl+V in the email body.`);
    } else {
      setNote(`Email opened for ${g.name}. For a neater table, delete the text and press Ctrl+V (also copied).`);
    }
    window.location.href = url;
  }

  async function download() {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("PME waiting on HOD");
    ws.columns = [
      { header: "HOD / Supervisor", key: "hod", width: 32 },
      { header: "HOD Staff No.", key: "hodNo", width: 14 },
      { header: "HOD Email", key: "hodEmail", width: 32 },
      { header: "Staff", key: "staff", width: 32 },
      { header: "Staff No.", key: "staffNo", width: 12 },
      { header: "Training Title", key: "training", width: 50 },
      { header: "Period Start", key: "start", width: 14 },
      { header: "Period End", key: "end", width: 14 },
      { header: "Status", key: "status", width: 18 },
    ];
    ws.getRow(1).font = { bold: true };
    for (const g of groups)
      for (const r of g.rows)
        ws.addRow({
          hod: g.name,
          hodNo: g.no ?? "",
          hodEmail: g.email ?? "",
          staff: r.staffName,
          staffNo: r.staffNo,
          training: r.trainingTitle,
          start: fmt(r.periodStart),
          end: fmt(r.periodEnd),
          status: overdue(r.periodEnd),
        });
    ws.autoFilter = { from: "A1", to: "I1" };
    ws.views = [{ state: "frozen", ySplit: 1 }];
    const buf = await wb.xlsx.writeBuffer();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    a.download = `PME waiting on HOD ${format(new Date(), "yyyy-MM-dd")}.xlsx`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const btn =
    "inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-text-secondary hover:bg-gray-50";

  return (
    <div className="mb-4">
      {!open ? (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary-dark hover:bg-primary text-white text-sm font-medium px-4 py-2 transition-colors"
          >
            <BellRing size={16} /> Remind HODs ({groups.length})
          </button>
          <button type="button" onClick={download} className={`${btn} text-sm px-4 py-2 rounded-xl`}>
            <Download size={16} /> Download list (Excel)
          </button>
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-surface p-4">
          <div className="flex items-start justify-between gap-3 mb-3">
            <div>
              <h4 className="text-sm font-semibold text-text-primary">Remind HODs</h4>
              <p className="text-xs text-text-muted">
                {groups.length} HOD(s) with {rows.length} due PME(s). <b>Email</b> opens Outlook with the list;{" "}
                <b>Copy</b> copies the email with a table to paste anywhere (Outlook, Teams, WhatsApp).
              </p>
            </div>
            <div className="flex gap-2 shrink-0">
              <button type="button" onClick={download} className={btn}>
                <Download size={14} /> Excel
              </button>
              <button type="button" onClick={() => setOpen(false)} className={btn} aria-label="Close">
                <X size={14} />
              </button>
            </div>
          </div>

          {note && <p className="text-xs text-primary-dark bg-primary/10 rounded-lg px-3 py-2 mb-3">{note}</p>}

          <div className="max-h-96 overflow-y-auto rounded-xl border border-border divide-y divide-border">
            {groups.map((g) => (
              <div key={g.key} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-text-primary">
                    {g.name} {g.no && <span className="text-text-muted font-normal">({g.no})</span>}
                  </p>
                  <p className="text-xs text-text-muted truncate">
                    {g.email ?? <span className="text-amber-700">No email in LDMS: copy and send it yourself</span>}
                  </p>
                </div>
                <span className="rounded-full bg-rose-50 text-rose-600 text-xs font-medium px-2 py-0.5">
                  {g.rows.length} due
                </span>
                <div className="flex gap-2">
                  <button type="button" onClick={() => copy(g)} className={btn}>
                    <Copy size={14} /> Copy
                  </button>
                  <button
                    type="button"
                    onClick={() => email(g)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-primary-dark hover:bg-primary px-2.5 py-1.5 text-xs font-medium text-white"
                  >
                    <Mail size={14} /> Email
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
