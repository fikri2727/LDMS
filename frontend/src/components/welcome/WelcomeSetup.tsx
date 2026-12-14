"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Image from "next/image";
import { Check, Eye, EyeOff, KeyRound, Lock, Sparkles } from "lucide-react";
import { keepFirstPassword, setFirstPassword } from "@/app/welcome/actions";
import { LogoutButton } from "@/components/LogoutButton";

const FIRST_TIME_PASSWORD = "P@ss1234";

function firstName(name: string) {
  const w = name.trim().split(/\s+/)[0] ?? "";
  return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
}

/** Step 1 of the first sign-in: choose your own password. Step 2 (the tour) starts on the home screen. */
export function WelcomeSetup({ staffName, staffNo, next }: { staffName: string; staffNo: string; next: string | null }) {
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const fallback = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Leaving the page (the normal case after saving) cancels the backup jump.
  useEffect(() => () => {
    if (fallback.current) clearTimeout(fallback.current);
  }, []);

  const rules = [
    { ok: pw.length >= 6, text: "At least 6 characters" },
    { ok: !!pw && pw !== FIRST_TIME_PASSWORD, text: "Not the first-time password" },
    { ok: !!confirm && pw === confirm, text: "Both boxes match" },
  ];
  const ready = rules.every((r) => r.ok);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setError(null);
    const target = next ?? "/home?tour=1";
    // Backup: if the page has not moved on a few seconds after saving, go there directly.
    fallback.current = setTimeout(() => window.location.assign(target), 6000);
    start(async () => {
      const err = await setFirstPassword(pw, confirm, next);
      if (err) {
        if (fallback.current) clearTimeout(fallback.current);
        setError(err);
      }
    });
  }

  const input =
    "w-full rounded-lg border border-[#dbe6f4] bg-[#eef3fb] py-2.5 pl-9 pr-10 text-sm text-[#1f2a3a] placeholder:text-[#9fb0c6] " +
    "focus:border-[#1b75bc] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1b75bc]/35";

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#0a2d5e] px-4 py-10">
      <div
        aria-hidden
        className="portal-hero-bg absolute inset-0"
        style={{
          backgroundImage:
            "radial-gradient(90% 120% at 80% 0%, #1b75bc 0%, transparent 60%), radial-gradient(70% 90% at 10% 100%, #1d8e72 0%, transparent 60%), linear-gradient(135deg, #061a3a, #0a2d5e)",
        }}
      />
      <div className="portal-card relative w-full max-w-md rounded-2xl bg-white p-7 shadow-2xl sm:p-8">
        <div className="flex items-center justify-between">
          <Image src="/tamco-logo.png" alt="TAMCO" width={1024} height={305} unoptimized priority className="h-7 w-auto" />
          <LogoutButton className="text-xs text-text-muted hover:text-rose-600" />
        </div>

        {/* Steps */}
        <ol className="mt-6 flex items-center gap-2 text-xs font-medium">
          <li className="flex items-center gap-1.5 text-[#0a2d5e]">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#0a2d5e] text-white">1</span>
            Your password
          </li>
          <span className="h-px flex-1 bg-border" />
          <li className="flex items-center gap-1.5 text-text-muted">
            <span className="flex h-6 w-6 items-center justify-center rounded-full border border-border">2</span>
            Quick tour
          </li>
        </ol>

        <h1 className="mt-6 text-2xl font-bold text-[#0a2d5e]">Welcome, {firstName(staffName)}!</h1>
        <p className="mt-1 text-sm text-text-secondary">
          You signed in with the first-time password. Choose your own password to keep your account safe. You will use it
          from now on with your Staff ID <b className="text-text-primary">{staffNo}</b>.
        </p>

        <form onSubmit={submit} className="mt-6 space-y-3">
          <label className="block">
            <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-gray-400">New password</span>
            <span className="relative block">
              <Lock size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type={show ? "text" : "password"}
                value={pw}
                onChange={(e) => setPw(e.target.value)}
                autoComplete="new-password"
                autoFocus
                required
                placeholder="Choose a password"
                className={input}
              />
              <button
                type="button"
                onClick={() => setShow((s) => !s)}
                aria-label={show ? "Hide password" : "Show password"}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-gray-400 hover:text-gray-600"
              >
                {show ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </span>
          </label>
          <label className="block">
            <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-gray-400">Type it again</span>
            <span className="relative block">
              <KeyRound size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type={show ? "text" : "password"}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                autoComplete="new-password"
                required
                placeholder="Same password again"
                className={input}
              />
            </span>
          </label>

          <ul className="space-y-1 pt-1 text-xs">
            {rules.map((r) => (
              <li key={r.text} className={`flex items-center gap-1.5 ${r.ok ? "text-emerald-700" : "text-text-muted"}`}>
                <span
                  className={`flex h-4 w-4 items-center justify-center rounded-full ${r.ok ? "bg-emerald-600 text-white" : "border border-gray-300"}`}
                >
                  {r.ok && <Check size={11} strokeWidth={3} />}
                </span>
                {r.text}
              </li>
            ))}
          </ul>

          {error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}

          <button
            type="submit"
            disabled={!ready || pending}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-[#1b75bc] to-[#22b8e6] py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {pending ? "Saving..." : (
              <>
                <Sparkles size={15} /> Save and continue
              </>
            )}
          </button>
        </form>
        <button
          type="button"
          disabled={pending}
          onClick={() => start(() => keepFirstPassword(next))}
          className="mt-3 w-full rounded-lg border-2 border-amber-400 bg-amber-50 py-2.5 text-sm font-semibold text-amber-800 transition-colors hover:bg-amber-100 disabled:opacity-50"
        >
          Keep the first-time password
        </button>
        <p className="mt-1.5 text-center text-[11px] text-text-muted">
          You will not be asked again. You can change it any time in My account. Anyone who knows P@ss1234 could open your
          account, so changing it is safer.
        </p>
        <p className="mt-3 text-center text-[11px] text-text-muted">
          Forgot it later? Ask HR to reset it to the first-time password.
        </p>
      </div>
    </div>
  );
}
