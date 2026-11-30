"use client";

import { Printer } from "lucide-react";

export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex items-center gap-1.5 rounded-xl bg-primary-dark px-4 py-2 text-sm font-medium text-white hover:bg-primary"
    >
      <Printer size={16} /> Print or save as PDF
    </button>
  );
}
