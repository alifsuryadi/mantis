"use client";

import * as React from "react";

import { ArrowUpIcon, Loader2Icon, PauseIcon, PlayIcon, SearchIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";

import { PageTitle } from "@/components/page-title";
import { ScrollToEndArea } from "@/components/scroll-to-bottom-button";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { t } from "@/i18n";
import { openSSE } from "@/lib/api";
import { apiFetch, errorMessage } from "@/lib/api-fetch";
import { MOCK } from "@/lib/mock/enabled";
import type { LogLine } from "@/lib/types";
import { cn } from "@/lib/utils";

import { HISTORY_LINES_MAX, initialLogsPageState, logsPageReducer } from "./_state/logs-page.reducer";

const HISTORY_PAGE_SIZE = 200;
const LIVE_BATCH_SIZE = 200;
const LIVE_BATCH_MS = 40;

// Mock demo: no backend SSE, so stuff in a few sample log lines.
const MOCK_LOGS: LogLine[] = [
  {
    seq: 1,
    ts: "2026-11-14T03:55:00Z",
    level: "info",
    tag: "engine",
    text: "Mantis v0.6.0 backend listening on :8787 (workers=3)",
  },
  {
    seq: 2,
    ts: "2026-11-14T03:55:01Z",
    level: "info",
    tag: "config",
    text: "LLM configured from DB: anthropic / claude-opus-4-8",
  },
  {
    seq: 3,
    ts: "2026-11-14T03:56:10Z",
    level: "info",
    tag: "planner",
    text: "task t-acme-web: planning round 3, generated intent i-4",
  },
  {
    seq: 4,
    ts: "2026-11-14T03:57:00Z",
    level: "warn",
    tag: "guard",
    text: "block bash: target out of bounds, out.evil.example is not in scope",
  },
  {
    seq: 5,
    ts: "2026-11-14T03:57:30Z",
    level: "info",
    tag: "work#1",
    text: "report_finding: Default Credentials (high) saved to database",
  },
  {
    seq: 6,
    ts: "2026-11-14T03:58:20Z",
    level: "error",
    tag: "work#3",
    text: "intercept: mysqldump matched a destructive rule, awaiting manual approval",
  },
];

// Text colours on the dark log box; info lines keep the box's own colours.
const levelTone: Record<LogLine["level"], string | undefined> = {
  info: undefined,
  warn: "text-[#E5B862]",
  error: "text-[#FF8B6E]",
};

function fmtTime(ts: string) {
  const d = new Date(ts);
  if (isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export default function LogsPage() {
  const [state, dispatch] = React.useReducer(logsPageReducer, initialLogsPageState);
  const { lines, paused, beforeId, hasMore } = state;
  const { q, level } = state.filters;
  const loadingHistory = state.requests.history.pending;
  const pausedRef = React.useRef(false);
  pausedRef.current = paused;
  const pending = React.useRef<LogLine[]>([]);
  const historyRequest = React.useRef<AbortController | null>(null);

  // Live tail via SSE. on connect, replays whatever is in the ring (includes
  // DB-restored history from the last 100 rows written before restart).
  React.useEffect(() => {
    if (MOCK) {
      dispatch({ type: "linesReplaced", lines: MOCK_LOGS });
      return;
    }
    const es = openSSE("/api/logs/stream?since=0");
    // Bound the queue even when a background tab throttles timers.
    let timer: ReturnType<typeof setTimeout> | undefined;
    function flush() {
      clearTimeout(timer);
      timer = undefined;
      const batch = pending.current;
      pending.current = [];
      if (batch.length) dispatch({ type: "linesReceived", lines: batch });
    }
    es.onmessage = (e) => {
      if (pausedRef.current) return;
      try {
        const l = JSON.parse(e.data) as LogLine;
        pending.current.push(l);
        if (pending.current.length >= LIVE_BATCH_SIZE) flush();
        else timer ??= setTimeout(flush, LIVE_BATCH_MS);
      } catch {
        /* ignore malformed frame */
      }
    };
    return () => {
      es.close();
      clearTimeout(timer);
      pending.current = [];
      historyRequest.current?.abort();
    };
  }, []);

  function clearLogs() {
    pending.current = [];
    historyRequest.current?.abort();
    historyRequest.current = null;
    dispatch({ type: "cleared" });
  }

  async function loadOlderHistory() {
    if (!hasMore || historyRequest.current) return;
    const request = new AbortController();
    historyRequest.current = request;
    dispatch({ type: "request/started", key: "history" });
    try {
      const limit = Math.min(HISTORY_PAGE_SIZE, HISTORY_LINES_MAX - lines.length);
      const res = await apiFetch(`/logs/history?before=${beforeId}&limit=${limit}`, { signal: request.signal });
      if (!res.ok) throw new Error(await errorMessage(res, `${t("Failed to load")} (HTTP ${res.status})`));
      const data = (await res.json()) as { items: LogLine[]; has_more: boolean };
      if (request.signal.aborted) return;
      dispatch({ type: "olderLoaded", items: data.items ?? [], hasMore: data.has_more ?? false });
    } catch (reason) {
      if (request.signal.aborted) return;
      // A 403 ForbiddenError carries the server message; a network failure carries its own.
      toast.error((reason as Error)?.message ?? String(reason));
    } finally {
      if (historyRequest.current === request) {
        historyRequest.current = null;
        dispatch({ type: "request/finished", key: "history" });
      }
    }
  }

  const filtered = React.useMemo(() => {
    const needle = q.trim().toLowerCase();
    return lines.filter(
      (l) =>
        (level === "all" || l.level === level) &&
        (!needle || l.text.toLowerCase().includes(needle) || l.tag.toLowerCase().includes(needle)),
    );
  }, [lines, q, level]);

  const counts = React.useMemo(() => {
    let warn = 0,
      error = 0;
    for (const l of lines) {
      if (l.level === "warn") warn++;
      else if (l.level === "error") error++;
    }
    return { warn, error, total: lines.length };
  }, [lines]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 md:gap-5">
      <div className="min-w-0">
        <PageTitle>{t("System logs")}</PageTitle>
        <p className="mt-2 max-w-3xl text-[14.5px] text-muted-foreground">
          {t("Live backend log stream (planner, worker, database, traffic…).")}
        </p>
      </div>

      {/* On md+ the card fills the screen and the log box scrolls inside it; below md the box is capped at 70% of
          the screen. */}
      <Card className="flex flex-col gap-0 overflow-hidden py-0 md:h-[calc(100vh-15.5rem)] md:min-h-[24rem]">
        <div className="flex shrink-0 flex-wrap items-center gap-2.5 border-b px-4 py-3.5">
          <InputGroup className="h-10 w-full rounded-[11px] sm:max-w-[260px]">
            <InputGroupInput
              type="search"
              placeholder={t("Filter (text / tag)…")}
              aria-label={t("Filter (text / tag)…")}
              value={q}
              onChange={(e) => dispatch({ type: "queryChanged", q: e.target.value })}
            />
            <InputGroupAddon>
              <SearchIcon aria-hidden="true" />
            </InputGroupAddon>
          </InputGroup>
          <div className="flex flex-wrap gap-1.5">
            {(["all", "info", "warn", "error"] as const).map((lv) => (
              <button
                key={lv}
                type="button"
                aria-pressed={level === lv}
                className={cn(
                  "h-[34px] rounded-full px-3 font-semibold text-[13px] text-muted-foreground ring-1 ring-border ring-inset transition-colors hover:text-foreground",
                  "aria-pressed:bg-sidebar aria-pressed:text-white aria-pressed:ring-0 dark:aria-pressed:ring-1 dark:aria-pressed:ring-white/10",
                )}
                onClick={() => dispatch({ type: "levelChanged", level: lv })}
              >
                {lv === "all" ? t("All") : t(lv)}
              </button>
            ))}
          </div>
          <span className="text-[13px] text-muted-foreground tabular-nums">
            {t("{count} lines", { count: counts.total })} ·{" "}
            <span className="text-amber-600 dark:text-amber-400">{t("{count} warnings", { count: counts.warn })}</span>{" "}
            · <span className="text-red-600 dark:text-red-400">{t("{count} errors", { count: counts.error })}</span>
          </span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Button
              variant={paused ? "default" : "outline"}
              className="h-9 rounded-[10px] px-3 font-semibold text-[13px]"
              aria-pressed={paused}
              onClick={() => dispatch({ type: "pauseToggled" })}
            >
              {paused ? <PlayIcon /> : <PauseIcon />}
              {paused ? t("Resume") : t("Pause")}
            </Button>
            <Button variant="outline" className="h-9 rounded-[10px] px-3 font-semibold text-[13px]" onClick={clearLogs}>
              <Trash2Icon />
              {t("Clear")}
            </Button>
          </div>
        </div>

        {hasMore && (
          <button
            type="button"
            className="flex min-h-9 w-full shrink-0 items-center justify-center gap-1.5 border-b font-semibold text-[12.5px] text-blue-700 transition-colors hover:bg-muted disabled:opacity-60 dark:text-blue-300"
            disabled={loadingHistory}
            onClick={loadOlderHistory}
          >
            {loadingHistory ? <Loader2Icon className="size-3.5 animate-spin" /> : <ArrowUpIcon className="size-3.5" />}
            {loadingHistory ? t("Loading…") : t("Load older logs")}
          </button>
        )}

        <ScrollToEndArea
          autoScroll={!paused}
          contentKey={filtered}
          className="min-h-[260px] flex-1 bg-sidebar max-md:max-h-[70vh]"
          viewportClassName="py-2 font-mono text-[12.5px] leading-[1.7] scrollbar-thin scrollbar-track-transparent"
        >
          {filtered.length === 0 ? (
            <p className="py-12 text-center font-sans text-[#8C97AB] text-sm">{t("No logs yet.")}</p>
          ) : (
            filtered.map((l) => {
              const body =
                l.tag && l.text.startsWith("[" + l.tag + "]") ? l.text.slice(l.tag.length + 2).trimStart() : l.text;
              return (
                <div
                  key={l.seq}
                  className="grid grid-cols-1 gap-x-3 px-4 py-0.5 text-[#D7DEEA] hover:bg-white/5 sm:grid-cols-[150px_80px_minmax(0,1fr)]"
                >
                  <time className="text-[#8C97AB] tabular-nums">{fmtTime(l.ts)}</time>
                  <b className={cn("truncate font-medium", levelTone[l.level] ?? "text-[#93A8CC]")} title={l.tag}>
                    {l.tag}
                  </b>
                  <span className={cn("min-w-0 whitespace-pre-wrap break-words", levelTone[l.level])}>{body}</span>
                </div>
              );
            })
          )}
        </ScrollToEndArea>
      </Card>
    </div>
  );
}
