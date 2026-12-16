"use client";

import { useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** Shows the page for another year (?year=). The normal year has no ?year, so it follows HR's choice. */
export function YearPicker({ years, year, current }: { years: number[]; year: number; current: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, start] = useTransition();

  function show(value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (Number(value) === current) params.delete("year");
    else params.set("year", value);
    start(() => router.push(`${pathname}?${params.toString()}`));
  }

  return (
    <label className="flex items-center gap-2 text-sm text-text-secondary">
      Year
      <select
        value={year}
        disabled={pending}
        onChange={(e) => show(e.target.value)}
        className="rounded-xl border border-border bg-surface px-3 py-2 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-primary"
      >
        {years.map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>
    </label>
  );
}
