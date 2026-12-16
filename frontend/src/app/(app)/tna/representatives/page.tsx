import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { api } from "@/lib/api";
import { TnaKeyers, type KeyerDepartment } from "@/components/training/TnaKeyers";
import type { TnaPerson } from "@/components/training/TnaParts";

/** HR: who keys in each department's TNA. */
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
      <h1 className="text-2xl font-semibold text-text-primary">Who keys in the TNA</h1>
      <p className="text-sm text-text-secondary mt-1 mb-6 max-w-3xl">
        Normally the HOD, as set in{" "}
        <Link href="/organization" className="font-medium text-primary-dark hover:underline">
          Organization
        </Link>
        . If a HOD is too busy or heads many departments, choose someone else for the TNA only. The HOD can still open it too.
        Changes are saved straight away.
      </p>
      <TnaKeyers departments={departments} staff={staff} />
    </div>
  );
}
