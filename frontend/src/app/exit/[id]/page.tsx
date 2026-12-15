import { api } from "@/lib/api";
import { ExitForm } from "@/components/exit/ExitForm";
import type { ExitModel } from "@/components/exit/types";

export default async function ExitInterviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const model = await api.get<ExitModel>(`/api/exit/${Number(id)}`, undefined, { on403: "/exit" });
  return <ExitForm key={`${model.id}-${model.status}-${String(model.updatedAt)}`} model={model} />;
}
