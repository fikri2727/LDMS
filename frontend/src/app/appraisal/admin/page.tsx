import { redirect } from "next/navigation";
import { requireSession } from "@/lib/guard";
import { canManageMaster } from "@/lib/rbac";
import { api } from "@/lib/api";
import { AppraisalAdmin, type AdminModel } from "@/components/appraisal/AppraisalAdmin";

export default async function AppraisalAdminPage({ searchParams }: { searchParams: Promise<{ kind?: string; year?: string }> }) {
  const session = await requireSession();
  if (!canManageMaster(session)) redirect("/appraisal");
  const search = await searchParams;
  const kind = search.kind === "probation" ? "probation" : "yearly";
  const model = await api.get<AdminModel>("/api/appraisal/admin", { kind, year: Number(search.year) || undefined }, { on403: "/appraisal" });
  return <AppraisalAdmin key={`${kind}-${model.cycle?.year}`} model={model} />;
}
