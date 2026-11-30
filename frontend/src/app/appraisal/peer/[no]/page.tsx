import { api } from "@/lib/api";
import { PeerFeedbackForm, type PeerFormModel } from "@/components/appraisal/PeerFeedbackForm";

export default async function PeerFormPage({ params }: { params: Promise<{ no: string }> }) {
  const { no } = await params;
  const model = await api.get<PeerFormModel>(`/api/appraisal/peer-form/${encodeURIComponent(no)}`, undefined, {
    on403: "/appraisal",
  });
  return <PeerFeedbackForm no={no} model={model} />;
}
