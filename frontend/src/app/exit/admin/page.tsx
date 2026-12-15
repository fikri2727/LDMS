import { redirect } from "next/navigation";
import { requireSession } from "@/lib/guard";
import { canManageMaster } from "@/lib/rbac";
import { api } from "@/lib/api";
import { ExitAdmin, type ExitAdminModel } from "@/components/exit/ExitAdmin";

export default async function ExitAdminPage() {
  const session = await requireSession();
  if (!canManageMaster(session)) redirect("/exit");
  const model = await api.get<ExitAdminModel>("/api/exit/admin/list", undefined, { on403: "/exit" });
  return <ExitAdmin model={model} />;
}
