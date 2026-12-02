"use client";

import { Printer } from "lucide-react";

/** Opens the browser's print dialog; choosing "Save as PDF" there downloads the document as a PDF. */
export function PrintButton({ label = "Save as PDF / Print" }: { label?: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex items-center gap-1.5 rounded-xl bg-primary-dark hover:bg-primary text-white text-sm font-medium px-4 py-2 transition-colors"
    >
      <Printer size={15} /> {label}
    </button>
  );
}
