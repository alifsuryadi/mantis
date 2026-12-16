import { t } from "@/i18n";

// formatBacklog renders backlog milliseconds as a human-readable magnitude.
export function formatBacklog(ms: number): string {
  if (!ms) return "—";
  if (ms < 60_000) return t("{n}s", { n: Math.round(ms / 1000) });
  if (ms < 3_600_000) return t("{n}min", { n: Math.round(ms / 60_000) });
  return t("{n}h", { n: (ms / 3_600_000).toFixed(1) });
}
