import { redirect } from "next/navigation";
import { requireSession } from "@/lib/guard";
import { canManageMaster } from "@/lib/rbac";
import { api } from "@/lib/api";
import { AppraisalAdmin, type AdminModel } from "@/components/appraisal/AppraisalAdmin";

export default async function AppraisalAdminPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const session = await requireSession();
  if (!canManageMaster(session)) redirect("/appraisal");
  const kind = (await searchParams).kind === "probation" ? "probation" : "yearly";
  const model = await api.get<AdminModel>("/api/appraisal/admin", { kind }, { on403: "/appraisal" });
  return <AppraisalAdmin key={kind} model={model} />;
}
