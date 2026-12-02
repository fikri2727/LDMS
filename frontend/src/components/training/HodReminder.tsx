"use client";

import { useMemo, useState } from "react";
import { BellRing, Copy, Download, Eye, Mail, X } from "lucide-react";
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

/** Opens LDMS sign-in with the HOD's Staff ID filled in, then goes straight to their PME list. */
function link(g: HodGroup) {
  const origin = window.location.origin;
  return g.no ? `${origin}/login?staff=${encodeURIComponent(g.no)}&next=/training/pme` : `${origin}/training/pme`;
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
    link(g),
    "",
    "Thank you.",
  ].join("\n");
}

function daysOver(iso: string) {
  return differenceInCalendarDays(new Date(), new Date(iso));
}

/**
 * Coloured text that survives pasting into Outlook. The new Outlook strips color/background from
 * <span> styles when pasting, but keeps the old <font color> tag and table-cell backgrounds.
 */
function ink(text: string, color: string, style = "") {
  return `<font color="${color}" style="color:${color};${style}">${text}</font>`;
}

/** Badge colours by how late it is: red 90+ days, orange 30+, amber 1+, green not yet overdue. */
function badge(iso: string) {
  const d = daysOver(iso);
  const [bg, fg] =
    d >= 90 ? ["#fee2e2", "#b91c1c"] : d >= 30 ? ["#ffedd5", "#c2410c"] : d > 0 ? ["#fef3c7", "#a16207"] : ["#d1fae5", "#047857"];
  // A one-cell table: the cell keeps its background when pasted, a <span> would lose it.
  return (
    `<table cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate"><tr>` +
    `<td bgcolor="${bg}" style="background-color:${bg};border-radius:12px;padding:3px 10px;white-space:nowrap;font-family:Segoe UI,Arial,sans-serif;font-size:12px;font-weight:bold">` +
    `${ink(`<b>${overdue(iso)}</b>`, fg)}</td></tr></table>`
  );
}

/** A designed email (inline styles and tables only, so Outlook keeps the layout when pasted). */
function htmlEmail(g: HodGroup) {
  const teal = "#1d8e72";
  const font = "font-family:Segoe UI,Arial,sans-serif";
  const n = g.rows.length;

  const byStaff = new Map<string, HodReminderRow[]>();
  for (const r of g.rows) {
    if (!byStaff.has(r.staffNo)) byStaff.set(r.staffNo, []);
    byStaff.get(r.staffNo)!.push(r);
  }
  const staff = [...byStaff.values()]
    .map((list) => [...list].sort((a, b) => a.periodEnd.localeCompare(b.periodEnd)))
    .sort((a, b) => a[0].periodEnd.localeCompare(b[0].periodEnd));
  const oldest = Math.max(...g.rows.map((r) => daysOver(r.periodEnd)));
  const oldestColor = oldest >= 90 ? "#b91c1c" : oldest >= 30 ? "#c2410c" : "#a16207";

  const th = `style="${font};font-size:11px;color:#6b7280;text-transform:uppercase;letter-spacing:.5px;text-align:left;padding:10px 12px;border-bottom:2px solid #e5e7eb"`;
  const td = `style="${font};font-size:13px;color:#374151;padding:10px 12px;border-bottom:1px solid #f1f5f9;vertical-align:top"`;
  let no = 0;
  const body = staff
    .map((list) => {
      const head =
        `<tr><td colspan="4" bgcolor="#f0fdf9" style="${font};background-color:#f0fdf9;padding:9px 12px;border-bottom:1px solid #d1fae5">` +
        `<b style="color:#111827;font-size:13px">${escapeHtml(list[0].staffName)}</b> ` +
        ink(`&middot; ${escapeHtml(list[0].staffNo)} &middot; ${list.length} training${list.length === 1 ? "" : "s"}`, "#6b7280", "font-size:12px") +
        `</td></tr>`;
      const rows = list
        .map(
          (r) =>
            `<tr><td ${td} width="28">${++no}</td><td ${td}>${escapeHtml(r.trainingTitle)}</td>` +
            `<td ${td} width="100" nowrap>${fmt(r.periodEnd)}</td><td ${td} width="130">${badge(r.periodEnd)}</td></tr>`,
        )
        .join("");
      return head + rows;
    })
    .join("");

  const stat = (value: string, label: string, color: string) =>
    `<td width="33%" style="padding:0 6px"><table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e5e7eb;border-radius:10px">` +
    `<tr><td style="${font};padding:12px 14px"><div style="font-size:22px;font-weight:bold">${ink(`<b>${value}</b>`, color)}</div>` +
    `<div style="font-size:12px">${ink(label, "#6b7280")}</div></td></tr></table></td>`;

  return (
    `<table width="640" cellpadding="0" cellspacing="0" style="${font};max-width:640px;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden;background:#ffffff">` +
    `<tr><td bgcolor="${teal}" style="background-color:${teal};padding:20px 24px">` +
    `<div style="${font};font-size:11px;letter-spacing:1.5px;font-weight:bold">${ink("TAMCO &middot; LEARNING &amp; DEVELOPMENT", "#ccfbf1")}</div>` +
    `<div style="${font};font-size:22px;font-weight:bold;margin-top:4px">${ink("<b>PME Evaluation Reminder</b>", "#ffffff")}</div>` +
    `<div style="${font};font-size:13px;margin-top:2px">${ink(`Performance Monitoring Evaluation &middot; ${format(new Date(), "d MMMM yyyy")}`, "#ccfbf1")}</div>` +
    `</td></tr>` +
    `<tr><td style="padding:22px 24px 6px 24px;${font};font-size:14px;color:#111827">` +
    `<p style="margin:0 0 10px 0">Dear <b>${escapeHtml(g.name)}</b>,</p>` +
    `<p style="margin:0;color:#374151;line-height:1.5">Your team members have completed their training, and their PME ${n === 1 ? "is" : "are"} now waiting for your evaluation in LDMS. ` +
    `It only takes a few minutes per staff, and it shows whether each training really improved their work.</p>` +
    `</td></tr>` +
    `<tr><td style="padding:16px 18px"><table width="100%" cellpadding="0" cellspacing="0"><tr>` +
    stat(String(n), "PME waiting for you", "#111827") +
    stat(String(staff.length), "staff involved", "#111827") +
    stat(oldest > 0 ? `${oldest} days` : "Due now", "oldest overdue", oldestColor) +
    `</tr></table></td></tr>` +
    `<tr><td style="padding:4px 24px 8px 24px"><table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">` +
    `<tr><th ${th}>No.</th><th ${th}>Training</th><th ${th}>Period End</th><th ${th}>Status</th></tr>${body}</table></td></tr>` +
    `<tr><td align="center" style="padding:18px 24px 8px 24px"><table cellpadding="0" cellspacing="0"><tr>` +
    `<td bgcolor="${teal}" style="background-color:${teal};border-radius:8px"><a href="${link(g)}" style="${font};display:inline-block;padding:12px 26px;color:#ffffff;font-size:14px;font-weight:bold;text-decoration:none">${ink("<b>Evaluate now in LDMS &rarr;</b>", "#ffffff")}</a></td>` +
    `</tr></table>` +
    `<div style="${font};font-size:12px;color:#6b7280;margin-top:8px">LDMS &rsaquo; Training Records &rsaquo; PME</div></td></tr>` +
    `<tr><td style="padding:16px 24px 22px 24px;${font};font-size:14px;color:#374151">Thank you for your support.</td></tr>` +
    `<tr><td bgcolor="#f9fafb" style="background-color:#f9fafb;border-top:1px solid #e5e7eb;padding:12px 24px;${font};font-size:11px;color:#9ca3af">` +
    `${ink("Status colours:", "#9ca3af")} ${ink("<b>red</b>", "#b91c1c")} ${ink("90+ days overdue &middot;", "#9ca3af")} ` +
    `${ink("<b>orange</b>", "#c2410c")} ${ink("30+ days &middot;", "#9ca3af")} ${ink("<b>amber</b>", "#a16207")} ` +
    `${ink("under 30 days. Prepared from TAMCO LDMS.", "#9ca3af")}</td></tr>` +
    `</table>`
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
  const [preview, setPreview] = useState<HodGroup | null>(null);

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
    // A mailto link can only carry plain text, so the designed email goes on the clipboard for Ctrl+V.
    await copyRich(htmlEmail(g), plainEmail(g));
    setNote(`Outlook is opening for ${g.name}. The designed email is copied: click in the email body and press Ctrl+V.`);
    window.location.href = `mailto:${encodeURIComponent(g.email ?? "")}?subject=${encodeURIComponent(subject(g))}`;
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
                {groups.length} HOD(s) with {rows.length} due PME(s). <b>Preview</b> shows the email.{" "}
                <b>Email</b> opens Outlook with the HOD and subject filled in, then press <b>Ctrl+V</b> in the body to
                paste the designed email. <b>Copy</b> copies it to paste anywhere (Outlook, Teams).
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
                  <button type="button" onClick={() => setPreview(g)} className={btn}>
                    <Eye size={14} /> Preview
                  </button>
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

      {preview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setPreview(null)}
          role="dialog"
          aria-modal="true"
          aria-label={`Email preview for ${preview.name}`}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-2xl bg-surface shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-text-muted">To: {preview.email ?? "(no email in LDMS)"}</p>
                <p className="text-sm font-semibold text-text-primary truncate">{subject(preview)}</p>
              </div>
              <button type="button" onClick={() => copy(preview)} className={btn}>
                <Copy size={14} /> Copy
              </button>
              <button
                type="button"
                onClick={() => email(preview)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary-dark hover:bg-primary px-2.5 py-1.5 text-xs font-medium text-white"
              >
                <Mail size={14} /> Email
              </button>
              <button type="button" onClick={() => setPreview(null)} className={btn} aria-label="Close preview">
                <X size={14} />
              </button>
            </div>
            {note && <p className="mx-4 mt-3 text-xs text-primary-dark bg-primary/10 rounded-lg px-3 py-2">{note}</p>}
            <iframe
              title="Email preview"
              srcDoc={`<body style="margin:0;padding:16px;background:#f3f4f6">${htmlEmail(preview)}</body>`}
              className="min-h-[60vh] w-full flex-1 rounded-b-2xl"
            />
          </div>
        </div>
      )}
    </div>
  );
}
