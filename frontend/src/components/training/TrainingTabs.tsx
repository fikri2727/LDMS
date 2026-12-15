"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";

export function TrainingTabs({
  manage,
  ojtManage,
  isSupervisor,
}: {
  manage: boolean;
  ojtManage?: boolean;
  isSupervisor?: boolean;
}) {
  const pathname = usePathname();

  const tabs = manage
    ? [
        { href: "/training/public", label: "Public / Inhouse" },
        { href: "/training/ojt", label: "OJT" },
        { href: "/training/elearning-hours", label: "E-Learning Records" },
        { href: "/training/pme", label: "PME" },
        { href: "/training/pending-evaluations", label: "Pending Evaluations" },
      ]
    : [
        { href: "/training", label: "My Training" },
        ...(ojtManage ? [{ href: "/training/ojt", label: "On-the-Job Training" }] : []),
        ...(isSupervisor ? [{ href: "/training/pme", label: "Evaluate My Staff (PME)" }] : []),
      ];

  return (
    <div className="flex gap-1 border-b border-border overflow-x-auto whitespace-nowrap">
      {tabs.map((tab) => {
        const active = tab.href === "/training" ? pathname === "/training" : pathname.startsWith(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={clsx(
              "px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors",
              active
                ? "border-primary-dark text-primary-dark"
                : "border-transparent text-text-muted hover:text-text-primary"
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </div>
  );
}
