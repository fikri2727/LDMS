import { requireSession } from "@/lib/guard";
import { PortalHeader } from "@/components/portal/PortalHeader";
import { ConfirmProvider } from "@/components/ui/ConfirmProvider";

/** Performance Appraisal sits outside LDMS (its own header), with the same login. */
export default async function AppraisalLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  return (
    <ConfirmProvider>
      <div className="min-h-screen bg-[var(--background)] print:bg-white">
        <div className="print:hidden">
          <PortalHeader title="Performance Appraisal" staffName={session.staffName} staffNo={session.staffNo} />
        </div>
        <main className="mx-auto max-w-6xl px-4 py-6 sm:py-8 print:p-0 print:max-w-none">{children}</main>
      </div>
    </ConfirmProvider>
  );
}
