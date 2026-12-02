import { requireSession } from "@/lib/guard";

/** Printable documents (attendance records...): no LDMS menu around them, so the printout is just the document. */
export default async function PrintLayout({ children }: { children: React.ReactNode }) {
  await requireSession();
  return <div className="min-h-screen bg-gray-100 print:bg-white">{children}</div>;
}
