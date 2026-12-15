import { api } from "@/lib/api";
import { AppraisalForm, type FormModel } from "@/components/appraisal/AppraisalForm";

export default async function AppraisalPage({
  params,
  searchParams,
}: {
  params: Promise<{ no: string }>;
  searchParams: Promise<{ kind?: string }>;
}) {
  const { no } = await params;
  const model = await api.get<FormModel & { updatedAt: Date | null }>(
    `/api/appraisal/form/${encodeURIComponent(no)}`,
    { kind: (await searchParams).kind === "probation" ? "probation" : "yearly" },
    { on403: "/appraisal" },
  );
  // A new key after each step (or someone else's save) starts the form fresh from the server's copy.
  return <AppraisalForm key={`${model.status}-${model.updatedAt ? new Date(model.updatedAt).getTime() : 0}`} model={model} />;
}
