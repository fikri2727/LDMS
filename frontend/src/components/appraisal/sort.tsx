"use client";

import { useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";

export type SortDir = "asc" | "desc";
export interface SortState<K extends string> {
  key: K;
  dir: SortDir;
}
type Value = string | number | null | undefined;

/** Progress order of an appraisal, for sorting by status (not started first when ascending). */
export const STATUS_RANK: Record<string, number> = { none: 0, draft: 1, appraiser: 2, hod: 3, done: 4 };

/**
 * Click a column heading to sort by it; click again to reverse. `null` = the list's own order.
 * Numbers start high-to-low on the first click, text A to Z.
 */
export function useColumnSort<K extends string>(numeric: readonly K[] = []) {
  const [sort, setSort] = useState<SortState<K> | null>(null);
  function toggle(key: K) {
    setSort((s) =>
      s?.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: numeric.includes(key) ? "desc" : "asc" },
    );
  }
  return { sort, setSort, toggle };
}

/** Sorts a copy of `rows`. Empty values always go last; ties keep the original order. */
export function sortRows<T, K extends string>(rows: T[], sort: SortState<K> | null, value: Record<K, (r: T) => Value>): T[] {
  if (!sort) return rows;
  const get = value[sort.key];
  const sign = sort.dir === "asc" ? 1 : -1;
  return rows
    .map((r, i) => ({ r, i, v: get(r) }))
    .sort((a, b) => {
      const ae = a.v === null || a.v === undefined || a.v === "";
      const be = b.v === null || b.v === undefined || b.v === "";
      if (ae || be) return ae === be ? a.i - b.i : ae ? 1 : -1;
      const c =
        typeof a.v === "number" && typeof b.v === "number"
          ? a.v - b.v
          : String(a.v).localeCompare(String(b.v), undefined, { numeric: true, sensitivity: "base" });
      return c * sign || a.i - b.i;
    })
    .map((x) => x.r);
}

/** A table heading that sorts its column when clicked. */
export function SortTh<K extends string>({
  k,
  sort,
  onSort,
  children,
  right,
  className = "px-4 py-3",
}: {
  k: K;
  sort: SortState<K> | null;
  onSort: (k: K) => void;
  children: ReactNode;
  right?: boolean;
  className?: string;
}) {
  const active = sort?.key === k;
  const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <th
      className={`${className} font-medium ${right ? "text-right" : ""}`}
      aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
    >
      <button
        type="button"
        onClick={() => onSort(k)}
        className={`inline-flex items-center gap-1 uppercase tracking-wide hover:text-text-primary ${right ? "flex-row-reverse text-right" : "text-left"} ${active ? "text-text-primary" : ""}`}
      >
        <span>{children}</span>
        <Icon size={12} className={active ? "" : "opacity-40"} />
      </button>
    </th>
  );
}
