import { api } from "@/lib/api";
import { PeerFeedbackForm, type PeerFormModel } from "@/components/appraisal/PeerFeedbackForm";

export default async function PeerFormPage({
  params,
  searchParams,
}: {
  params: Promise<{ no: string }>;
  searchParams: Promise<{ kind?: string }>;
}) {
  const probation = (await searchParams).kind === "probation";
  const kind = probation ? "probation" : "yearly";
  const { no } = await params;
  const model = await api.get<PeerFormModel>(`/api/appraisal/peer-form/${encodeURIComponent(no)}`, { kind }, {
    on403: "/appraisal",
  });
  return <PeerFeedbackForm probation={probation} no={no} model={model} />;
}
