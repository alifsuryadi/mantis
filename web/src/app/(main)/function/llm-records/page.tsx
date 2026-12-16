"use client";

import * as React from "react";

import {
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CopyIcon,
  Loader2Icon,
  RadioIcon,
  SearchIcon,
  Trash2Icon,
} from "lucide-react";
import { toast } from "sonner";

import { CONSOLE_TABLE_CLASS, TABLE_SCROLL_CLASS } from "@/components/console-ui";
import { PageTitle } from "@/components/page-title";
import { ScrollToEndArea } from "@/components/scroll-to-bottom-button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useRecordHistory } from "@/hooks/use-record-history";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { formatShortDateTime, formatTokens } from "@/lib/format";
import type { LLMRecordItem } from "@/lib/types";
import { cn, copyText } from "@/lib/utils";

import {
  canDeleteTaskRecords,
  initialLLMRecordsPageState,
  llmRecordsPageReducer,
} from "./_state/llm-records-page.reducer";

function fmtLatency(ms: number) {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function tryFormatJSON(s: string): string {
  try {
    return JSON.stringify(JSON.parse(s), null, 2);
  } catch {
    return s;
  }
}

// Small button that copies the text in the current pane. Shows a brief checkmark after copying. Disabled when text is empty/only placeholders.
function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const disabled = !text;
  const copy = async () => {
    if (disabled) return;
    const ok = await copyText(text);
    if (ok) {
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1500);
    } else {
      toast.error(t("Copy failed; select the text manually to copy"));
    }
  };

  return (
    <Button
      variant="ghost"
      size="icon"
      className="size-5 shrink-0"
      disabled={disabled}
      title={copied ? t("Copied") : t("Copy content")}
      onClick={copy}
    >
      {copied ? <CheckIcon className="size-3 text-emerald-600" /> : <CopyIcon className="size-3" />}
    </Button>
  );
}

const PAGE_SIZES = [25, 50, 100];
// Select value standing for "no task filter" (Select items cannot use an empty value).
const ALL_TASKS = "__all__";
const HEADER_BUTTON_CLASS = "h-9 rounded-[10px] px-3.5 font-bold text-[13px]";

// CallStatusPill shows whether a model call succeeded, as a coloured pill with a dot.
function CallStatusPill({ ok }: { ok: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-[3px] font-semibold text-[12px]",
        ok
          ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
          : "bg-red-500/12 text-red-700 dark:text-red-300",
      )}
    >
      <span className={cn("size-1.5 rounded-full", ok ? "bg-emerald-500" : "bg-red-500")} />
      {ok ? t("OK") : t("Error")}
    </span>
  );
}

export default function LLMRecordsPage() {
  const [state, dispatch] = React.useReducer(llmRecordsPageReducer, initialLLMRecordsPageState);
  const { filters, tasks } = state;
  const { session, model, task: pickedTask } = filters;
  const { page, size } = state.pagination;
  const { items: records, total, status, requestId, error: listError } = state.list;
  const { reloadTick } = state;
  const [settingsLoading, setSettingsLoading] = React.useState(true);

  // Recording on/off toggle (settings.llm_record; default off). When off the
  // backend records nothing.
  // recKnown flips once the settings call resolves, so the empty state does not
  // claim "recording is off" while the answer is still in flight.
  const { enabled: recEnabled, known: recKnown, busy: recBusy } = state.recording;

  // Inline detail panel (Burp-style split, not a dialog), tracked in the URL and synced into the reducer.
  const [urlSelected, setUrlSelected, evictUrlSelected] = useRecordHistory<LLMRecordItem>("record", records);
  const selected = pickedTask && urlSelected?.task_id !== pickedTask ? null : urlSelected;
  React.useEffect(() => {
    dispatch({ type: "recordSelected", record: selected });
  }, [selected]);
  const selectRecord = React.useCallback(
    (record: LLMRecordItem | null) => {
      setUrlSelected(record);
      dispatch({ type: "recordSelected", record });
    },
    [setUrlSelected],
  );
  // Normalized view / raw HTTP view. The raw exchange is the only authoritative source when debugging
  // provider-side issues: the normalized view lacks tool schemas and the response has no tool_use blocks.
  const { data: detail, loading: detailLoading, error: detailError, rawView } = state.detail;

  const hasRaw = !!(detail?.raw_request || detail?.raw_response);
  // The toggle keeps the user's choice, but switching to an old record without raw data falls back to the parsed view instead of showing blank.
  const showRaw = rawView && hasRaw;
  // The raw request body is JSON; pretty-printing only reflows it without changing meaning, for readability.
  // The raw response is SSE frames; tryFormatJSON returns failed parses as-is, so one shared function serves both.
  const reqText = showRaw
    ? detail?.raw_request && tryFormatJSON(detail.raw_request)
    : detail?.request_body && tryFormatJSON(detail.request_body);
  const respText = showRaw ? detail?.raw_response : detail?.response_body && tryFormatJSON(detail.response_body);

  // Per-task delete (task picker + confirm dialog)
  const deleteOpen = state.deleteDialogOpen;
  const deleting = state.requests.deleteTask.pending;
  const canDelete = canDeleteTaskRecords(state);

  // Load recording toggle state on mount.
  React.useEffect(() => {
    let alive = true;
    api
      .settings()
      .then((s) => {
        if (!alive) return;
        dispatch({ type: "recordingLoaded", enabled: !!s.llm_record });
      })
      .catch((e) => {
        if (!alive) return;
        const message = e instanceof Error ? e.message : String(e);
        toast.error(t("Failed to load: {error}", { error: message }));
      })
      .finally(() => {
        if (alive) setSettingsLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const toggleRecording = async (on: boolean) => {
    dispatch({ type: "recordingToggleStarted", on }); // optimistic
    try {
      const s = await api.setSettings({ llm_record: on });
      dispatch({ type: "recordingSaved", enabled: !!s.llm_record });
    } catch {
      dispatch({ type: "recordingSaveFailed", on }); // revert on failure
      toast.error(t("Failed to save"));
    } finally {
      dispatch({ type: "recordingToggleFinished" });
    }
  };

  // Debounce session filter.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the reducer reads the latest session; re-arm on every keystroke.
  React.useEffect(() => {
    const t = setTimeout(() => dispatch({ type: "sessionDebounced" }), 300);
    return () => clearTimeout(t);
  }, [session]);

  // The reducer also checks requestId in case an older completion was already queued.
  React.useEffect(() => {
    let alive = true;
    api
      .llmRecords({
        model: model || undefined,
        session: filters.debouncedSession || undefined,
        task: pickedTask || undefined,
        page,
        size,
      })
      .then((r) => {
        if (!alive) return;
        dispatch({ type: "recordsLoaded", requestId, items: r.records ?? [], total: r.total ?? 0 });
      })
      .catch((e) => {
        if (!alive) return;
        const message = e instanceof Error ? e.message : String(e);
        dispatch({ type: "recordsFailed", requestId, error: message });
        toast.error(t("Failed to load: {error}", { error: message }));
      });
    return () => {
      alive = false;
    };
  }, [page, size, filters.debouncedSession, model, pickedTask, requestId]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reloadTick refreshes the task counts after deletion.
  React.useEffect(() => {
    let alive = true;
    api
      .llmTasks()
      .then((r) => {
        if (alive) dispatch({ type: "tasksLoaded", tasks: r.tasks ?? [] });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [reloadTick]);

  // Delete every LLM record for the picked task, then refetch.
  const confirmDelete = () => {
    if (!canDelete || !deleteOpen) return;
    const targetTask = pickedTask;
    dispatch({ type: "request/started", key: "deleteTask" });
    api
      .llmRecordsDeleteTask(targetTask)
      .then(() => {
        evictUrlSelected((rec) => rec.task_id === targetTask);
        setUrlSelected(null);
        dispatch({ type: "taskRecordsDeleted" });
      })
      .catch((e) => {
        const message = e instanceof Error ? e.message : String(e);
        toast.error(t("Delete failed: {error}", { error: message }));
      })
      .finally(() => dispatch({ type: "request/finished", key: "deleteTask" }));
  };

  // Lazy-load full request/response when a row is selected.
  React.useEffect(() => {
    if (!selected) {
      dispatch({ type: "detailCleared" });
      return;
    }
    let alive = true;
    dispatch({ type: "detailLoadStarted" });
    api
      .llmRecordDetail(selected.id)
      .then((d) => {
        if (!alive) return;
        dispatch({ type: "detailLoaded", detail: d });
        dispatch({ type: "detailLoadFinished" });
      })
      .catch((e) => {
        if (!alive) return;
        const message = e instanceof Error ? e.message : String(e);
        dispatch({ type: "detailLoadFailed", error: message });
      });
    return () => {
      alive = false;
    };
  }, [selected]);

  const totalPages = Math.max(1, Math.ceil(total / size));
  const rangeStart = records.length ? page * size + 1 : 0;
  const rangeEnd = records.length ? page * size + records.length : 0;

  function emptyTableContent() {
    if (status === "loading") {
      return <Loader2Icon aria-label={t("Loading…")} className="mx-auto h-5 w-5 animate-spin text-muted-foreground" />;
    }
    if (status === "failed") {
      return (
        <div className="flex flex-col items-center gap-2 text-destructive">
          <span role="alert">
            {listError ? t("Failed to load: {error}", { error: listError }) : t("Failed to load")}
          </span>
          <Button size="sm" variant="outline" onClick={() => dispatch({ type: "recordsRetried" })}>
            {t("Retry")}
          </Button>
        </div>
      );
    }
    return !recKnown || recEnabled
      ? t("No LLM call records yet")
      : t("LLM call recording is off. Turn on the Recording toggle above to start capturing calls.");
  }

  function renderDetailBody(text: string, highlightError = false) {
    if (detailLoading) {
      return (
        <div className="flex items-center gap-2 p-4 text-muted-foreground text-xs">
          <Loader2Icon className="size-3.5 animate-spin" />
          {t("Loading…")}
        </div>
      );
    }
    if (detailError) {
      return (
        <div role="alert" className="p-4 text-destructive text-xs">
          {t("Failed to load details: {error}", { error: detailError })}
        </div>
      );
    }
    return (
      <pre
        className={cn(
          "p-4 font-mono text-[12.5px] break-all whitespace-pre-wrap",
          highlightError && "text-red-600 dark:text-red-400",
        )}
      >
        {text.length > 0 ? text : t("(empty)")}
      </pre>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 md:gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3.5">
        <div className="min-w-0">
          <PageTitle>{t("LLM recording")}</PageTitle>
          <p className="mt-2 max-w-3xl text-[14.5px] text-muted-foreground">
            {t("Every model call agents made, for review and audit.")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Recording on/off — off means no LLM calls are recorded */}
          <label
            htmlFor="llm-rec-toggle"
            className="flex h-9 cursor-pointer select-none items-center gap-2.5 rounded-[10px] border bg-card px-3 font-semibold text-[13px] shadow-xs"
          >
            <span className={recEnabled ? "text-foreground" : "text-muted-foreground"}>
              {recEnabled ? t("Recording") : t("Recording off")}
            </span>
            <Switch
              id="llm-rec-toggle"
              checked={recEnabled}
              onCheckedChange={toggleRecording}
              disabled={recBusy || settingsLoading}
            />
          </label>
          <Button
            variant="outline"
            className={HEADER_BUTTON_CLASS}
            disabled={!canDelete}
            title={pickedTask ? undefined : t("Pick a task in the filter first")}
            onClick={() => dispatch({ type: "deleteDialogOpenChanged", open: true })}
          >
            <Trash2Icon />
            {t("Delete task conversations")}
          </Button>
        </div>
      </div>

      {/* On md+ the card fills the screen and the table scrolls inside it; below md the card grows with
          its content and the table scrolls up to 70% of the screen. */}
      <Card className="flex flex-col gap-0 py-0 md:h-[calc(100vh-16.5rem)] md:min-h-[24rem]">
        {/* Filters */}
        <div className="flex shrink-0 flex-wrap items-center gap-2.5 border-b px-4 py-3.5 *:data-[slot=select-trigger]:h-9! *:data-[slot=select-trigger]:rounded-[10px] *:data-[slot=select-trigger]:text-[13px]">
          <InputGroup className="h-10 w-full rounded-[11px] sm:max-w-[260px]">
            <InputGroupInput
              type="search"
              placeholder={t("Search Session ID...")}
              aria-label={t("Search Session ID...")}
              value={session}
              onChange={(e) => dispatch({ type: "sessionChanged", session: e.target.value })}
            />
            <InputGroupAddon>
              <SearchIcon aria-hidden="true" />
            </InputGroupAddon>
          </InputGroup>
          <Input
            placeholder={t("Model")}
            aria-label={t("Model")}
            title={t("Exact model name")}
            className="h-9 w-full rounded-[10px] font-mono text-[13px] sm:w-48"
            value={model}
            onChange={(e) => dispatch({ type: "modelFilterChanged", model: e.target.value })}
          />
          <Select
            value={pickedTask || ALL_TASKS}
            onValueChange={(task) => dispatch({ type: "taskFilterChanged", task: task === ALL_TASKS ? "" : task })}
          >
            <SelectTrigger size="sm" className="w-full sm:w-48" aria-label={t("Task")}>
              <SelectValue>{pickedTask ? `#${pickedTask}` : t("All tasks")}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_TASKS}>{t("All tasks")}</SelectItem>
              {tasks.map((task) => (
                <SelectItem key={task.task_id} value={task.task_id}>
                  <span className="font-mono">#{task.task_id}</span>
                  <span className="ml-2 text-muted-foreground"> ({task.count})</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className="text-[13px] text-muted-foreground tabular-nums">
            {t("{shown} of {total}", { shown: records.length, total })}
          </span>
        </div>

        {/* History table */}
        <div className={cn(TABLE_SCROLL_CLASS, "max-md:max-h-[70vh]")}>
          <Table className={cn(CONSOLE_TABLE_CLASS, "min-w-[60rem]")}>
            <TableHeader className="sticky top-0 z-10">
              <TableRow>
                <TableHead className="w-36">{t("Time")}</TableHead>
                <TableHead className="w-20">{t("Task")}</TableHead>
                <TableHead className="w-28">{t("Worker")}</TableHead>
                <TableHead className="w-32">{t("Profile")}</TableHead>
                <TableHead>{t("Model")}</TableHead>
                <TableHead className="w-24">{t("Latency")}</TableHead>
                <TableHead className="w-32">{t("Tokens")}</TableHead>
                <TableHead className="w-24">{t("Status")}</TableHead>
                <TableHead className="w-10" aria-hidden="true" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {records.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="py-14 text-center text-muted-foreground text-sm">
                    {emptyTableContent()}
                  </TableCell>
                </TableRow>
              ) : (
                records.map((rec) => (
                  <TableRow
                    key={rec.id}
                    className={cn("cursor-pointer", selected?.id === rec.id && "bg-primary/8!")}
                    onClick={() => selectRecord(rec)}
                  >
                    <TableCell className="whitespace-nowrap text-[13px] text-muted-foreground tabular-nums">
                      {formatShortDateTime(rec.ts)}
                    </TableCell>
                    <TableCell className="font-mono text-[13px] text-muted-foreground">
                      {rec.task_id ? `#${rec.task_id}` : "-"}
                    </TableCell>
                    <TableCell className="max-w-0 truncate font-mono text-[13px]" title={rec.worker}>
                      {rec.worker || "-"}
                    </TableCell>
                    <TableCell className="max-w-0 truncate text-[13px]" title={rec.profile_name}>
                      {rec.profile_name || "-"}
                    </TableCell>
                    <TableCell className="max-w-0 truncate font-mono text-[13px]" title={rec.model}>
                      {rec.model || "-"}
                    </TableCell>
                    <TableCell
                      className={cn(
                        "whitespace-nowrap text-[13px] tabular-nums",
                        rec.latency_ms > 30000 && "font-semibold text-amber-600 dark:text-amber-400",
                      )}
                    >
                      {fmtLatency(rec.latency_ms)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap font-mono text-[12.5px] text-muted-foreground tabular-nums">
                      {formatTokens(rec.input_tokens)} / {formatTokens(rec.output_tokens)}
                    </TableCell>
                    <TableCell>
                      <CallStatusPill ok={rec.status === "ok"} />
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

      {/* Call detail: request and response, parsed or as the raw HTTP exchange */}
      <Sheet open={selected !== null} onOpenChange={(open) => !open && selectRecord(null)}>
        <SheetContent className="w-full! max-w-none! gap-0 p-0 sm:w-[52rem]! sm:max-w-[52rem]!">
          {selected && (
            <>
              <SheetHeader className="border-b px-5 py-4">
                <SheetTitle className="flex items-center gap-2 pr-8">
                  <RadioIcon className="size-4 flex-none text-primary" />
                  <span className="truncate font-mono">{selected.session_id || `#${selected.id}`}</span>
                </SheetTitle>
                <SheetDescription>{formatShortDateTime(selected.ts)}</SheetDescription>
                <div className="flex flex-wrap items-center gap-2 pt-2 text-[12.5px]">
                  <CallStatusPill ok={selected.status === "ok"} />
                  {selected.task_id && (
                    <span className="rounded-md bg-muted px-2 py-0.5 font-mono">
                      {t("Task #{id}", { id: selected.task_id })}
                    </span>
                  )}
                  {selected.worker && (
                    <span className="rounded-md bg-muted px-2 py-0.5 font-mono">{selected.worker}</span>
                  )}
                  <span className="rounded-md bg-muted px-2 py-0.5">{selected.profile_name || "-"}</span>
                  <span className="rounded-md bg-muted px-2 py-0.5 font-mono">{selected.model || "-"}</span>
                  <span
                    className={cn(
                      "rounded-md bg-muted px-2 py-0.5 tabular-nums",
                      selected.latency_ms > 30000 && "text-amber-600 dark:text-amber-400",
                    )}
                  >
                    {fmtLatency(selected.latency_ms)}
                  </span>
                  <span className="rounded-md bg-muted px-2 py-0.5 font-mono tabular-nums">
                    {formatTokens(selected.input_tokens)} / {formatTokens(selected.output_tokens)}
                  </span>
                  {/* Raw view toggle. Old records have no raw data; disable it rather than silently
                      falling back, to avoid looking like "raw matches parsed". */}
                  <Button
                    variant={showRaw ? "default" : "outline"}
                    size="sm"
                    className="ml-auto h-7 rounded-[8px] px-2.5 font-semibold text-[12px]"
                    disabled={!hasRaw}
                    aria-pressed={showRaw}
                    title={
                      hasRaw
                        ? t("View the raw HTTP actually exchanged with the provider")
                        : t("This record was captured before the feature launched; no raw data")
                    }
                    onClick={() => dispatch({ type: "rawViewToggled" })}
                  >
                    {t("Raw")}
                  </Button>
                </div>
              </SheetHeader>
              {/* Request / Response */}
              <div className="grid min-h-0 flex-1 grid-rows-2 gap-4 p-5">
                <section className="flex min-h-0 min-w-0 flex-col gap-2">
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-[13px]">{showRaw ? t("Request · raw") : t("Request")}</h3>
                    <CopyButton text={reqText || ""} />
                  </div>
                  <ScrollToEndArea contentKey={reqText} className="min-h-0 flex-1 rounded-[10px] bg-muted/60">
                    {renderDetailBody(reqText ?? "")}
                  </ScrollToEndArea>
                </section>
                <section className="flex min-h-0 min-w-0 flex-col gap-2">
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-[13px]">{showRaw ? t("Response · raw (SSE)") : t("Response")}</h3>
                    <CopyButton text={respText || ""} />
                  </div>
                  <ScrollToEndArea contentKey={respText} className="min-h-0 flex-1 rounded-[10px] bg-muted/60">
                    {renderDetailBody(respText ?? "", selected.status !== "ok")}
                  </ScrollToEndArea>
                </section>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <AlertDialog open={deleteOpen} onOpenChange={(open) => dispatch({ type: "deleteDialogOpenChanged", open })}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('Delete all LLM conversations for task "{task}"?', { task: pickedTask })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t(
                "This will permanently delete all LLM call records for this task (including raw requests/responses). This action cannot be undone.",
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{t("Cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                confirmDelete();
              }}
              disabled={!canDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? t("Deleting…") : t("Confirm delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
