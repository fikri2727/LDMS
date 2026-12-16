import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { api } from "@/lib/api";
import { TnaKeyers, type KeyerDepartment } from "@/components/training/TnaKeyers";
import type { TnaPerson } from "@/components/training/TnaParts";

/** HR (every department) and HODs (their own): who keys in each Team TNA. */
export default async function TnaKeyersPage() {
  const { departments, staff } = await api.get<{ departments: KeyerDepartment[]; staff: TnaPerson[] }>(
    "/api/tna/representatives",
    undefined,
    { on403: "/tna" },
  );
  return (
    <div>
      <Link href="/tna" className="flex items-center gap-1.5 text-sm text-text-secondary hover:text-text-primary mb-4">
        <ArrowLeft size={15} /> Back to TNA
      </Link>
      <h1 className="text-2xl font-semibold text-text-primary">Who keys in the Team TNA</h1>
      <p className="text-sm text-text-secondary mt-1 mb-6 max-w-3xl">
        Factory staff don&apos;t key in their own TNA. Normally their supervisors do it, taken from HR Master. Remove anyone you
        don&apos;t want with the cross, or add someone else. Changes are saved straight away. The people here can&apos;t approve it; the
        HOD can always key it in too.
      </p>
      <TnaKeyers departments={departments} staff={staff} />
    </div>
  );
}
