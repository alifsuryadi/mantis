"use client";

import * as React from "react";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeftIcon, ChevronRightIcon, RefreshCwIcon, RotateCcwIcon } from "lucide-react";
import { toast } from "sonner";

import { CONSOLE_TABLE_CLASS, SEVERITY_TEXT, TABLE_SCROLL_CLASS } from "@/components/console-ui";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { intlLocale, t } from "@/i18n";
import { api } from "@/lib/api";
import { refreshQueries } from "@/lib/query/client";
import { queryKeys } from "@/lib/query/keys";
import { useQueryErrorToast } from "@/lib/query/use-query-error-toast";
import { statusMeta } from "@/lib/status";
import type { NotificationChannel } from "@/lib/types";
import { cn } from "@/lib/utils";

import { deliveryListReducer, initialDeliveryListState } from "../_state/delivery-list.reducer";

const DELIVERY_STATES = ["pending", "sending", "sent", "failed", "skipped"] as const;

// DeliveryList is the delivery records table: filterable by channel and state, with manual retry for failed items.
export function DeliveryList({ channels }: { channels: NotificationChannel[] }) {
  const [listState, dispatch] = React.useReducer(deliveryListReducer, initialDeliveryListState);
  const { channelID, state } = listState.filters;
  const { page, size: pageSize } = listState.pagination;

  const queryClient = useQueryClient();
  const q = { channelId: channelID, state, page, pageSize };
  const deliveries = useQuery({
    queryKey: queryKeys.notifyDeliveries(q),
    queryFn: () => api.notifyDeliveries(q),
  });
  useQueryErrorToast(deliveries, (message) => t("Failed to load delivery records: {error}", { error: message }));
  const rows = deliveries.data?.deliveries ?? [];
  const total = deliveries.data?.total ?? 0;
  const loading = deliveries.isFetching;
  const settledTotal = deliveries.isSuccess && !deliveries.isFetching ? total : null;
  React.useEffect(() => {
    if (settledTotal !== null) dispatch({ type: "pageClamped", total: settledTotal });
  }, [settledTotal]);
  const emptyLabel = deliveries.isError ? t("Failed to load") : t("No delivery records");

  async function retry(id: number) {
    try {
      await api.notifyRetryDelivery(id);
      toast.success(t("Re-queued"));
      void refreshQueries(queryClient, { queryKey: queryKeys.notifyDeliveriesAll() });
    } catch (e) {
      toast.error(t("Retry failed: {error}", { error: (e as Error).message }));
    }
  }

  const maxPage = Math.max(1, page, Math.ceil(total / pageSize));

  return (
    <Card className="flex flex-col gap-0 overflow-hidden py-0 md:max-h-[calc(100vh-17rem)] md:min-h-[24rem]">
      <div className="flex shrink-0 flex-wrap items-center gap-2.5 border-b px-4 py-3.5">
        <Select
          value={channelID ? String(channelID) : "all"}
          onValueChange={(v) => {
            dispatch({ type: "filtersChanged", patch: { channelID: v === "all" ? undefined : Number(v) } });
          }}
        >
          <SelectTrigger size="sm" className="h-9! w-full rounded-[10px] text-[13px] sm:w-48" aria-label={t("Channel")}>
            <SelectValue placeholder={t("All channels")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("All channels")}</SelectItem>
            {channels.map((c) => (
              <SelectItem key={c.id} value={String(c.id)}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <fieldset className="flex min-w-0 flex-wrap gap-1.5" aria-label={t("Status")}>
          {[undefined, ...DELIVERY_STATES].map((s) => (
            <button
              key={s ?? "all"}
              type="button"
              aria-pressed={state === s}
              className={cn(
                "h-[34px] rounded-full px-3 font-semibold text-[13px] text-muted-foreground ring-1 ring-border ring-inset transition-colors hover:text-foreground",
                "aria-pressed:bg-sidebar aria-pressed:text-white aria-pressed:ring-0 dark:aria-pressed:ring-1 dark:aria-pressed:ring-white/10",
              )}
              onClick={() => dispatch({ type: "filtersChanged", patch: { state: s } })}
            >
              {s ? statusMeta("delivery", s).label : t("All")}
            </button>
          ))}
        </fieldset>
        <span className="text-[13px] text-muted-foreground tabular-nums">
          {t("{count} in total", { count: total })}
        </span>
        <Button
          variant="outline"
          className="ml-auto h-9 rounded-[10px] px-3 font-semibold text-[13px]"
          onClick={() => void deliveries.refetch()}
          disabled={loading}
        >
          <RefreshCwIcon className={loading ? "animate-spin" : ""} /> {t("Refresh")}
        </Button>
      </div>

      <div className={cn(TABLE_SCROLL_CLASS, "max-md:max-h-[70vh]")}>
        <Table className={cn(CONSOLE_TABLE_CLASS, "min-w-[56rem]")}>
          <TableHeader className="sticky top-0 z-10">
            <TableRow>
              <TableHead className="w-44">{t("Time")}</TableHead>
              <TableHead className="w-44">{t("Channel")}</TableHead>
              <TableHead>{t("Vulnerability")}</TableHead>
              <TableHead className="w-28">{t("Status")}</TableHead>
              <TableHead className="w-24">{t("Attempts")}</TableHead>
              <TableHead>{t("Error")}</TableHead>
              <TableHead className="w-24">
                <span className="sr-only">{t("Actions")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-14 text-center text-muted-foreground text-sm">
                  {loading ? t("Loading…") : emptyLabel}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((d) => {
                const sev = statusMeta("severity", d.severity);
                return (
                  <TableRow key={d.id}>
                    <TableCell className="whitespace-nowrap text-[13px] text-muted-foreground tabular-nums">
                      {formatTime(d.created_at)}
                    </TableCell>
                    <TableCell className="max-w-0 truncate text-[13px]" title={d.channel_name}>
                      {d.channel_name}
                    </TableCell>
                    <TableCell className="max-w-0">
                      <div className="flex min-w-0 items-center gap-2 text-[13px]">
                        <span
                          className={cn(
                            "shrink-0 font-bold text-[12.5px]",
                            SEVERITY_TEXT[d.severity as keyof typeof SEVERITY_TEXT] ?? "text-muted-foreground",
                          )}
                        >
                          {sev.label}
                        </span>
                        <span className="truncate" title={d.title}>
                          {d.title || t("(untitled)")}
                        </span>
                        {d.event_kind === "finding_status_changed" && (
                          <span className="shrink-0 rounded-full bg-muted px-2 py-px font-semibold text-[11.5px] text-muted-foreground">
                            {t("Status change")}
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <DeliveryPill state={d.state} />
                    </TableCell>
                    <TableCell className="text-[13px] text-muted-foreground tabular-nums">{d.attempts}</TableCell>
                    <TableCell className="max-w-md break-all text-[12.5px] text-muted-foreground">
                      {d.last_error}
                    </TableCell>
                    <TableCell>
                      {/* Only failed/skipped items get a retry button: re-sending a delivered one would duplicate the push. */}
                      {(d.state === "failed" || d.state === "skipped") && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 rounded-[9px] text-[12.5px]"
                          onClick={() => retry(d.id)}
                        >
                          <RotateCcwIcon /> {t("Retry")}
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2.5 border-t px-4 py-2.5 text-[13px] text-muted-foreground">
        <div className="ml-auto flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            className="size-8 rounded-[9px]"
            disabled={page <= 1}
            aria-label={t("Previous page")}
            onClick={() => dispatch({ type: "pageStepped", delta: -1 })}
          >
            <ChevronLeftIcon />
          </Button>
          <span className="tabular-nums">
            {page} / {maxPage}
          </span>
          <Button
            variant="outline"
            size="icon"
            className="size-8 rounded-[9px]"
            disabled={page >= maxPage}
            aria-label={t("Next page")}
            onClick={() => dispatch({ type: "pageStepped", delta: 1 })}
          >
            <ChevronRightIcon />
          </Button>
        </div>
      </div>
    </Card>
  );
}

// Pill colours of the delivery states, light and dark.
const PILL_TONE: Record<string, { pill: string; dot: string }> = {
  amber: { pill: "bg-amber-500/12 text-amber-700 dark:text-amber-300", dot: "bg-amber-500" },
  blue: { pill: "bg-blue-500/12 text-blue-700 dark:text-blue-300", dot: "bg-blue-500" },
  green: { pill: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300", dot: "bg-emerald-500" },
  red: { pill: "bg-red-500/12 text-red-700 dark:text-red-300", dot: "bg-red-500" },
};
const PILL_NEUTRAL = { pill: "bg-slate-500/12 text-slate-600 dark:text-slate-300", dot: "bg-slate-400" };

function DeliveryPill({ state }: { state: string }) {
  const meta = statusMeta("delivery", state);
  const tone = PILL_TONE[meta.tone] ?? PILL_NEUTRAL;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-[3px] font-semibold text-[12px]",
        tone.pill,
      )}
    >
      <span className={cn("size-1.5 rounded-full", tone.dot)} />
      {meta.label}
    </span>
  );
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(intlLocale, { hour12: false });
}
