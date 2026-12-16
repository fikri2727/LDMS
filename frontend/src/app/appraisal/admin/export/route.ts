import { proxyFile } from "@/lib/api";

/** HR: every appraisal and all peer feedback as one Excel file (two sheets), or the probation appraisals. */
export async function GET(req: Request) {
  const search = new URL(req.url).searchParams;
  const year = Number(search.get("year"));
  return proxyFile(`/api/appraisal/admin/export${search.get("kind") === "probation" ? "?kind=probation" : year ? `?year=${year}` : ""}`);
}
