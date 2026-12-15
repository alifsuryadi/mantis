"use client";

import * as React from "react";

import Link from "next/link";

import {
  ActivityIcon,
  ArrowUpRightIcon,
  BugIcon,
  ClockIcon,
  NetworkIcon,
  ShieldCheckIcon,
  TargetIcon,
  ZapIcon,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";

import { StatusBadge } from "@/components/status-badge";
import { type ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { useCurrentUser } from "@/hooks/use-current-user";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { formatTokens } from "@/lib/format";
import { setVisibleInterval } from "@/lib/polling";
import { statusMeta } from "@/lib/status";
import type { Activity } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useActiveCompany } from "@/stores/company/company-store";

import { dashboardPageReducer, initialDashboardPageState } from "./_state/dashboard-page.reducer";

// ── chart constants ───────────────────────────────────────────────────────────

// Navy input, orange output, tan cache reads: the Mantis palette (--chart-2 / --primary / --chart-3).
const dailyTrendConfig = {
  input: { label: t("Input"), color: "var(--chart-2)" },
  output: { label: t("Output"), color: "var(--primary)" },
  cacheRead: { label: t("Cache read"), color: "var(--chart-3)" },
} satisfies ChartConfig;

// ── helpers ──────────────────────────────────────────────────────────────────

function fmtRel(ts?: string | number): string {
  if (!ts) return "—";
  const ms = Date.now() - (typeof ts === "number" ? ts * 1000 : Date.parse(ts as string));
  const s = Math.floor(ms / 1000);
  if (s < 60) return t("{n}s ago", { n: s });
  const m = Math.floor(s / 60);
  if (m < 60) return t("{n}m ago", { n: m });
  const h = Math.floor(m / 60);
  if (h < 24) return t("{n}h ago", { n: h });
  return t("{n}d ago", { n: Math.floor(h / 24) });
}

const ASSET_TYPE_LABELS: Record<string, string> = {
  root_domain: t("Root domain"),
  ip: "IP",
  subdomain: t("Subdomain"),
  app: t("App"),
  service: t("Service"),
  endpoint: t("Endpoint"),
};

const ASSET_COLORS = ["var(--chart-2)", "var(--primary)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];

// Text colours of the console design, light and dark.
const TONE = {
  critical: "text-[#B8321A] dark:text-[#FF6E52]",
  high: "text-[#CF5A10] dark:text-[#FF9150]",
  medium: "text-[#96701E] dark:text-[#E5B862]",
  low: "text-[#66748C] dark:text-[#A2ADC2]",
  ok: "text-[#2E7D5B] dark:text-[#62C99A]",
  blue: "text-[#4D6080] dark:text-[#93A8CC]",
  orange: "text-[#C4520C] dark:text-[#FF8B47]",
} as const;

const CARD =
  "rounded-2xl bg-card p-[18px] shadow-[0_1px_2px_rgb(30_38_54/0.05),0_10px_30px_-14px_rgb(30_38_54/0.22)] ring-1 ring-border/70";

function statusTone(code: number): string {
  if (code < 300) return TONE.ok;
  if (code < 400) return TONE.blue;
  if (code < 500) return TONE.medium;
  return TONE.critical;
}

function statusFill(code: number): string {
  if (code < 300) return "var(--chart-4)";
  if (code < 400) return "var(--chart-2)";
  if (code < 500) return "var(--chart-5)";
  return "var(--destructive)";
}

function workerTone(worker: string): string {
  if (worker === "planner") return cn("bg-primary/15", TONE.orange);
  if (worker === "mainagent") return cn("bg-[#4D6080]/15", TONE.blue);
  return "bg-[#C9AC90]/30 text-[#7A5A3D] dark:text-[#DCC3AA]";
}

function greeting(name: string): string {
  const h = new Date().getHours();
  if (h < 11) return t("Good morning, {name}", { name });
  if (h < 15) return t("Good afternoon, {name}", { name });
  if (h < 19) return t("Good evening, {name}", { name });
  return t("Good night, {name}", { name });
}

// ── sub-components ────────────────────────────────────────────────────────────

function Track({ pct, color, className }: { pct: number; color: string; className?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-full bg-muted", className)}>
      <div
        className="h-full rounded-full transition-[width] duration-700"
        style={{ width: `${Math.max(0, Math.min(100, pct))}%`, background: color }}
      />
    </div>
  );
}

// A coloured legend entry under a stat: a small square in the text colour, then the label.
function Foot({
  className,
  dotClassName,
  children,
}: {
  className?: string;
  dotClassName?: string;
  children: React.ReactNode;
}) {
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)}>
      <i className={cn("size-[7px] rounded-[2px] bg-current", dotClassName)} />
      {children}
    </span>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  suffix,
  hot = false,
  mini,
  children,
}: {
  icon: React.ElementType;
  label: string;
  value: React.ReactNode;
  suffix?: string;
  hot?: boolean;
  mini?: number[];
  children?: React.ReactNode;
}) {
  const miniMax = Math.max(1, ...(mini ?? []));
  return (
    <article
      className={cn(
        CARD,
        "relative overflow-hidden transition-[transform,box-shadow] duration-300 hover:-translate-y-[3px] hover:ring-primary",
        hot && "bg-sidebar text-white ring-0 dark:ring-1 dark:ring-white/10",
      )}
    >
      {hot ? (
        <span
          aria-hidden
          className="pointer-events-none absolute -top-10 -right-10 size-[140px] rounded-full bg-[radial-gradient(circle,rgb(244_114_30/0.35),transparent_70%)]"
        />
      ) : null}
      <div
        className={cn(
          "flex items-center gap-2 font-semibold text-[13px]",
          hot ? "text-[#BFC8D9]" : "text-muted-foreground",
        )}
      >
        <span
          className={cn(
            "grid size-[30px] place-items-center rounded-[9px]",
            hot ? "bg-primary/20 text-primary" : cn("bg-[#4D6080]/12", TONE.blue),
          )}
        >
          <Icon className="size-4" />
        </span>
        {label}
      </div>
      <div className="mt-3 font-extrabold text-[34px] leading-none tracking-[-0.03em] tabular-nums">
        {value}
        {suffix ? (
          <small
            className={cn(
              "ml-1 font-semibold text-[15px] tracking-normal",
              hot ? "text-[#BFC8D9]" : "text-muted-foreground",
            )}
          >
            {suffix}
          </small>
        ) : null}
      </div>
      {mini && mini.length > 0 ? (
        <div className="mt-2.5 flex h-7 items-end gap-[3px]">
          {mini.map((v, i) => (
            <i
              // biome-ignore lint/suspicious/noArrayIndexKey: one bar per day, in order.
              key={i}
              className={cn(
                "flex-1 rounded-[2px]",
                i === mini.length - 1 ? "bg-primary" : "bg-[#4D6080]/40 dark:bg-[#93A8CC]/40",
              )}
              style={{ height: `${Math.max(6, (v / miniMax) * 100)}%` }}
            />
          ))}
        </div>
      ) : null}
      <div
        className={cn(
          "mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[12.5px]",
          hot ? "text-[#BFC8D9]" : "text-muted-foreground",
        )}
      >
        {children}
      </div>
    </article>
  );
}

function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  className,
}: {
  value: T;
  options: { value: T; label: string; title?: string }[];
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <span
      className={cn("inline-flex gap-0.5 rounded-[10px] bg-muted p-[3px] ring-1 ring-border ring-inset", className)}
    >
      {options.map((option) => (
        <button
          type="button"
          key={String(option.value)}
          aria-pressed={value === option.value}
          title={option.title}
          onClick={() => onChange(option.value)}
          className={cn(
            "min-h-[30px] rounded-[7px] px-3 font-semibold text-[13px] transition-colors",
            value === option.value
              ? "bg-card text-foreground shadow-[0_1px_3px_rgb(30_38_54/0.15)]"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </span>
  );
}

function ProfileTab({
  selected,
  dim = false,
  onClick,
  children,
}: {
  selected: boolean;
  dim?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-8 items-center gap-1.5 rounded-[9px] px-3 font-semibold text-[13px] transition-[background-color,color,transform] duration-200 hover:-translate-y-px",
        selected ? "bg-sidebar text-white" : "bg-muted text-muted-foreground hover:text-foreground",
        dim && !selected && "opacity-50",
      )}
    >
      {children}
    </button>
  );
}

function CardHead({
  icon: Icon,
  title,
  children,
}: {
  icon: React.ElementType;
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2.5">
      <div className="flex items-center gap-2 font-bold text-[15px]">
        <Icon className={cn("size-[17px]", TONE.blue)} />
        {title}
      </div>
      {children ? <div className="flex items-center gap-3.5">{children}</div> : null}
    </div>
  );
}

function MoreLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className={cn("inline-flex items-center gap-1 font-semibold text-[13px] transition-[gap] hover:gap-2", TONE.blue)}
    >
      {children}
      <ArrowUpRightIcon className="size-3.5" />
    </Link>
  );
}

const SEVERITY_TONE: Record<string, string> = {
  critical: TONE.critical,
  high: TONE.high,
  medium: TONE.medium,
  low: TONE.low,
};

function SeverityPill({ severity }: { severity: string }) {
  return (
    <span
      className={cn(
        "inline-flex min-w-[78px] flex-none items-center gap-1.5 rounded-full bg-current/12 px-[9px] py-[3px] font-bold text-xs",
        SEVERITY_TONE[severity] ?? "text-muted-foreground",
      )}
    >
      <i className={cn("size-1.5 rounded-full bg-current", severity === "critical" && "auth-ping")} />
      <span className="text-current">{statusMeta("severity", severity).label}</span>
    </span>
  );
}

function Pill({
  className,
  dotClassName,
  children,
}: {
  className?: string;
  dotClassName?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-current/12 px-2.5 py-[3px] font-semibold text-[12.5px]",
        className,
      )}
    >
      <i className={cn("size-[7px] rounded-full bg-current", dotClassName)} />
      {children}
    </span>
  );
}

function SystemRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between gap-2.5 rounded-xl bg-muted px-3.5 py-[11px] text-[13.5px]">
      <span className="text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

// ── page ─────────────────────────────────────────────────────────────────────

export default function DashboardPage() {
  // The sidebar's company switcher narrows the finding-derived panels to that
  // company (server-side `company` filter). Undefined means all companies.
  const company = useActiveCompany();
  const currentUser = useCurrentUser();
  const [state, dispatch] = React.useReducer(dashboardPageReducer, initialDashboardPageState);
  const { tasks, live, system, tokenView } = state;
  const { findings, stats, settings, pending, activity, convTokens } = live;
  const { traffic, assetCounts, tools, llmProfiles, usageStats } = system;
  const { version: tokenVersion, tab: tokenTab, days: tokenDays } = tokenView;

  // The task list is the most expensive dashboard source. Poll it independently
  // so a large history cannot hold back every other dashboard panel.
  React.useEffect(() => {
    let alive = true;
    let loading = false;
    let signature = "";
    const load = async () => {
      if (loading) return;
      loading = true;
      try {
        const tr = await api.tasks();
        if (!alive) return;
        const nextSignature = JSON.stringify(tr.tasks);
        if (nextSignature !== signature) {
          signature = nextSignature;
          dispatch({ type: "tasksLoaded", tasks: tr.tasks });
        }
      } catch {
        /* transient errors — next poll retries */
      } finally {
        loading = false;
      }
    };
    void load();
    const stopPolling = setVisibleInterval(load, 5000);
    return () => {
      alive = false;
      stopPolling();
    };
  }, []);

  // The remaining fast sources stay batched so one poll causes a single render.
  React.useEffect(() => {
    let alive = true;
    let loading = false;
    const load = async () => {
      if (loading) return;
      loading = true;
      try {
        const [findings, stats, settings, pending, activity, tokens, conversationTokens] = await Promise.all([
          api.findings(undefined, company),
          api.stats(),
          api.settings(),
          api.interceptPending(),
          api.activity(undefined, { limit: 30 }),
          api.tokenStats(),
          api.conversationTokens(),
        ]);
        if (!alive) return;
        dispatch({
          type: "liveLoaded",
          live: {
            findings,
            stats,
            settings,
            pending,
            activity: activity.items,
            tokens: tokens.total ?? null,
            convTokens: conversationTokens,
          },
        });
      } catch {
        // Preserve stale data and retry on the next interval.
      } finally {
        loading = false;
      }
    };
    void load();
    const stopPolling = setVisibleInterval(load, 5000);
    return () => {
      alive = false;
      stopPolling();
    };
  }, [company]);

  // slow poll: traffic, assets, system-static (every 15s)
  React.useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const [traf, counts, agentList, mcpList, skillList, toolList, profileList, usage] = await Promise.all([
          api.traffic(0, 50),
          api.assetCounts(),
          api.agents(),
          api.mcpServers(),
          api.skills(),
          api.tools(),
          api.llmProfiles(),
          api.usageStats(365),
        ]);
        if (!alive) return;
        dispatch({
          type: "systemLoaded",
          system: {
            traffic: traf.exchanges ?? [],
            assetCounts: counts ?? {},
            agents: agentList,
            mcpServers: mcpList,
            skills: skillList,
            tools: toolList,
            llmProfiles: profileList,
            usageStats: usage,
          },
        });
      } catch {
        /* transient errors */
      }
    };
    void load();
    const stopPolling = setVisibleInterval(load, 15000);
    return () => {
      alive = false;
      stopPolling();
    };
  }, []);

  // ── derived ───────────────────────────────────────────────────────────────

  const tasksByStatus = React.useMemo(() => {
    const m: Record<string, number> = {};
    for (const t of tasks) m[t.status] = (m[t.status] ?? 0) + 1;
    return m;
  }, [tasks]);

  const findingsBySev = React.useMemo(() => {
    const m = { critical: 0, high: 0, medium: 0, low: 0 };
    for (const f of findings) {
      if (f.severity in m) m[f.severity as keyof typeof m]++;
    }
    return m;
  }, [findings]);

  const sortedTasks = React.useMemo(
    () =>
      [...tasks]
        .sort((a, b) => (b.last_activity_unix ?? b.created_unix ?? 0) - (a.last_activity_unix ?? a.created_unix ?? 0))
        .slice(0, 5),
    [tasks],
  );

  const recentFindings = React.useMemo(
    () => [...findings].sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts)).slice(0, 6),
    [findings],
  );

  const recentActivity = React.useMemo(
    () =>
      [...activity]
        .filter((a) => a.kind !== "usage")
        .sort((a, b) => b.seq - a.seq)
        .slice(0, 6),
    [activity],
  );

  const totalAssets = React.useMemo(() => Object.values(assetCounts).reduce((a, b) => a + b, 0), [assetCounts]);

  // asset type breakdown
  const assetByType = React.useMemo(() => {
    return Object.entries(assetCounts)
      .filter(([, n]) => n > 0)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 8);
  }, [assetCounts]);

  const assetMax = assetByType[0]?.[1] ?? 1;

  // traffic status code breakdown
  const trafficByCodes = React.useMemo(() => {
    const m: Record<number, number> = {};
    for (const e of traffic) {
      const bucket = Math.floor(e.status / 100) * 100;
      m[bucket] = (m[bucket] ?? 0) + 1;
    }
    return Object.entries(m)
      .sort(([a], [b]) => Number(a) - Number(b))
      .map(([code, n]) => ({ code: Number(code), n }));
  }, [traffic]);

  const trafficMax = Math.max(...trafficByCodes.map((x) => x.n), 1);
  const recentTraffic = [...traffic].sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts)).slice(0, 5);

  // system
  const activeProfile = llmProfiles.find((p) => p.is_default);
  const enabledTools = tools.filter((t) => t.enabled);
  const pendingCount = pending.length;

  // ── token stats per LLM profile ──────────────────────────────────────────
  // tasks whose llm_profile_id is null/undefined used the active default profile
  const defaultProfileId = activeProfile ? Number(activeProfile.id) : null;

  // profile name → id, mapping llm_usage profile_name to the existing profile tabs.
  const profileIdByName = React.useMemo(() => {
    const m = new Map<string, number>();
    for (const p of llmProfiles) m.set(p.name, Number(p.id));
    return m;
  }, [llmProfiles]);

  type Bucket = { input: number; output: number; cacheRead: number; cacheWrite: number; taskCount: number };

  // Old: bucketed by profile (task.tokens from activity + conversation usage).
  const tokenByProfileOld = React.useMemo<Map<number | null, Bucket>>(() => {
    const m = new Map<number | null, Bucket>();
    const fold = (key: number | null, inp: number, out: number, cr: number, cw: number, addTask: boolean) => {
      const prev = m.get(key) ?? { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, taskCount: 0 };
      m.set(key, {
        input: prev.input + inp,
        output: prev.output + out,
        cacheRead: prev.cacheRead + cr,
        cacheWrite: prev.cacheWrite + cw,
        taskCount: prev.taskCount + (addTask ? 1 : 0),
      });
    };
    for (const t of tasks) {
      fold(
        t.llm_profile_id ?? defaultProfileId,
        t.tokens?.input_tokens ?? 0,
        t.tokens?.output_tokens ?? 0,
        t.tokens?.cache_read_tokens ?? 0,
        t.tokens?.cache_write_tokens ?? 0,
        true,
      );
    }
    for (const c of convTokens) {
      fold(
        c.llm_profile_id ?? defaultProfileId,
        c.input_tokens,
        c.output_tokens,
        c.cache_read_tokens,
        c.cache_write_tokens,
        false,
      );
    }
    return m;
  }, [tasks, convTokens, defaultProfileId]);

  // New: bucketed by profile (from the llm_usage global aggregate, exact per call).
  const tokenByProfileNew = React.useMemo<Map<number | null, Bucket>>(() => {
    const m = new Map<number | null, Bucket>();
    for (const p of usageStats?.by_profile ?? []) {
      // No matching profile (renamed/deleted/empty name) → falls into the default bucket, still counted in "All".
      const key = profileIdByName.get(p.profile_name) ?? defaultProfileId;
      const prev = m.get(key) ?? { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, taskCount: 0 };
      m.set(key, {
        input: prev.input + p.input_tokens,
        output: prev.output + p.output_tokens,
        cacheRead: prev.cacheRead + p.cache_read_tokens,
        cacheWrite: prev.cacheWrite + p.cache_write_tokens,
        taskCount: prev.taskCount + p.tasks,
      });
    }
    return m;
  }, [usageStats, profileIdByName, defaultProfileId]);

  const tokenByProfile = tokenVersion === "new" ? tokenByProfileNew : tokenByProfileOld;

  const displayedTokens = React.useMemo(() => {
    if (tokenTab === "all") {
      let input = 0,
        output = 0,
        cacheRead = 0,
        cacheWrite = 0,
        taskCount = 0;
      for (const v of tokenByProfile.values()) {
        input += v.input;
        output += v.output;
        cacheRead += v.cacheRead;
        cacheWrite += v.cacheWrite;
        taskCount += v.taskCount;
      }
      return { input, output, cacheRead, cacheWrite, taskCount };
    }
    const v = tokenByProfile.get(tokenTab as number | null);
    return v
      ? { input: v.input, output: v.output, cacheRead: v.cacheRead, cacheWrite: v.cacheWrite, taskCount: v.taskCount }
      : { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, taskCount: 0 };
  }, [tokenTab, tokenByProfile]);

  // Old daily: buckets each task/conversation's total by its creation date (approximate, not real daily spend).
  const dailyTokenDataOld = React.useMemo(() => {
    const now = new Date();
    now.setDate(now.getDate() - tokenDays);
    const cutoff = now.toISOString().slice(0, 10);
    const m = new Map<string, { input: number; output: number; cacheRead: number }>();
    const fold = (date: string, inp: number, out: number, cr: number) => {
      if (date < cutoff) return;
      const prev = m.get(date) ?? { input: 0, output: 0, cacheRead: 0 };
      m.set(date, { input: prev.input + inp, output: prev.output + out, cacheRead: prev.cacheRead + cr });
    };
    for (const t of tasks) {
      if (tokenTab !== "all" && (t.llm_profile_id ?? defaultProfileId) !== tokenTab) continue;
      fold(
        t.created_at.slice(0, 10),
        t.tokens?.input_tokens ?? 0,
        t.tokens?.output_tokens ?? 0,
        t.tokens?.cache_read_tokens ?? 0,
      );
    }
    for (const c of convTokens) {
      if (tokenTab !== "all" && (c.llm_profile_id ?? defaultProfileId) !== tokenTab) continue;
      fold(c.created_at.slice(0, 10), c.input_tokens, c.output_tokens, c.cache_read_tokens);
    }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, v]) => ({ date: date.slice(5), ...v }));
  }, [tasks, convTokens, tokenDays, tokenTab, defaultProfileId]);

  // New daily: real daily spend from llm_usage (ts is the actual call time).
  const dailyTokenDataNew = React.useMemo(() => {
    const now = new Date();
    now.setDate(now.getDate() - tokenDays);
    const cutoff = now.toISOString().slice(0, 10);
    const m = new Map<string, { input: number; output: number; cacheRead: number }>();
    for (const d of usageStats?.daily ?? []) {
      if (d.date < cutoff) continue;
      if (tokenTab !== "all" && (profileIdByName.get(d.profile_name) ?? defaultProfileId) !== tokenTab) continue;
      const prev = m.get(d.date) ?? { input: 0, output: 0, cacheRead: 0 };
      m.set(d.date, {
        input: prev.input + d.input_tokens,
        output: prev.output + d.output_tokens,
        cacheRead: prev.cacheRead + d.cache_read_tokens,
      });
    }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, v]) => ({ date: date.slice(5), ...v }));
  }, [usageStats, tokenDays, tokenTab, profileIdByName, defaultProfileId]);

  const dailyTokenData = tokenVersion === "new" ? dailyTokenDataNew : dailyTokenDataOld;

  // The "Token usage, 30 days" card: every profile from the llm_usage ledger, plus the last ten days for its mini bars.
  const tokens30 = React.useMemo(() => {
    const since = new Date();
    since.setDate(since.getDate() - 30);
    const cutoff = since.toISOString().slice(0, 10);
    const perDay = new Map<string, number>();
    let input = 0;
    let output = 0;
    let cacheRead = 0;
    for (const d of usageStats?.daily ?? []) {
      if (d.date < cutoff) continue;
      input += d.input_tokens;
      output += d.output_tokens;
      cacheRead += d.cache_read_tokens;
      perDay.set(d.date, (perDay.get(d.date) ?? 0) + d.input_tokens + d.output_tokens);
    }
    const days = [...perDay.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-10)
      .map(([, v]) => v);
    return { input, output, cacheRead, total: input + output, days };
  }, [usageStats]);

  // activity kind label
  function kindLabel(a: Activity): string {
    if (a.kind === "tool_use") return a.tool ?? t("tool_use");
    if (a.kind === "tool_result") return t("tool_result");
    return t(a.kind);
  }

  // ── render ────────────────────────────────────────────────────────────────

  const hitPct = displayedTokens.input > 0 ? Math.round((displayedTokens.cacheRead / displayedTokens.input) * 100) : 0;
  const tokenTotal = displayedTokens.input + displayedTokens.output;
  const eventCount = activity.filter((a) => a.kind !== "usage").length;

  return (
    <div className="flex flex-1 flex-col gap-4 pb-6">
      {/* ── Greeting ── */}
      <div className="flex flex-wrap items-end justify-between gap-3 pt-1 pb-1.5">
        <div>
          <h1 className="font-extrabold text-[clamp(1.625rem,3.2vw,2.125rem)] leading-[1.08] tracking-[-0.03em]">
            {greeting(currentUser.name)}
          </h1>
          <p className="mt-1.5 flex flex-wrap items-center gap-2 text-muted-foreground text-sm">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full bg-primary/15 py-[3px] pr-2.5 pl-2 font-semibold text-xs",
                TONE.orange,
              )}
            >
              <i className="auth-ping size-[7px] rounded-full bg-primary" />
              {t("Live")}
            </span>
            {company ? t("Status of the selected company") : t("System-wide status across all companies")}
          </p>
        </div>
      </div>

      {/* ── Key figures ── */}
      <section
        aria-label={t("Overview")}
        className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-3.5"
      >
        <StatCard
          hot
          icon={TargetIcon}
          label={t("Active tasks")}
          value={tasksByStatus.running ?? 0}
          suffix={`/ ${tasks.length}`}
        >
          {tasks.length === 0 ? <span>{t("No tasks")}</span> : null}
          {(tasksByStatus.running ?? 0) > 0 && (
            <Foot className="text-[#D3DAE6]" dotClassName="bg-[#93A8CC]">
              {t("Exploring {count}", { count: tasksByStatus.running })}
            </Foot>
          )}
          {(tasksByStatus.paused ?? 0) > 0 && (
            <Foot className="text-[#D3DAE6]" dotClassName="bg-[#E5B862]">
              {t("Paused {count}", { count: tasksByStatus.paused })}
            </Foot>
          )}
          {(tasksByStatus.done ?? 0) > 0 && (
            <Foot className="text-[#D3DAE6]" dotClassName="bg-[#62C99A]">
              {t("Completed {count}", { count: tasksByStatus.done })}
            </Foot>
          )}
        </StatCard>
        <StatCard icon={BugIcon} label={t("Confirmed findings")} value={findings.length}>
          <Foot className={TONE.critical}>{t("Critical {count}", { count: findingsBySev.critical })}</Foot>
          <Foot className={TONE.high}>{t("High {count}", { count: findingsBySev.high })}</Foot>
          <Foot className={TONE.medium}>{t("Medium {count}", { count: findingsBySev.medium })}</Foot>
          <Foot className={TONE.low}>{t("Low {count}", { count: findingsBySev.low })}</Foot>
        </StatCard>
        <StatCard icon={NetworkIcon} label={t("Asset nodes")} value={totalAssets}>
          <span>{t("Shared across tasks")}</span>
        </StatCard>
        <StatCard icon={ActivityIcon} label={t("Traffic exchanges")} value={traffic.length}>
          {settings?.traffic_capture ? (
            <Foot className={TONE.orange} dotClassName="auth-ping rounded-full">
              {t("Recording now")}
            </Foot>
          ) : (
            <Link href="/system/settings" className={cn("hover:underline", TONE.medium)}>
              {t("Capture is off · required for provable findings")}
            </Link>
          )}
        </StatCard>
        <StatCard
          icon={ZapIcon}
          label={t("Token usage, 30 days")}
          value={tokens30.total > 0 ? formatTokens(tokens30.total) : "—"}
          mini={tokens30.days}
        >
          {tokens30.total === 0 ? (
            <span>{t("No data")}</span>
          ) : (
            <>
              <span>
                {t("In {input}, cache {cache}", {
                  input: formatTokens(tokens30.input),
                  cache: formatTokens(tokens30.cacheRead),
                })}
              </span>
              <span>{t("Out {output}", { output: formatTokens(tokens30.output) })}</span>
            </>
          )}
        </StatCard>
      </section>

      {/* ── LLM token usage ── */}
      <section aria-label={t("LLM token usage")} className={CARD}>
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 font-bold text-[15px]">
            <ZapIcon className={cn("size-[17px]", TONE.blue)} />
            {t("LLM token usage")}
            {/* Data source: old = activity stats (includes historical tasks), new = the llm_usage metering ledger (exact, only since it was enabled) */}
            <Segmented
              className="ml-1.5"
              value={tokenVersion}
              onChange={(v) => dispatch({ type: "tokenViewChanged", patch: { version: v } })}
              options={[
                {
                  value: "old",
                  label: t("Old"),
                  title: t(
                    "Old: from activity stats (includes historical tasks); aborted runs are not counted and it cannot break down by model",
                  ),
                },
                {
                  value: "new",
                  label: t("New"),
                  title: t(
                    "New: from the llm_usage metering ledger, exact per call and including aborted runs; only covers data since it was enabled",
                  ),
                },
              ]}
            />
            <span className="font-mono font-normal text-[13px] text-muted-foreground">
              {tokenVersion === "new" ? "llm_usage" : "activity"}
            </span>
          </div>
          <div role="tablist" className="flex flex-wrap gap-1.5">
            <ProfileTab
              selected={tokenTab === "all"}
              onClick={() => dispatch({ type: "tokenViewChanged", patch: { tab: "all" } })}
            >
              {t("All profiles")}
            </ProfileTab>
            {llmProfiles.map((p) => {
              const key = Number(p.id);
              const hasData = tokenByProfile.has(key) || (p.is_default && tokenByProfile.has(defaultProfileId));
              const resolvedKey = tokenByProfile.has(key) ? key : p.is_default ? defaultProfileId : key;
              return (
                <ProfileTab
                  key={p.id}
                  selected={tokenTab === resolvedKey}
                  dim={!hasData}
                  onClick={() => dispatch({ type: "tokenViewChanged", patch: { tab: resolvedKey } })}
                >
                  {p.name}
                  {p.is_default && (
                    <em
                      className={cn(
                        "rounded-[5px] px-1.5 py-px font-normal text-[11px] not-italic",
                        tokenTab === resolvedKey ? "bg-white/15 text-[#FFD0B0]" : cn("bg-primary/20", TONE.orange),
                      )}
                    >
                      {t("Default")}
                    </em>
                  )}
                </ProfileTab>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 min-[1000px]:grid-cols-[260px_minmax(0,1fr)]">
          {/* Left: key metrics */}
          <div>
            <div className="text-[13px] text-muted-foreground">{t("Total (input+output)")}</div>
            <div className="font-extrabold text-[44px] leading-none tracking-[-0.04em] tabular-nums">
              {formatTokens(tokenTotal) || "—"}
            </div>
            <div className="mt-1.5 text-[13px] text-muted-foreground">
              {t("{count} tasks", { count: displayedTokens.taskCount })}
            </div>
            <div className="my-[22px] mb-[18px] grid gap-3.5">
              {[
                // input already includes cache; three non-overlapping parts: uncached input + cache hits + output = total.
                {
                  label: t("Input (uncached)"),
                  value: displayedTokens.input - displayedTokens.cacheRead,
                  color: "var(--chart-2)",
                },
                { label: t("Cache hits"), value: displayedTokens.cacheRead, color: "var(--chart-3)" },
                { label: t("Output"), value: displayedTokens.output, color: "var(--primary)" },
              ].map(({ label, value, color }) => (
                <div key={label}>
                  <div className="mb-1.5 flex justify-between text-[13px] text-muted-foreground">
                    <span>{label}</span>
                    <b className="font-bold text-foreground tabular-nums">{formatTokens(value)}</b>
                  </div>
                  <Track pct={tokenTotal > 0 ? (value / tokenTotal) * 100 : 0} color={color} className="h-2" />
                </div>
              ))}
            </div>
            <div className="flex items-center gap-3.5 rounded-xl bg-muted px-3.5 py-3">
              <div
                aria-hidden
                className="grid size-[52px] flex-none place-items-center rounded-full"
                style={{
                  background: `conic-gradient(var(--primary) ${hitPct}%, color-mix(in oklab, var(--chart-3) 35%, transparent) 0)`,
                }}
              >
                <span className="size-[38px] rounded-full bg-muted" />
              </div>
              <div>
                <b className="block font-extrabold text-xl tabular-nums">{hitPct}%</b>
                <span className="text-[13px] text-muted-foreground">{t("Cache hit rate")}</span>
              </div>
            </div>
          </div>

          {/* Right: daily stacked bars */}
          <div className="flex min-h-0 min-w-0 flex-col">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap gap-3.5 text-[13px] text-muted-foreground">
                {(["input", "output", "cacheRead"] as const).map((k) => (
                  <span key={k} className="flex items-center gap-1.5">
                    <i className="size-2.5 rounded-[3px]" style={{ background: dailyTrendConfig[k].color }} />
                    {dailyTrendConfig[k].label}
                  </span>
                ))}
              </div>
              <Segmented
                value={tokenDays}
                onChange={(days) => dispatch({ type: "tokenViewChanged", patch: { days } })}
                options={[
                  { value: 7, label: t("7d") },
                  { value: 30, label: t("30d") },
                  { value: 90, label: t("3mo") },
                  { value: 180, label: t("6mo") },
                  { value: 365, label: t("1y") },
                ]}
              />
            </div>

            {dailyTokenData.length === 0 ? (
              <div className="grid h-[250px] place-items-center rounded-[14px] bg-muted text-muted-foreground text-sm">
                {t("No data")}
              </div>
            ) : (
              <ChartContainer config={dailyTrendConfig} className="h-[250px] w-full">
                <BarChart data={dailyTokenData} margin={{ top: 4, right: 4, bottom: 0, left: 0 }} maxBarSize={56}>
                  <CartesianGrid vertical={false} />
                  <XAxis
                    dataKey="date"
                    tickLine={false}
                    axisLine={false}
                    tick={{ fontSize: 11.5 }}
                    tickMargin={8}
                    interval="preserveStartEnd"
                  />
                  <YAxis
                    tickFormatter={(v) => formatTokens(Number(v))}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fontSize: 12 }}
                    width={44}
                  />
                  <ChartTooltip
                    cursor={false}
                    content={
                      <ChartTooltipContent
                        indicator="line"
                        formatter={(value, name) => (
                          <div className="flex w-full items-center justify-between gap-4">
                            <span>
                              {(dailyTrendConfig as Record<string, { label: string }>)[String(name)]?.label ??
                                String(name)}
                            </span>
                            <span className="font-mono font-semibold tabular-nums">{formatTokens(Number(value))}</span>
                          </div>
                        )}
                      />
                    }
                  />
                  <Bar dataKey="cacheRead" stackId="1" fill="var(--color-cacheRead)" radius={[0, 0, 2, 2]} />
                  <Bar dataKey="output" stackId="1" fill="var(--color-output)" />
                  <Bar dataKey="input" stackId="1" fill="var(--color-input)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ChartContainer>
            )}
          </div>
        </div>
      </section>

      {/* ── Activity feed | Latest findings ── */}
      <div className="grid grid-cols-1 gap-4 min-[1100px]:grid-cols-2">
        <section aria-label={t("Activity feed")} className={CARD}>
          <CardHead icon={ActivityIcon} title={t("Activity feed")}>
            <span className="text-[13px] text-muted-foreground tabular-nums">
              {t("{count} events", { count: eventCount })}
            </span>
            <MoreLink href="/function/tasks">{t("View tasks")}</MoreLink>
          </CardHead>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {(["tool_use", "tool_result", "text", "thinking", "result"] as const).map((kind) => {
              const count = activity.filter((a) => a.kind === kind).length;
              if (count === 0) return null;
              return (
                <span
                  key={kind}
                  className="inline-flex gap-1.5 rounded-[7px] bg-muted px-[9px] py-[3px] text-[12.5px] text-muted-foreground"
                >
                  {t(kind)} <b className="text-foreground">{count}</b>
                </span>
              );
            })}
          </div>
          <div>
            {recentActivity.length === 0 ? (
              <div className="py-6 text-center text-muted-foreground text-sm">{t("No activity records")}</div>
            ) : (
              recentActivity.map((a) => (
                <div key={a.seq} className="flex gap-3 border-t py-[11px] first:border-t-0">
                  <span
                    className={cn(
                      "min-w-[84px] flex-none self-start rounded-[7px] px-2 py-[3px] text-center font-medium font-mono text-xs",
                      workerTone(a.worker),
                    )}
                  >
                    {a.worker}
                  </span>
                  <div className="min-w-0 flex-1">
                    <b className="block font-semibold text-sm">{kindLabel(a)}</b>
                    <p className="truncate text-[13px] text-muted-foreground">{a.summary}</p>
                  </div>
                  <div className="flex-none text-end text-muted-foreground text-xs">
                    <span className="inline-block rounded-full px-[7px] py-px text-[11.5px] ring-1 ring-border ring-inset">
                      {t(a.kind)}
                    </span>
                    <div className="mt-1 tabular-nums">{fmtRel(a.ts)}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        <section aria-label={t("Latest findings")} className={CARD}>
          <CardHead icon={BugIcon} title={t("Latest findings")}>
            <MoreLink href="/function/findings">{t("All findings")}</MoreLink>
          </CardHead>
          <div>
            {recentFindings.length === 0 ? (
              <div className="py-6 text-center text-muted-foreground text-sm">{t("No findings")}</div>
            ) : (
              recentFindings.map((f) => (
                <div
                  key={f.id}
                  className="-mx-2.5 flex items-start gap-3 rounded-[10px] border-t px-2.5 py-3 transition-colors first:border-t-0 hover:bg-muted"
                >
                  <SeverityPill severity={f.severity} />
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-baseline gap-2">
                      <b className="shrink-0 font-bold text-sm">{f.vulnclass}</b>
                      {f.task_description && (
                        <small className="truncate text-[12.5px] text-muted-foreground">{f.task_description}</small>
                      )}
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[13px] text-muted-foreground">{f.summary}</p>
                  </div>
                  <time className="flex-none text-muted-foreground text-xs tabular-nums">{fmtRel(f.ts)}</time>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* ── Tasks ── */}
      <section aria-label={t("Tasks")} className={cn(CARD, "overflow-hidden p-0")}>
        <div className="flex items-center justify-between border-b px-[18px] py-4">
          <div className="flex items-center gap-2 font-bold text-[15px]">
            <ClockIcon className={cn("size-[17px]", TONE.blue)} />
            {t("Tasks")}
          </div>
          <div className="flex items-center gap-3.5">
            <span className="text-[13px] text-muted-foreground">{t("{count} tasks", { count: tasks.length })}</span>
            <MoreLink href="/function/tasks">{t("All tasks")}</MoreLink>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                {[t("Task"), t("Status"), t("Engine"), t("Goal progress"), t("In flight"), t("Last activity")].map(
                  (h) => (
                    <th
                      key={h}
                      className="whitespace-nowrap bg-muted px-[18px] py-2.5 text-start font-semibold text-[12.5px] text-muted-foreground"
                    >
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {sortedTasks.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-[18px] py-6 text-center text-muted-foreground">
                    {t("No tasks")}
                  </td>
                </tr>
              ) : (
                sortedTasks.map((task) => (
                  <tr key={task.id} className="border-t transition-colors hover:bg-muted">
                    <td className="max-w-xs px-[18px] py-[13px]">
                      <Link href={`/function/tasks/detail?id=${task.id}`} className="group block">
                        <span className="block truncate font-bold group-hover:underline">
                          {task.name || task.description}
                        </span>
                        <span className="mt-0.5 block font-mono text-muted-foreground text-xs">{task.id}</span>
                      </Link>
                    </td>
                    <td className="px-[18px] py-[13px]">
                      <StatusBadge
                        domain="task"
                        value={task.status}
                        dot
                        className="rounded-full border-0 px-2.5 py-[3px] font-semibold text-[12.5px]"
                      />
                    </td>
                    <td className="px-[18px] py-[13px]">
                      <span
                        className={cn(
                          "font-medium font-mono text-[12.5px]",
                          task.engine_mode === "exploring" ? TONE.orange : "text-muted-foreground",
                        )}
                      >
                        {statusMeta("engine", task.engine_mode ?? "idle").label}
                      </span>
                    </td>
                    <td className="px-[18px] py-[13px]">
                      {task.goals_total ? (
                        <div className="flex items-center gap-2.5">
                          <Track
                            pct={((task.goals_met ?? 0) / task.goals_total) * 100}
                            color={(task.goals_met ?? 0) >= task.goals_total ? "var(--chart-4)" : "var(--chart-2)"}
                            className="h-1.5 w-[90px]"
                          />
                          <span className="text-[13px] text-muted-foreground tabular-nums">
                            {task.goals_met ?? 0}/{task.goals_total}
                          </span>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-[18px] py-[13px] tabular-nums">
                      {(task.in_flight ?? 0) > 0 ? (
                        <span className="font-semibold">{task.in_flight}</span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-[18px] py-[13px] text-muted-foreground tabular-nums">
                      {fmtRel(task.last_activity_unix ?? task.created_unix)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* ── Asset distribution | Traffic status codes | System status ── */}
      <div className="grid grid-cols-1 gap-4 min-[1100px]:grid-cols-3">
        <section aria-label={t("Asset distribution")} className={CARD}>
          <CardHead icon={NetworkIcon} title={t("Asset distribution")}>
            <span className="text-[13px] text-muted-foreground">{t("By type")}</span>
          </CardHead>
          {assetByType.length === 0 ? (
            <div className="py-6 text-center text-muted-foreground text-sm">{t("No asset data")}</div>
          ) : (
            assetByType.map(([type, count], index) => (
              <div
                key={type}
                className="mb-2.5 grid grid-cols-[86px_minmax(0,1fr)_44px] items-center gap-2.5 text-[13px]"
              >
                <span className="truncate text-muted-foreground">{ASSET_TYPE_LABELS[type] ?? type}</span>
                <Track
                  pct={(count / assetMax) * 100}
                  color={ASSET_COLORS[index % ASSET_COLORS.length]}
                  className="h-2.5"
                />
                <b className="text-end font-bold tabular-nums">{count}</b>
              </div>
            ))
          )}
          <div className="mt-3.5 border-t pt-3 text-[13px] text-muted-foreground">
            {t("{count} nodes in total", { count: totalAssets })}
          </div>
        </section>

        <section aria-label={t("Traffic status codes")} className={CARD}>
          <CardHead icon={ActivityIcon} title={t("Traffic status codes")}>
            <span className="text-[13px] text-muted-foreground tabular-nums">
              {t("{count} requests", { count: traffic.length })}
            </span>
          </CardHead>
          {trafficByCodes.length === 0 ? (
            <div className="py-6 text-center text-muted-foreground text-sm">{t("No traffic data")}</div>
          ) : (
            <>
              <div className="mb-3.5 flex h-[120px] items-end gap-2.5">
                {trafficByCodes.map(({ code, n }) => (
                  <div key={code} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                    <small className="text-muted-foreground text-xs tabular-nums">{n}</small>
                    <div
                      className="w-full rounded-t-lg rounded-b-[3px]"
                      style={{ height: `${Math.max(4, (n / trafficMax) * 80)}px`, background: statusFill(code) }}
                    />
                    <b className={cn("font-medium font-mono text-[13px]", statusTone(code))}>{code}</b>
                  </div>
                ))}
              </div>
              <div className="mb-1 text-[13px] text-muted-foreground">{t("Recent requests")}</div>
              {recentTraffic.map((e) => (
                <div key={e.id} className="flex items-center gap-2 py-1.5 text-[13px]">
                  <span
                    className={cn(
                      "w-[46px] flex-none rounded-md bg-current/12 py-px text-center font-medium font-mono text-[11.5px]",
                      e.method === "GET" ? TONE.ok : TONE.blue,
                    )}
                  >
                    {e.method}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-muted-foreground">
                    <b className="font-medium text-foreground">{e.host}</b>
                    {e.url.replace(/^https?:\/\/[^/]+/, "")}
                  </span>
                  <span className={cn("font-medium font-mono text-[12.5px]", statusTone(e.status))}>{e.status}</span>
                </div>
              ))}
            </>
          )}
        </section>

        <section aria-label={t("System status")} className={CARD}>
          <CardHead icon={ShieldCheckIcon} title={t("System status")} />
          <SystemRow label={t("LLM config")}>
            <Pill className={stats?.llm_configured ? TONE.ok : TONE.critical}>
              {stats?.llm_configured ? t("Configured") : t("Not configured")}
            </Pill>
          </SystemRow>
          <SystemRow label={t("Traffic capture")}>
            <Pill
              className={settings?.traffic_capture ? TONE.orange : TONE.medium}
              dotClassName={settings?.traffic_capture ? "auth-ping" : undefined}
            >
              {settings?.traffic_capture ? t("Recording") : t("Off")}
            </Pill>
          </SystemRow>
          {settings && !settings.traffic_capture && (
            <p className={cn("-mt-1 mb-2 px-1 text-xs leading-relaxed", TONE.medium)}>
              {t(
                "Traffic capture is off: findings stay recorded, but captured HTTP traffic is required for provable findings.",
              )}{" "}
              <Link href="/system/settings" className="underline">
                {t("Enable in settings")}
              </Link>
            </p>
          )}
          {activeProfile && (
            <SystemRow label={t("Active model")}>
              <span className="truncate font-mono text-[12.5px]">{activeProfile.model}</span>
            </SystemRow>
          )}
          {pendingCount > 0 ? (
            <>
              <div className={cn("mt-3.5 font-bold text-[13px]", TONE.orange)}>
                {t("Pending approvals ({count})", { count: pendingCount })}
              </div>
              {pending.slice(0, 3).map((p) => (
                <Link
                  key={p.id}
                  href="/system/intercept/approvals"
                  className="mt-2 flex items-center gap-2.5 rounded-xl bg-[color-mix(in_oklab,var(--primary)_8%,var(--card))] px-3 py-2.5 ring-1 ring-primary/30 ring-inset transition-colors hover:bg-primary/15"
                >
                  <div className="min-w-0 flex-1">
                    <b className="block truncate font-medium font-mono text-[13px]">{p.tool_name}</b>
                    <small className="text-muted-foreground text-xs">{p.agent_name}</small>
                  </div>
                  <ArrowUpRightIcon className={cn("size-4 flex-none", TONE.orange)} />
                </Link>
              ))}
              {pendingCount > 3 && (
                <Link
                  href="/system/intercept/approvals"
                  className="mt-2 block text-center text-[13px] text-muted-foreground hover:text-foreground"
                >
                  {t("{count} more…", { count: pendingCount - 3 })}
                </Link>
              )}
            </>
          ) : (
            <div className="mt-2 grid place-items-center gap-1.5 rounded-xl bg-muted p-[18px] text-center text-[13px] text-muted-foreground">
              <ShieldCheckIcon className={cn("size-[22px]", TONE.ok)} />
              {t("No pending interception approvals")}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
