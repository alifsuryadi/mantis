"use client";

import * as React from "react";

import { ActivityIcon, ChevronLeftIcon, ChevronRightIcon, Loader2Icon, SearchIcon, TerminalIcon } from "lucide-react";

import { CONSOLE_TABLE_CLASS, type StatCardItem, StatCards, TABLE_SCROLL_CLASS } from "@/components/console-ui";
import { PageTitle } from "@/components/page-title";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useRecordHistory } from "@/hooks/use-record-history";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { formatShortDateTime } from "@/lib/format";
import type { CommandRecord } from "@/lib/types";
import { cn } from "@/lib/utils";

import { commandsPageReducer, initialCommandsPageState } from "./_state/commands-page.reducer";

// toolInput renders a tool's raw input for display. Bash's {"command":"..."} is
// unwrapped to the bare command; other tools show their pretty-printed JSON args.
function toolInput(raw: string): string {
  try {
    const obj = JSON.parse(raw);
    if (obj && typeof obj.command === "string") return obj.command;
    return JSON.stringify(obj, null, 2);
  } catch {
    /* not JSON */
  }
  return raw;
}

// truncate clips a string to maxLen characters.
function truncate(s: string, maxLen: number): string {
  const first = s.split("\n")[0]; // single-line preview
  if (first.length <= maxLen) return first;
  return first.slice(0, maxLen) + "…";
}

const PAGE_SIZES = [25, 50, 100];
const CMD_MAX_LEN = 120;
const SUCCESS_TEXT = "text-emerald-600 dark:text-emerald-400";
const FAILED_TEXT = "text-red-600 dark:text-red-400";

// ResultPill shows whether a tool call succeeded, as a coloured pill with a dot.
function ResultPill({ failed }: { failed: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-[3px] font-semibold text-[12px]",
        failed
          ? "bg-red-500/12 text-red-700 dark:text-red-300"
          : "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
      )}
    >
      <span className={cn("size-1.5 rounded-full", failed ? "bg-red-500" : "bg-emerald-500")} />
      {failed ? t("Failed") : t("Success")}
    </span>
  );
}

export default function CommandsPage() {
  const [state, dispatch] = React.useReducer(commandsPageReducer, initialCommandsPageState);
  const { filters, pagination, list, stats } = state;
  const { page, size } = pagination;
  // Selected execution is tracked in the URL (back/forward) and synced into the reducer.
  const [urlSelected, setUrlSelected] = useRecordHistory<CommandRecord>("command", list.items);
  React.useEffect(() => {
    dispatch({ type: "selected", command: urlSelected });
  }, [urlSelected]);
  const selected = urlSelected;
  const selectCommand = React.useCallback(
    (command: CommandRecord | null) => {
      setUrlSelected(command);
      dispatch({ type: "selected", command });
    },
    [setUrlSelected],
  );

  // Debounce search input.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the reducer reads the latest query; re-arm on every keystroke.
  React.useEffect(() => {
    const t = setTimeout(() => dispatch({ type: "queryDebounced" }), 300);
    return () => clearTimeout(t);
  }, [filters.query]);

  // Load data. Filter changes reset the page inside the reducer, so this runs once per change.
  React.useEffect(() => {
    let alive = true;
    dispatch({ type: "list/loadStarted" });
    api
      .commands({ task: filters.task || undefined, q: filters.debouncedQuery || undefined, page, size })
      .then((r) => {
        if (!alive) return;
        dispatch({ type: "list/loaded", items: r.commands ?? [], total: r.total ?? 0 });
      })
      .catch(() => {
        if (!alive) return;
        dispatch({ type: "list/loaded", items: [], total: 0 });
      })
      .finally(() => alive && dispatch({ type: "list/loadFinished" }));
    return () => {
      alive = false;
    };
  }, [page, size, filters.debouncedQuery, filters.task]);

  // Stats follow the filters and describe the same set of records as the table (without pagination).
  // They feed the summary cards, so they load with the page rather than only when the drawer opens.
  React.useEffect(() => {
    let alive = true;
    dispatch({ type: "statsLoadStarted" });
    api
      .commandStats({ task: filters.task || undefined, q: filters.debouncedQuery || undefined })
      .then((r) => alive && dispatch({ type: "statsLoaded", items: r.stats ?? [] }))
      .catch(() => alive && dispatch({ type: "statsLoaded", items: [] }))
      .finally(() => alive && dispatch({ type: "statsLoadFinished" }));
    return () => {
      alive = false;
    };
  }, [filters.debouncedQuery, filters.task]);

  const { items: commands, total, loading } = list;
  const statsTotal = stats.items.reduce((n, s) => n + s.total, 0);
  const statsErrors = stats.items.reduce((n, s) => n + s.errors, 0);
  const statsMax = stats.items.reduce((n, s) => Math.max(n, s.total), 0);
  const statsPending = stats.loading && stats.items.length === 0;
  const totalPages = Math.max(1, Math.ceil(total / size));
  const rangeStart = total === 0 ? 0 : page * size + 1;
  const rangeEnd = page * size + commands.length;
  const filtered = Boolean(filters.task || filters.debouncedQuery);

  const statCards: StatCardItem[] = [
    { label: t("Executions"), value: statsPending ? null : statsTotal },
    { label: t("Success"), value: statsPending ? null : statsTotal - statsErrors, tone: SUCCESS_TEXT },
    { label: t("Failed"), value: statsPending ? null : statsErrors, tone: statsErrors > 0 ? FAILED_TEXT : undefined },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 md:gap-5">
      {/* Header */}
      <div className="min-w-0">
        <PageTitle>{t("Tool executions")}</PageTitle>
        <p className="mt-2 max-w-3xl text-[14.5px] text-muted-foreground">
          {t("Every tool call agents made, with input, output and status.")}
        </p>
      </div>

      <StatCards label={t("Tool executions")} items={statCards} />

      {/* On md+ the card fills the screen and the table scrolls inside it; below md the card grows with
          its content and the table scrolls up to 70% of the screen. */}
      <Card className="flex flex-col gap-0 py-0 md:h-[calc(100vh-22rem)] md:min-h-[24rem]">
        {/* Filters */}
        <div className="flex shrink-0 flex-wrap items-center gap-2.5 border-b px-4 py-3.5">
          <InputGroup className="h-10 w-full rounded-[11px] sm:max-w-[280px]">
            <InputGroupInput
              type="search"
              placeholder={t("Search tools / arguments...")}
              aria-label={t("Search tools / arguments...")}
              value={filters.query}
              onChange={(e) => dispatch({ type: "queryChanged", query: e.target.value })}
            />
            <InputGroupAddon>
              <SearchIcon aria-hidden="true" />
            </InputGroupAddon>
          </InputGroup>
          <Input
            placeholder={t("Task ID")}
            aria-label={t("Task ID")}
            inputMode="numeric"
            className="h-9 w-full rounded-[10px] font-mono text-[13px] sm:w-28"
            value={filters.task}
            onChange={(e) => dispatch({ type: "taskFilterChanged", task: e.target.value })}
          />
          <span className="text-[13px] text-muted-foreground tabular-nums">
            {t("{shown} of {total}", { shown: commands.length, total })}
          </span>
          <Button
            variant="outline"
            className="ml-auto h-9 rounded-[10px] px-3 font-semibold text-[13px]"
            onClick={() => dispatch({ type: "statsOpenChanged", open: true })}
          >
            <ActivityIcon />
            {t("Stats")}
          </Button>
        </div>

        {/* History table */}
        <div className={cn(TABLE_SCROLL_CLASS, "max-md:max-h-[70vh]")}>
          <Table className={cn(CONSOLE_TABLE_CLASS, "min-w-[52rem]")}>
            <TableHeader className="sticky top-0 z-10">
              <TableRow>
                <TableHead className="w-36">{t("Time")}</TableHead>
                <TableHead className="w-20">{t("Task")}</TableHead>
                <TableHead className="w-28">{t("Worker")}</TableHead>
                <TableHead className="w-40">{t("Tool")}</TableHead>
                <TableHead>{t("Input")}</TableHead>
                <TableHead className="w-28">{t("Status")}</TableHead>
                <TableHead className="w-10" aria-hidden="true" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading && commands.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-14 text-center">
                    <Loader2Icon className="mx-auto size-5 animate-spin text-muted-foreground" />
                  </TableCell>
                </TableRow>
              ) : commands.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-14 text-center text-muted-foreground text-sm">
                    <TerminalIcon className="mx-auto mb-2 size-6 opacity-40" />
                    {filtered ? t("No tool executions match the filters.") : t("No tool execution records yet")}
                  </TableCell>
                </TableRow>
              ) : (
                commands.map((cmd) => (
                  <TableRow
                    key={cmd.id}
                    className={cn("cursor-pointer", selected?.id === cmd.id && "bg-primary/8!")}
                    onClick={() => selectCommand(cmd)}
                  >
                    <TableCell className="whitespace-nowrap text-[13px] text-muted-foreground tabular-nums">
                      {formatShortDateTime(cmd.created_at)}
                    </TableCell>
                    <TableCell className="font-mono text-[13px] text-muted-foreground">#{cmd.exploration_id}</TableCell>
                    <TableCell className="max-w-0 truncate font-mono text-[13px]" title={cmd.worker}>
                      {cmd.worker || "-"}
                    </TableCell>
                    <TableCell className="max-w-0 truncate font-mono font-semibold text-[13px]" title={cmd.tool}>
                      {cmd.tool || "-"}
                    </TableCell>
                    <TableCell className="max-w-0">
                      <code className="block truncate font-mono text-[12.5px] text-muted-foreground">
                        {truncate(toolInput(cmd.command), CMD_MAX_LEN)}
                      </code>
                    </TableCell>
                    <TableCell>
                      <ResultPill failed={cmd.is_error} />
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      <ChevronRightIcon className="size-4" />
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        {/* Paging */}
        <div className="flex shrink-0 flex-wrap items-center gap-2.5 border-t px-4 py-2.5 text-[13px] text-muted-foreground">
          <Select
            value={String(size)}
            onValueChange={(v) => dispatch({ type: "pagination/sizeChanged", size: Number(v) })}
          >
            <SelectTrigger size="sm" className="h-8 w-28 rounded-[9px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAGE_SIZES.map((n) => (
                <SelectItem key={n} value={String(n)}>
                  {t("{count} / page", { count: n })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className="tabular-nums">
            {rangeStart}–{rangeEnd} / {total}
          </span>
          <div className="ml-auto flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              className="size-8 rounded-[9px]"
              disabled={page <= 0}
              aria-label={t("Previous page")}
              onClick={() => dispatch({ type: "pagination/pageChanged", page: page - 1 })}
            >
              <ChevronLeftIcon />
            </Button>
            <span className="tabular-nums">
              {page + 1} / {totalPages}
            </span>
            <Button
              variant="outline"
              size="icon"
              className="size-8 rounded-[9px]"
              disabled={page + 1 >= totalPages}
              aria-label={t("Next page")}
              onClick={() => dispatch({ type: "pagination/pageChanged", page: Math.min(totalPages - 1, page + 1) })}
            >
              <ChevronRightIcon />
            </Button>
          </div>
        </div>
      </Card>

      {/* Tool call stats: the same set of records as the table (same filters, no pagination) */}
      <Sheet open={stats.open} onOpenChange={(open) => dispatch({ type: "statsOpenChanged", open })}>
        <SheetContent className="w-full! max-w-none! gap-0 p-0 sm:w-[32rem]! sm:max-w-[32rem]!">
          <SheetHeader className="border-b px-5 py-4">
            <SheetTitle className="flex items-center gap-2 pr-8">
              <ActivityIcon className="size-4 text-primary" />
              {t("Tool call stats")}
            </SheetTitle>
            <SheetDescription>
              {filtered ? t("All records under the current filters") : t("All tool execution records")}
              {stats.items.length > 0 && (
                <span className="tabular-nums">
                  {" · "}
                  {t("{tools} tools · {calls} calls", { tools: stats.items.length, calls: statsTotal })}
                  {statsErrors > 0 && (
                    <>
                      {" · "}
                      <span className={FAILED_TEXT}>{t("Failed {count}", { count: statsErrors })}</span>
                    </>
                  )}
                </span>
              )}
            </SheetDescription>
          </SheetHeader>

          {statsPending ? (
            <div className="py-12 text-center">
              <Loader2Icon className="mx-auto size-5 animate-spin text-muted-foreground" />
            </div>
          ) : stats.items.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground text-sm">{t("No stats data")}</div>
          ) : (
            <div className="min-h-0 flex-1 space-y-1 overflow-auto p-3">
              {stats.items.map((s) => (
                <div
                  key={s.tool}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 rounded-[10px] px-3 py-2.5 hover:bg-muted/60"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-mono font-semibold text-[13px]">{s.tool}</span>
                      {s.errors > 0 && (
                        <span className={cn("text-[12px] tabular-nums", FAILED_TEXT)}>
                          {t("Failed {count}", { count: s.errors })}
                        </span>
                      )}
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${statsMax > 0 ? (s.total / statsMax) * 100 : 0}%` }}
                      />
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-[14px] tabular-nums">{s.total}</div>
                    <div className="text-[12px] text-muted-foreground tabular-nums">
                      {statsTotal > 0 ? ((s.total / statsTotal) * 100).toFixed(1) : "0.0"}%
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </SheetContent>
      </Sheet>

      <Sheet open={selected !== null} onOpenChange={(open) => !open && selectCommand(null)}>
        <SheetContent className="w-full! max-w-none! gap-0 p-0 sm:w-[46rem]! sm:max-w-[46rem]!">
          {selected && (
            <>
              <SheetHeader className="border-b px-5 py-4">
                <SheetTitle className="flex items-center gap-2 pr-8">
                  <TerminalIcon className="size-4 text-primary" />
                  <span className="truncate font-mono">{selected.tool || t("Tool execution details")}</span>
                </SheetTitle>
                <SheetDescription>{formatShortDateTime(selected.created_at)}</SheetDescription>
                <div className="flex flex-wrap items-center gap-2 pt-2 text-[12.5px]">
                  <span className="rounded-md bg-muted px-2 py-0.5 font-mono">#{selected.exploration_id}</span>
                  <span className="rounded-md bg-muted px-2 py-0.5 font-mono">{selected.worker || "-"}</span>
                  <ResultPill failed={selected.is_error} />
                </div>
              </SheetHeader>
              <div className="grid min-h-0 flex-1 grid-rows-2 gap-4 p-5">
                <section className="flex min-h-0 min-w-0 flex-col gap-2">
                  <h3 className="font-bold text-[13px]">{t("Input")}</h3>
                  <pre className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-all rounded-[10px] bg-muted/60 p-4 font-mono text-[12.5px]">
                    {toolInput(selected.command)}
                  </pre>
                </section>
                <section className="flex min-h-0 min-w-0 flex-col gap-2">
                  <h3 className="font-bold text-[13px]">{t("Output")}</h3>
                  <pre
                    className={cn(
                      "min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-all rounded-[10px] bg-muted/60 p-4 font-mono text-[12.5px]",
                      selected.is_error && FAILED_TEXT,
                    )}
                  >
                    {selected.output || t("(empty)")}
                  </pre>
                </section>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
