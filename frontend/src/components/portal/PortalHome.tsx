"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ChevronDown, ClipboardCheck, Database, DoorOpen, GraduationCap, Search, type LucideIcon } from "lucide-react";
import { LogoutButton } from "@/components/LogoutButton";
import { AutoTour } from "@/components/tutorial/AutoTour";
import { HOME_TOUR } from "@/components/tutorial/steps";

export interface PortalApp {
  key: "master" | "ldms" | "appraisal" | "exit";
  href: string;
  title: string;
  text: string;
  badge?: string;
}
export interface PortalTask {
  href: string;
  title: string;
  app: string;
}

const ICON: Record<PortalApp["key"], LucideIcon> = { master: Database, ldms: GraduationCap, appraisal: ClipboardCheck, exit: DoorOpen };

/** Card backgrounds (a photo can replace these later). */
/** Cards with a photo (no big faint icon on top of those). */
const PHOTO = new Set<PortalApp["key"]>(["ldms", "appraisal", "master", "exit"]);

const ART: Record<PortalApp["key"], string> = {
  ldms: "url(/portal/ldms-training.webp), linear-gradient(135deg, #0a2d5e 0%, #1b75bc 100%)",
  appraisal: "url(/portal/appraisal-office.webp), linear-gradient(135deg, #064e3b 0%, #1d8e72 100%)",
  master: "url(/portal/hr-master.png), linear-gradient(135deg, #1e1b4b 0%, #4338ca 100%)",
  exit: "url(/portal/exit-interview.webp), linear-gradient(135deg, #7c2d12 0%, #c2410c 55%, #f59e0b 100%)",
};

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter((w) => w && !/^(BIN|BINTI|B\.|BT\.|A\/L|A\/P)$/i.test(w))
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

function firstName(name: string) {
  const w = name.trim().split(/\s+/)[0] ?? "";
  return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
}

export function PortalHome({
  staffName,
  staffNo,
  greeting,
  apps,
  tasks,
  startTour = false,
}: {
  startTour?: boolean;
  staffName: string;
  staffNo: string;
  greeting: string;
  apps: PortalApp[];
  tasks: PortalTask[];
}) {
  const [q, setQ] = useState("");
  const [menu, setMenu] = useState(false);
  const term = q.trim().toLowerCase();
  const found = useMemo(() => {
    if (!term) return { apps, tasks: [] as PortalTask[] };
    const has = (s: string) => s.toLowerCase().includes(term);
    return {
      apps: apps.filter((a) => has(a.title) || has(a.text)),
      tasks: tasks.filter((t) => has(t.title) || has(t.app)),
    };
  }, [term, apps, tasks]);

  return (
    <div data-app-root className="min-h-screen bg-[#f6f8fb]">
      {/* Hero */}
      <section className="relative overflow-hidden bg-[#0a2d5e] text-white">
        <div
          aria-hidden
          className="portal-hero-bg absolute inset-0"
          style={{
            // Watercolour landscape (public/portal/hero.webp), darkened on the left and top so the white text reads well.
            backgroundImage:
              "linear-gradient(90deg, rgba(6,26,58,.82) 0%, rgba(6,26,58,.55) 45%, rgba(6,26,58,.15) 100%), linear-gradient(180deg, rgba(6,26,58,.45) 0%, rgba(6,26,58,0) 35%, rgba(6,26,58,.35) 100%), url(/portal/hero.webp), linear-gradient(135deg, #061a3a, #0a2d5e)",
            backgroundSize: "cover",
            backgroundPosition: "center 62%",
          }}
        />

        <header className="relative z-30 mx-auto flex h-20 max-w-6xl items-center gap-4 px-4">
          <Link href="/home" aria-label="TAMCO home" className="shrink-0">
            <Image
              src="/tamco-logo.png"
              alt="TAMCO"
              width={1024}
              height={305}
              priority
              unoptimized
              className="h-8 w-auto brightness-0 invert"
            />
          </Link>
          <span className="hidden h-6 w-px bg-white/40 sm:block" />
          <span className="hidden text-sm font-medium text-white/90 sm:block">TAMCO Learning & Development Portal</span>
          <div className="relative ml-auto" data-tour="portal-user">
            <button
              type="button"
              onClick={() => setMenu((m) => !m)}
              aria-expanded={menu}
              className="relative z-10 flex items-center gap-2 rounded-full py-1 pl-1 pr-2 hover:bg-white/10"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full border border-white/50 bg-white/15 text-xs font-semibold">
                {initials(staffName)}
              </span>
              <span className="hidden max-w-[16rem] truncate text-sm font-semibold sm:block">{staffName}</span>
              <ChevronDown size={16} className={`transition-transform ${menu ? "rotate-180" : ""}`} />
            </button>
            {menu && (
              <button type="button" aria-label="Close menu" tabIndex={-1} onClick={() => setMenu(false)} className="fixed inset-0 z-0 cursor-default" />
            )}
            {menu && (
              <div className="portal-pop absolute right-0 z-10 mt-2 w-56 rounded-xl border border-border bg-white p-2 text-text-primary shadow-xl">
                <p className="truncate px-2 pt-1 text-sm font-semibold">{staffName}</p>
                <p className="px-2 pb-2 text-xs text-text-muted">{staffNo}</p>
                <Link href="/account" className="block rounded-lg px-2 py-1.5 text-sm hover:bg-gray-50">
                  My account
                </Link>
                <div className="rounded-lg px-2 py-1.5 hover:bg-rose-50">
                  <LogoutButton className="w-full text-left text-sm text-rose-600" />
                </div>
              </div>
            )}
          </div>
        </header>

        <div className="relative z-10 mx-auto max-w-6xl px-4 pb-12 pt-6 sm:pb-16 sm:pt-10">
          <div className="max-w-3xl lg:pl-[8%]">
            <h1 className="portal-rise text-3xl font-bold tracking-tight sm:text-5xl">
              {greeting}, {firstName(staffName)}
            </h1>
            <p className="portal-rise mt-2 text-base text-white/85 sm:text-lg" style={{ animationDelay: "80ms" }}>
              What do you need to do today?
            </p>
            <label data-tour="portal-search" className="portal-rise relative mt-6 block max-w-xl" style={{ animationDelay: "160ms" }}>
              <span className="sr-only">Find an application or task</span>
              <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Find an application or task"
                className="w-full rounded-lg bg-white py-3.5 pl-11 pr-4 text-sm text-text-primary shadow-lg placeholder:text-gray-400 focus:outline-none focus:ring-4 focus:ring-white/30"
              />
            </label>
            <div data-tour="portal-tour" className="portal-rise mt-4 inline-block" style={{ animationDelay: "220ms" }}>
              <AutoTour
                id={`home:${staffNo}`}
                steps={HOME_TOUR}
                force={startTour}
                label="Take the tour"
                buttonClassName="inline-flex items-center gap-1.5 rounded-full border border-white/40 bg-white/10 px-3 py-1.5 text-xs font-medium text-white backdrop-blur hover:bg-white/20"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Applications */}
      <main className="mx-auto max-w-6xl px-4 py-10">
        <div className="lg:px-[8%]">
          {found.tasks.length > 0 && (
            <div className="portal-rise mb-8">
              <h2 className="text-lg font-semibold text-[#0a2d5e]">Tasks</h2>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {found.tasks.map((t) => (
                  <li key={t.href + t.title}>
                    <Link
                      href={t.href}
                      className="flex items-center justify-between gap-3 rounded-xl border border-border bg-white px-4 py-3 text-sm hover:border-[#1b75bc]/50 hover:shadow-md"
                    >
                      <span>
                        <span className="font-medium text-text-primary">{t.title}</span>
                        <span className="block text-xs text-text-muted">{t.app}</span>
                      </span>
                      <ArrowRight size={16} className="shrink-0 text-[#1b75bc]" />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <h2 className="portal-rise text-2xl font-semibold text-[#0a2d5e]" style={{ animationDelay: "200ms" }}>
            Your applications
          </h2>
          {found.apps.length === 0 && found.tasks.length === 0 && (
            <p className="mt-4 text-sm text-text-muted">Nothing matches &ldquo;{q}&rdquo;.</p>
          )}
          <div className="mt-5 grid gap-5 md:grid-cols-2">
            {found.apps.map((a, i) => {
              const Icon = ICON[a.key];
              const wide = found.apps.length % 2 === 1 && i === 0;
              return (
                <Link
                  key={a.key}
                  href={a.href}
                  data-tour={`portal-${a.key}`}
                  className={`portal-card group relative block h-56 overflow-hidden rounded-xl shadow-lg outline-none ring-[#1b75bc] focus-visible:ring-4 ${wide ? "md:col-span-2" : ""}`}
                  style={{ animationDelay: `${260 + i * 110}ms` }}
                >
                  <div
                    aria-hidden
                    className="absolute inset-0 transition-transform duration-700 ease-out group-hover:scale-105"
                    style={{ backgroundImage: ART[a.key], backgroundSize: "cover", backgroundPosition: a.key === "ldms" ? "center 22%" : a.key === "appraisal" ? "center 62%" : a.key === "exit" ? "center 35%" : "center" }}
                  />
                  {!PHOTO.has(a.key) && <Icon aria-hidden size={180} strokeWidth={1} className="absolute -right-6 -top-6 text-white/10 transition-transform duration-700 group-hover:-rotate-6" />}
                  <div
                    aria-hidden
                    className={`absolute inset-0 bg-gradient-to-r ${PHOTO.has(a.key) ? "from-[#061a3a]/90 via-[#061a3a]/65 to-[#061a3a]/10" : "from-black/65 via-black/35 to-transparent"}`}
                  />
                  <div className="relative flex h-full max-w-md flex-col justify-end p-6 text-white">
                    {a.badge && (
                      <span className="mb-auto self-start rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-medium backdrop-blur">{a.badge}</span>
                    )}
                    <h3 className="text-2xl font-bold">{a.title}</h3>
                    <p className="mt-1 text-sm text-white/90">{a.text}</p>
                    <span className="mt-4 inline-flex items-center gap-1.5 self-start rounded-md bg-[#1b6fd6] px-3.5 py-2 text-sm font-semibold shadow transition-colors group-hover:bg-[#165fbb]">
                      Open <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>

          <p className="mt-10 border-t border-border pt-5 text-sm text-text-muted">
            Missing an application you need? Ask HR to give you access.
          </p>
        </div>
      </main>
    </div>
  );
}
