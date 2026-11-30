import { redirect } from "next/navigation";
import { requireSession } from "@/lib/guard";
import { canManageMaster } from "@/lib/rbac";
import { api } from "@/lib/api";
import { AppraisalAdmin, type AdminModel } from "@/components/appraisal/AppraisalAdmin";

export default async function AppraisalAdminPage() {
  const session = await requireSession();
  if (!canManageMaster(session)) redirect("/appraisal");
  const model = await api.get<AdminModel>("/api/appraisal/admin", undefined, { on403: "/appraisal" });
  return <AppraisalAdmin model={model} />;
}
