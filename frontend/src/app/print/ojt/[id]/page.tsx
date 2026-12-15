import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireSession } from "@/lib/guard";
import { api } from "@/lib/api";
import { PrintButton } from "@/components/ui/PrintButton";
import { OjtReport, type OjtReportData } from "@/components/training/OjtReport";

/** One OJT record as a report: print it or save it as a PDF. For whoever manages this OJT (Admin, or the Clerk who keyed it in). */
export default async function OjtReportPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  const ojtId = Number((await params).id);
  const { ojt } = await api.get<{ ojt: OjtReportData & { canManage: boolean } }>(`/api/ojt/${ojtId}`);
  if (!ojt.canManage) redirect(`/training/ojt/${ojtId}`);

  return (
    <>
      <style>{`@page { size: A4 portrait; margin: 12mm; }`}</style>
      <div className="print:hidden sticky top-0 z-10 border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-[1000px] flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link href={`/training/ojt/${ojt.id}`} className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800">
            <ArrowLeft size={15} /> Back to OJT
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs text-gray-500">To download, choose &quot;Save as PDF&quot; as the printer.</span>
            <PrintButton />
          </div>
        </div>
      </div>
      <OjtReport ojt={ojt} printedBy={session.staffName} />
    </>
  );
}
