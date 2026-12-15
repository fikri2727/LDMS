import { proxyFile } from "@/lib/api";

/** HR: every appraisal and all peer feedback as one Excel file (two sheets), or the probation appraisals. */
export async function GET(req: Request) {
  const probation = new URL(req.url).searchParams.get("kind") === "probation";
  return proxyFile(`/api/appraisal/admin/export${probation ? "?kind=probation" : ""}`);
}
