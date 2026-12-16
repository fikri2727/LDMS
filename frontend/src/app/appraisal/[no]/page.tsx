import { api } from "@/lib/api";
import { AppraisalForm, type FormModel } from "@/components/appraisal/AppraisalForm";

export default async function AppraisalPage({
  params,
  searchParams,
}: {
  params: Promise<{ no: string }>;
  searchParams: Promise<{ kind?: string; year?: string }>;
}) {
  const { no } = await params;
  const { kind, year } = await searchParams;
  const model = await api.get<FormModel & { updatedAt: Date | null }>(
    `/api/appraisal/form/${encodeURIComponent(no)}`,
    { kind: kind === "probation" ? "probation" : "yearly", year: Number(year) || undefined },
    { on403: "/appraisal" },
  );
  // A new key after each step (or someone else's save) starts the form fresh from the server's copy.
  return <AppraisalForm key={`${model.cycle.year}-${model.status}-${model.updatedAt ? new Date(model.updatedAt).getTime() : 0}`} model={model} />;
}
