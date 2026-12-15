import { proxyFile } from "@/lib/api";

export async function GET() {
  return proxyFile("/api/exit/admin/export.xlsx");
}
