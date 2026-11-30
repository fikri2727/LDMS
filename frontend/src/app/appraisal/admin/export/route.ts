import { proxyFile } from "@/lib/api";

/** HR: every appraisal and all peer feedback as one Excel file (two sheets). */
export async function GET() {
  return proxyFile("/api/appraisal/admin/export");
}
