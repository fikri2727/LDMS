/** Only same-site paths are allowed after login ("/training/pme"), never another site ("//evil.com", "https://..."). */
export function safeNext(next: unknown): string | null {
  if (typeof next !== "string") return null;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\") || next.startsWith("/login")) return null;
  return next;
}
