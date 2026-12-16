"use client";

import * as React from "react";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckIcon, PencilIcon, PlusIcon, ScrollTextIcon, SearchIcon, SendIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";

import { LINE_TAB_CLASS, LINE_TABS_LIST_CLASS, type StatCardItem, StatCards, TabCount } from "@/components/console-ui";
import { PageTitle } from "@/components/page-title";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useQueryState } from "@/hooks/use-query-state";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { refreshQueries, writeQueryData } from "@/lib/query/client";
import { queryKeys } from "@/lib/query/keys";
import { useFreshRead, useReadState } from "@/lib/query/use-fresh-read";
import type { NotificationChannel, NotificationFilter, NotificationMeta } from "@/lib/types";
import { cn } from "@/lib/utils";

import {
  CHANNEL_FIELDS,
  type ChannelForm,
  emptyForm,
  KIND_LABEL,
  parseIDs,
  parseKeywords,
  parseKV,
  SEVERITY_OPTIONS,
} from "./_components/channel-fields";
import { ConfigField, FIELD_INPUT_CLASS, filterSummary } from "./_components/channel-form";
import { DeliveryList } from "./_components/delivery-list";
import { formatBacklog } from "./_components/stat-tile";
import { initNotifyPageState, notifyPageReducer } from "./_state/notify-page.reducer";

// Upper bounds of the two message render limits. They mirror the backend, which answers 400 outside [0, max].
const SUMMARY_LIMIT_MAX = 4000;
const ASSETS_LIMIT_MAX = 50;

// limitInvalid reports whether a limit input holds anything other than a whole number in [0, max].
// Empty is valid: it is not submitted, so the stored value stays as it is.
function limitInvalid(raw: string, max: number): boolean {
  if (raw.trim() === "") return false;
  const n = Number(raw);
  return !Number.isInteger(n) || n < 0 || n > max;
}

// This page only orchestrates: loading data, holding form state, calling the API.
// Field definitions and parsing live in _components/channel-fields.ts, controls and the filter summary in
// _components/channel-form.tsx, and the delivery log in _components/delivery-list.tsx —
// they are split out because each stays readable on its own, whereas crammed into one file this page neared 1100 lines.
export default function NotifyPage() {
  const [state, dispatch] = React.useReducer(notifyPageReducer, emptyForm("dingtalk"), initNotifyPageState);
  const [tab, setTab] = useQueryState("tab", "channels", ["channels", "deliveries"]);
  // Free-text search over the channel cards; the channel list is loaded whole, so this searches every channel.
  const [channelQuery, setChannelQuery] = React.useState("");

  const { open, editing, form } = state.editor;
  const { baseURL, digestMin, summaryMax, assetsMax } = state.globals;

  const queryClient = useQueryClient();
  const metaQuery = useQuery({ queryKey: queryKeys.notifyMeta(), queryFn: api.notifyMeta });
  const meta = metaQuery.data ?? null;
  const metaFresh = useFreshRead(queryKeys.notifyMeta());
  const settingsQuery = useQuery({ queryKey: queryKeys.settings(), queryFn: api.settings });
  const settingsFresh = useFreshRead(queryKeys.settings());
  const { globalLoad } = state;
  const globalsBase = React.useRef({ baseURL: "", digestMin: "", summaryMax: "", assetsMax: "" });
  // Both reads are needed before the URL (including an intentional empty URL) can be safely submitted.
  React.useEffect(() => {
    const m = metaQuery.data;
    const s = settingsQuery.data;
    if (globalLoad === "ready" || !metaFresh || !settingsFresh || !m || !s) return;
    globalsBase.current = {
      baseURL: m.public_base_url,
      digestMin: String(m.digest_interval_min),
      summaryMax: String(s.notify_summary_max_runes ?? ""),
      assetsMax: String(s.notify_assets_max_shown ?? ""),
    };
    dispatch({ type: "globalsLoaded", meta: m, settings: s });
  }, [globalLoad, metaFresh, settingsFresh, metaQuery.data, settingsQuery.data]);
  const readFailed = (q: { isError: boolean; isFetchedAfterMount: boolean; isFetching: boolean }) =>
    q.isError && q.isFetchedAfterMount && !q.isFetching;
  const globalsFailed = readFailed(metaQuery) || readFailed(settingsQuery);
  React.useEffect(() => {
    if (globalLoad === "loading" && globalsFailed) dispatch({ type: "globalsLoadFailed" });
  }, [globalLoad, globalsFailed]);
  const retryGlobals = async () => {
    await Promise.all([
      refreshQueries(queryClient, { queryKey: queryKeys.notifyMeta() }),
      refreshQueries(queryClient, { queryKey: queryKeys.settings() }),
    ]);
    dispatch({ type: "globalsRetried" });
  };
  // Channel-list load failures must be reported: failing silently would render as "no channels at all",
  // and users would think their config was lost — scarier than a straight-up error.
  const channelsQuery = useQuery({
    queryKey: queryKeys.notifyChannels(),
    queryFn: () => api.notifyChannels(),
  });
  const channels = channelsQuery.data ?? [];
  const channelsRead = useReadState(queryKeys.notifyChannels());
  const channelsFresh = channelsRead.fresh;

  const reload = () => {
    void refreshQueries(queryClient, { queryKey: queryKeys.notifyMeta() });
    void refreshQueries(queryClient, { queryKey: queryKeys.settings() });
    void refreshQueries(queryClient, { queryKey: queryKeys.notifyChannels() });
  };

  const draft = React.useRef<ChannelForm | null>(null);
  React.useEffect(() => {
    if (open && !editing) draft.current = form;
  }, [open, editing, form]);

  function setF(patch: Partial<ChannelForm>) {
    if (!editing) draft.current = { ...form, ...patch };
    dispatch({ type: "formFieldChanged", patch });
  }
  function openAdd() {
    dispatch({ type: "newChannelOpened", form: draft.current ?? emptyForm(meta?.kinds[0]?.kind ?? "dingtalk") });
  }

  // buildConfig turns form state into the channel config.
  //
  // One rule, two kinds of values:
  //   - masked values ("__masked__...") are sent back verbatim → the backend reads this as "field unchanged, keep the stored value"
  //   - everything else is submitted as user input, where an empty string means "clear this field"
  //
  // Credential fields get no special treatment (no "skip when empty") because that would make it **impossible** to clear
  // a mis-set key — no action in the UI could express "I want this gone". Under the current rule,
  // emptying the input equals clearing the field: one unambiguous, user-controlled semantic.
  // Masked values never appear in inputs (see ConfigField), so "text in the box" always means
  // "the user typed it".
  function buildConfig(): Record<string, unknown> {
    const defs = CHANNEL_FIELDS[form.kind] ?? [];
    const out: Record<string, unknown> = {};
    for (const d of defs) {
      const raw = form.config[d.key];
      if (d.kind === "switch") {
        out[d.key] = raw === true;
        continue;
      }
      if (typeof raw === "string" && raw.startsWith("__masked__")) {
        out[d.key] = raw;
        continue;
      }
      if (d.kind === "number") {
        const n = Number(raw);
        out[d.key] = Number.isFinite(n) && n > 0 ? n : 0;
        continue;
      }
      if (d.kind === "kv") {
        out[d.key] = parseKV(String(raw ?? ""));
        continue;
      }
      if (d.kind === "list") {
        out[d.key] = String(raw ?? "")
          .split(/[\s,]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        continue;
      }
      out[d.key] = String(raw ?? "").trim();
    }
    return out;
  }

  function buildFilter(): NotificationFilter {
    return {
      min_severity: form.minSeverity || undefined,
      vulnclass_include: parseKeywords(form.includeText),
      vulnclass_exclude: parseKeywords(form.excludeText),
      task_ids: parseIDs(form.taskIDsText),
      asset_ids: parseIDs(form.assetIDsText),
      on_status_change: form.onStatusChange,
    };
  }

  const save = useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: number | null;
      payload: Parameters<typeof api.notifyCreateChannel>[0];
    }) => {
      if (id !== null) await api.notifyUpdateChannel(id, payload);
      else await api.notifyCreateChannel(payload);
    },
    onSuccess: (_, { id }) => {
      toast.success(id !== null ? t("Saved") : t("Channel added"));
      if (id === null) draft.current = null;
      dispatch({ type: "editorOpenChanged", open: false });
      reload();
    },
    onError: (e) => toast.error(t("Save failed: {error}", { error: e.message })),
    gcTime: 0,
    onSettled: () => {
      save.reset();
    },
  });

  function saveForm() {
    if (editing && !channelsFresh) return;
    if (!form.name.trim()) {
      toast.error(t("Please fill in a channel name"));
      return;
    }
    save.mutate({
      id: editing ? editing.id : null,
      payload: {
        name: form.name.trim(),
        kind: form.kind,
        mode: form.mode,
        enabled: form.enabled,
        config: buildConfig(),
        filter: buildFilter(),
        rate_per_min: form.ratePerMin.trim() === "" ? undefined : Number(form.ratePerMin),
      },
    });
  }

  const test = useMutation({
    mutationFn: (id: number) => api.notifyTestChannel(id),
    onSuccess: (r) => toast.success(t("Test message sent ({ms} ms); check the group to confirm", { ms: r.latency_ms })),
    // The backend relays the raw error returned by the channel verbatim — the only clue for debugging the config — so show it as-is.
    onError: (e) => toast.error(t("Test failed: {error}", { error: e.message }), { duration: 12000 }),
  });

  async function removeChannel(ch: NotificationChannel) {
    if (!channelsRead.seen) return;
    try {
      await api.notifyDeleteChannel(ch.id);
      toast.success(t("Deleted: {name}", { name: ch.name }));
      dispatch({ type: "editorOpenChanged", open: false });
      reload();
    } catch (e) {
      toast.error(t("Delete failed: {error}", { error: (e as Error).message }));
    }
  }

  async function toggleEnabled(ch: NotificationChannel) {
    try {
      await api.notifyUpdateChannel(ch.id, { enabled: !ch.enabled });
      reload();
    } catch (e) {
      toast.error(t("Operation failed: {error}", { error: (e as Error).message }));
    }
  }

  const toggleGlobal = useMutation({
    mutationFn: (on: boolean) => api.setSettings({ notify_enabled: on }),
    onSuccess: (_, on) => {
      void writeQueryData<NotificationMeta>(queryClient, queryKeys.notifyMeta(), (m) => m && { ...m, enabled: on });
      toast.success(on ? t("Push enabled") : t("Push paused"));
    },
    onError: (e) => toast.error(t("Operation failed: {error}", { error: e.message })),
  });

  const saveGlobal = useMutation({
    mutationFn: (patch: Record<string, unknown>) => api.setSettings(patch),
    onSuccess: (settings) => {
      toast.success(t("Saved"));
      const base = globalsBase.current;
      globalsBase.current = {
        baseURL: settings.notify_public_base_url ?? base.baseURL,
        digestMin: String(settings.notify_digest_interval_min ?? base.digestMin),
        summaryMax: String(settings.notify_summary_max_runes ?? base.summaryMax),
        assetsMax: String(settings.notify_assets_max_shown ?? base.assetsMax),
      };
      dispatch({ type: "globalsSaved", settings });
      reload();
    },
    onError: (e) => toast.error(t("Save failed: {error}", { error: e.message })),
  });

  function submitGlobal() {
    if (globalDisabled) return;
    // Checked before anything is sent: the backend applies the fields of one PUT in order,
    // so a 400 on a limit would leave the URL and digest interval already saved.
    if (limitInvalid(summaryMax, SUMMARY_LIMIT_MAX)) {
      toast.error(t("Summary length must be a whole number between 0 and {max}", { max: SUMMARY_LIMIT_MAX }));
      return;
    }
    if (limitInvalid(assetsMax, ASSETS_LIMIT_MAX)) {
      toast.error(t("Assets listed must be a whole number between 0 and {max}", { max: ASSETS_LIMIT_MAX }));
      return;
    }
    const base = globalsBase.current;
    const patch: Record<string, unknown> = {};
    if (baseURL.trim() !== base.baseURL.trim()) patch.notify_public_base_url = baseURL.trim();
    const n = Number(digestMin);
    if (String(digestMin) !== base.digestMin && Number.isFinite(n) && n > 0) patch.notify_digest_interval_min = n;
    if (summaryMax !== base.summaryMax && summaryMax.trim() !== "") patch.notify_summary_max_runes = Number(summaryMax);
    if (assetsMax !== base.assetsMax && assetsMax.trim() !== "") patch.notify_assets_max_shown = Number(assetsMax);
    if (Object.keys(patch).length === 0) return;
    saveGlobal.mutate(patch);
  }

  const globalSaving = toggleGlobal.isPending || saveGlobal.isPending;
  const globalDisabled = globalLoad !== "ready" || globalSaving;

  const fields = CHANNEL_FIELDS[form.kind] ?? [];
  const secretKeys = new Set(meta?.kinds.find((k) => k.kind === form.kind)?.secret_keys ?? []);
  const defaultRate = meta?.kinds.find((k) => k.kind === form.kind)?.default_rate_per_min ?? 0;

  const needle = channelQuery.trim().toLowerCase();
  const shownChannels = needle
    ? channels.filter((ch) =>
        [ch.name, KIND_LABEL[ch.kind] ?? ch.kind, filterSummary(ch.filter)].some((v) =>
          v.toLowerCase().includes(needle),
        ),
      )
    : channels;
  let channelsEmptyLabel = t("No channels yet");
  if (channels.length) channelsEmptyLabel = t("No matching channels");
  else if (!channelsQuery.data) channelsEmptyLabel = channelsQuery.isError ? t("Failed to load") : t("Loading…");
  const backlogStuck = (meta?.stats.backlog_age_ms ?? 0) > 5 * 60_000;
  const statCards: StatCardItem[] = [
    {
      label: t("Channels on / total"),
      value: meta ? `${meta.stats.channels_on} / ${meta.stats.channels}` : null,
    },
    { label: t("Sent today"), value: meta ? meta.stats.sent_today : null },
    { label: t("Pending"), value: meta ? meta.stats.pending : null },
    {
      label: t("Failed"),
      value: meta ? meta.stats.failed : null,
      tone: meta && meta.stats.failed > 0 ? "text-red-600 dark:text-red-400" : undefined,
    },
    {
      label: t("Oldest backlog"),
      // Backlog age is far more useful than backlog count: 3 backlogged items could mean 3 seconds or 3 hours.
      value: meta ? (
        <>
          {formatBacklog(meta.stats.backlog_age_ms)}
          {backlogStuck && (
            <small className="mt-1.5 block font-semibold text-xs tracking-normal">{t("Push may be stuck")}</small>
          )}
        </>
      ) : null,
      tone: backlogStuck ? "text-red-600 dark:text-red-400" : undefined,
    },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 md:gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3.5">
        <div className="min-w-0">
          <PageTitle>{t("Notifications")}</PageTitle>
          <p className="mt-2 max-w-3xl text-[14.5px] text-muted-foreground">
            {t("Push findings to chat channels. Each channel has its own timing and filter rules.")}
          </p>
        </div>
        {meta && (
          // A div, not a label: the Switch carries its own aria-label, and wrapping it in a label
          // would associate it with no native control while making the text look like it should toggle.
          <div className="flex h-9 shrink-0 items-center gap-2.5 rounded-[10px] border bg-card px-3 font-semibold text-[13px] shadow-xs">
            <span className={meta.enabled ? "text-foreground" : "text-muted-foreground"}>{t("Master switch")}</span>
            <Switch
              checked={meta.enabled}
              disabled={globalSaving}
              onCheckedChange={(on) => toggleGlobal.mutate(on)}
              aria-label={t("Push master switch")}
            />
          </div>
        )}
      </div>

      <StatCards label={t("Notifications")} items={statCards} />

      <Card className="gap-0 px-4 py-0 sm:px-[22px]">
        <section className="py-5">
          <h3 className="font-bold text-[15px]">{t("Global settings")}</h3>
          <div className="mt-3.5 grid gap-x-3 gap-y-3.5 sm:grid-cols-2">
            <Field
              id="n-base"
              label={t("Link-back URL")}
              help={t('The address the "View details" button in messages points to. Leave empty to omit the button.')}
            >
              <Input
                id="n-base"
                className={cn(FIELD_INPUT_CLASS, "font-mono")}
                disabled={globalDisabled}
                placeholder="https://mantis.example.com"
                value={baseURL}
                onChange={(e) => dispatch({ type: "globalsChanged", patch: { baseURL: e.target.value } })}
              />
            </Field>
            <Field
              id="n-digest"
              label={t("Digest interval (minutes)")}
              help={t('Only applies to channels in "digest" mode.')}
            >
              <Input
                id="n-digest"
                className={FIELD_INPUT_CLASS}
                disabled={globalDisabled}
                type="number"
                min={1}
                max={1440}
                placeholder="30"
                value={digestMin}
                onChange={(e) => dispatch({ type: "globalsChanged", patch: { digestMin: e.target.value } })}
              />
            </Field>
            <Field
              id="n-summary-max"
              label={t("Summary length (characters)")}
              help={t("Longest finding summary shown in a message, 0–{max}. 0 = no truncation.", {
                max: SUMMARY_LIMIT_MAX,
              })}
            >
              <Input
                id="n-summary-max"
                className={FIELD_INPUT_CLASS}
                disabled={globalDisabled}
                type="number"
                min={0}
                max={SUMMARY_LIMIT_MAX}
                step={1}
                placeholder="120"
                value={summaryMax}
                onChange={(e) => dispatch({ type: "globalsChanged", patch: { summaryMax: e.target.value } })}
                aria-invalid={limitInvalid(summaryMax, SUMMARY_LIMIT_MAX)}
              />
            </Field>
            <Field
              id="n-assets-max"
              label={t("Assets listed per finding")}
              help={t("Most asset names listed for a finding, 0–{max}. 0 = no truncation (all assets listed).", {
                max: ASSETS_LIMIT_MAX,
              })}
            >
              <Input
                id="n-assets-max"
                className={FIELD_INPUT_CLASS}
                disabled={globalDisabled}
                type="number"
                min={0}
                max={ASSETS_LIMIT_MAX}
                step={1}
                placeholder="3"
                value={assetsMax}
                onChange={(e) => dispatch({ type: "globalsChanged", patch: { assetsMax: e.target.value } })}
                aria-invalid={limitInvalid(assetsMax, ASSETS_LIMIT_MAX)}
              />
            </Field>
          </div>
        </section>
        <div className="-mx-4 flex flex-wrap items-center justify-end gap-2.5 border-t px-4 py-3 sm:-mx-[22px] sm:px-[22px]">
          {globalLoad === "failed" ? (
            <Button
              variant="outline"
              className="h-9 rounded-[10px] px-3.5 font-bold text-[13px]"
              onClick={() => void retryGlobals()}
            >
              {t("Retry")}
            </Button>
          ) : (
            <Button
              className="h-9 rounded-[10px] px-3.5 font-bold text-[13px]"
              onClick={submitGlobal}
              disabled={globalDisabled}
            >
              <CheckIcon />
              {globalLoad === "loading" ? t("Loading…") : t("Save global settings")}
            </Button>
          )}
        </div>
      </Card>

      <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-col gap-4">
        <div className="shrink-0 overflow-x-auto overflow-y-hidden">
          <TabsList variant="line" className={cn(LINE_TABS_LIST_CLASS, "min-w-max")}>
            <TabsTrigger value="channels" className={LINE_TAB_CLASS}>
              <SendIcon />
              {t("Channels")}
              <TabCount value={channelsQuery.data ? channels.length : null} />
            </TabsTrigger>
            <TabsTrigger value="deliveries" className={LINE_TAB_CLASS}>
              <ScrollTextIcon />
              {t("Delivery log")}
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="channels" className="mt-0">
          <Card className="gap-0 overflow-hidden py-0">
            <div className="flex shrink-0 flex-wrap items-center gap-2.5 border-b px-4 py-3.5">
              <InputGroup className="h-10 w-full rounded-[11px] sm:max-w-[260px]">
                <InputGroupInput
                  type="search"
                  placeholder={t("Search channels")}
                  aria-label={t("Search channels")}
                  value={channelQuery}
                  onChange={(e) => setChannelQuery(e.target.value)}
                />
                <InputGroupAddon>
                  <SearchIcon aria-hidden="true" />
                </InputGroupAddon>
              </InputGroup>
              <span className="text-[13px] text-muted-foreground tabular-nums">
                {t("{shown} of {total}", { shown: shownChannels.length, total: channels.length })}
              </span>
              <Button
                className="ml-auto h-9 rounded-[10px] px-3.5 font-bold text-[13px] shadow-[0_10px_22px_-12px_rgb(244_114_30/0.9)]"
                onClick={openAdd}
              >
                <PlusIcon />
                {t("Add channel")}
              </Button>
            </div>

            {shownChannels.length === 0 ? (
              <div className="grid place-items-center gap-1.5 px-4 py-12 text-center text-muted-foreground text-sm">
                <SendIcon className="size-7 text-muted-foreground/60" aria-hidden />
                <b className="text-foreground">{channelsEmptyLabel}</b>
              </div>
            ) : (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,290px),1fr))] gap-3.5 p-4">
                {shownChannels.map((ch) => (
                  <Card
                    key={ch.id}
                    onClick={() => channelsFresh && dispatch({ type: "editChannelOpened", channel: ch })}
                    className={cn(
                      "cursor-pointer gap-2.5 rounded-[14px] p-[18px] transition-[transform,box-shadow,opacity] duration-300 hover:-translate-y-0.5 hover:shadow-[0_18px_36px_-22px_rgb(30_38_54/0.45)] hover:ring-blue-500/50",
                      !ch.enabled && "opacity-60 hover:opacity-100",
                    )}
                  >
                    <div className="flex items-center gap-3">
                      <span className="grid size-[42px] flex-none place-items-center rounded-xl bg-blue-500/14 text-blue-700 dark:text-blue-300">
                        <SendIcon className="size-[19px]" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <b className="block truncate text-[15px]" title={ch.name}>
                          {ch.name}
                        </b>
                        <small className="block truncate font-mono text-[12.5px] text-muted-foreground">
                          {KIND_LABEL[ch.kind] ?? ch.kind}
                        </small>
                      </div>
                    </div>
                    <p className="line-clamp-2 text-[13.5px] text-muted-foreground">
                      {ch.mode === "digest" ? t("Digest") : t("Realtime")} · {filterSummary(ch.filter)}
                    </p>
                    {/* The whole card is clickable (opens the editor), so these controls must each swallow the bubbling click,
                        otherwise toggling/deleting would also trigger editing. stopPropagation hangs off the controls themselves
                        rather than a wrapping div: a div wrapper would create a static element that "looks interactive but has no
                        role", tripping a11y warnings and making no semantic sense either. */}
                    <div className="mt-auto flex items-center gap-2 border-t pt-2.5">
                      <StatusPill on={ch.enabled} />
                      <div className="ml-auto flex items-center gap-1">
                        <Switch
                          checked={ch.enabled}
                          onCheckedChange={() => toggleEnabled(ch)}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={t("Enable")}
                          className="mr-1.5"
                        />
                        <Button
                          size="icon"
                          variant="ghost"
                          className="size-8 rounded-[9px] text-muted-foreground"
                          aria-label={t("Edit")}
                          title={t("Edit")}
                          disabled={!channelsFresh}
                          onClick={(e) => {
                            e.stopPropagation();
                            dispatch({ type: "editChannelOpened", channel: ch });
                          }}
                        >
                          <PencilIcon />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="size-8 rounded-[9px] text-muted-foreground hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400"
                          aria-label={t("Delete")}
                          title={t("Delete")}
                          disabled={!channelsRead.seen}
                          onClick={(e) => {
                            e.stopPropagation();
                            // void explicitly discards the Promise: removeChannel catches and toasts on its own,
                            // so no await is needed here (onClick is not async).
                            void removeChannel(ch);
                          }}
                        >
                          <Trash2Icon />
                        </Button>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </Card>
        </TabsContent>

        <TabsContent value="deliveries" className="mt-0">
          <DeliveryList channels={channels} />
        </TabsContent>
      </Tabs>

      <Sheet open={open} onOpenChange={(next) => dispatch({ type: "editorOpenChanged", open: next })}>
        <SheetContent side="right" className="w-full gap-0 p-0 data-[side=right]:sm:max-w-xl">
          <SheetHeader className="border-b px-5 py-4">
            <SheetTitle className="flex items-center gap-2.5 pr-8">
              <span className="grid size-9 flex-none place-items-center rounded-[11px] bg-sidebar text-primary">
                {editing ? <PencilIcon className="size-4" /> : <PlusIcon className="size-4" />}
              </span>
              <span className="min-w-0 truncate">{editing ? editing.name : t("Add notification channel")}</span>
            </SheetTitle>
            <SheetDescription>
              {KIND_LABEL[form.kind] ?? form.kind}
              {" · "}
              {defaultRate > 0 ? t("default rate limit {rate}/min", { rate: defaultRate }) : t("no rate limit")}
            </SheetDescription>
          </SheetHeader>

          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5">
            <FormSection title={t("Channel")}>
              <div className="grid gap-1.5">
                <Label className="font-semibold text-[13px]">{t("Channel type")}</Label>
                <Select
                  value={form.kind}
                  onValueChange={(v) => {
                    // Switching type means switching to a different set of credential fields; the old config cannot be merged in.
                    setF({ kind: v, config: {} });
                  }}
                  disabled={!!editing}
                >
                  <SelectTrigger className="h-10! w-full rounded-[10px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(meta?.kinds ?? []).map((k) => (
                      <SelectItem key={k.kind} value={k.kind}>
                        {KIND_LABEL[k.kind] ?? k.kind}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {editing && (
                  <p className="text-[12.5px] text-muted-foreground">
                    {t(
                      "The channel type cannot be changed — a different type means a different set of credentials; create a new channel instead.",
                    )}
                  </p>
                )}
              </div>

              <Field id="n-name" label={t("Channel name")}>
                <Input
                  id="n-name"
                  className={FIELD_INPUT_CLASS}
                  placeholder={t("Incident response group / Daily broadcast group")}
                  value={form.name}
                  onChange={(e) => setF({ name: e.target.value })}
                />
              </Field>

              {fields.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  {t(
                    "The form for this channel type is not defined yet (the frontend is missing a CHANNEL_FIELDS entry); add it and retry.",
                  )}
                </p>
              ) : (
                fields.map((d) => (
                  <ConfigField
                    key={d.key}
                    def={d}
                    value={form.config[d.key]}
                    isSecret={secretKeys.has(d.key)}
                    onChange={(v) => dispatch({ type: "formConfigChanged", key: d.key, value: v })}
                  />
                ))
              )}
            </FormSection>

            <FormSection
              title={t("Delivery")}
              description={t(
                'For "realtime for High, digest for the rest", create two channels: one realtime with a High threshold, one digest with no severity limit.',
              )}
            >
              <div className="grid gap-1.5">
                <Label className="font-semibold text-[13px]">{t("Delivery timing")}</Label>
                <Select value={form.mode} onValueChange={(v) => setF({ mode: v as "realtime" | "digest" })}>
                  <SelectTrigger className="h-10! w-full rounded-[10px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="realtime">{t("Realtime · one message per finding")}</SelectItem>
                    <SelectItem value="digest">{t("Digest · merged into one message per interval")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <Field
                id="n-rate"
                label={t("Rate limit (messages/min)")}
                help={t(
                  "Leave empty to use the channel default; 0 means no limit. Going over the limit never drops messages, only delays them.",
                )}
              >
                <Input
                  id="n-rate"
                  className={FIELD_INPUT_CLASS}
                  type="number"
                  min={0}
                  placeholder={defaultRate > 0 ? String(defaultRate) : t("0 = unlimited")}
                  value={form.ratePerMin}
                  onChange={(e) => setF({ ratePerMin: e.target.value })}
                />
              </Field>
            </FormSection>

            <FormSection title={t("Filter rules (empty = no filtering)")}>
              <div className="grid gap-1.5">
                <Label className="font-semibold text-[13px]">{t("Minimum severity")}</Label>
                <Select
                  value={form.minSeverity || "all"}
                  onValueChange={(v) => setF({ minSeverity: v === "all" ? "" : v })}
                >
                  <SelectTrigger className="h-10! w-full rounded-[10px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SEVERITY_OPTIONS.map((o) => (
                      <SelectItem key={o.value || "all"} value={o.value || "all"}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-x-3 gap-y-4 sm:grid-cols-2">
                <Field
                  id="n-inc"
                  label={t("Only these vulnerability types")}
                  help={t(
                    "One keyword per line, matched case-insensitively as a substring. Leave empty for all types.",
                  )}
                >
                  <Textarea
                    id="n-inc"
                    className="rounded-[10px]"
                    placeholder={"SQL injection\ncommand execution"}
                    value={form.includeText}
                    onChange={(e) => setF({ includeText: e.target.value })}
                  />
                </Field>
                <Field
                  id="n-exc"
                  label={t("Exclude these vulnerability types")}
                  help={t("Exclusion beats inclusion: an item matching both is excluded.")}
                >
                  <Textarea
                    id="n-exc"
                    className="rounded-[10px]"
                    placeholder={"Information disclosure"}
                    value={form.excludeText}
                    onChange={(e) => setF({ excludeText: e.target.value })}
                  />
                </Field>
                <Field id="n-tasks" label={t("Restrict to task IDs")}>
                  <Input
                    id="n-tasks"
                    className={cn(FIELD_INPUT_CLASS, "font-mono")}
                    placeholder="1, 2, 3"
                    value={form.taskIDsText}
                    onChange={(e) => setF({ taskIDsText: e.target.value })}
                  />
                </Field>
                <Field id="n-assets" label={t("Restrict to asset IDs")}>
                  <Input
                    id="n-assets"
                    className={cn(FIELD_INPUT_CLASS, "font-mono")}
                    placeholder="10, 11"
                    value={form.assetIDsText}
                    onChange={(e) => setF({ assetIDsText: e.target.value })}
                  />
                </Field>
              </div>
              <p className="-mt-2 text-[12.5px] text-muted-foreground">
                {t("Empty task/asset = no restriction; when filled, the finding must intersect them.")}
              </p>
              <ToggleRow
                label={t("Also push when a finding's status changes (realtime mode only)")}
                ariaLabel={t("Include status changes")}
                checked={form.onStatusChange}
                onChange={(v) => setF({ onStatusChange: v })}
              />
              <ToggleRow
                label={t("Enable this channel")}
                ariaLabel={t("Enable")}
                checked={form.enabled}
                onChange={(v) => setF({ enabled: v })}
              />
            </FormSection>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2.5 border-t px-5 py-3.5">
            <Button
              className="h-9 rounded-[10px] px-3.5 font-bold text-[13px] shadow-[0_10px_22px_-12px_rgb(244_114_30/0.9)]"
              onClick={saveForm}
              disabled={save.isPending}
            >
              <CheckIcon />
              {editing ? t("Save") : t("Add")}
            </Button>
            {editing && (
              <Button
                variant="outline"
                className="h-9 rounded-[10px] px-3.5 font-bold text-[13px]"
                onClick={() => test.mutate(editing.id)}
                disabled={test.isPending}
              >
                <SendIcon /> {t("Send test message")}
              </Button>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

// Field puts a label above its control and a help line below.
function Field({
  id,
  label,
  help,
  children,
}: {
  id: string;
  label: string;
  help?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id} className="font-semibold text-[13px]">
        {label}
      </Label>
      {children}
      {help && <p className="text-[12.5px] text-muted-foreground">{help}</p>}
    </div>
  );
}

// FormSection is one titled block of the channel editor; blocks are split by a rule.
function FormSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="border-t py-5 first:border-t-0">
      <h3 className="font-bold text-[15px]">{title}</h3>
      {description && <p className="mt-0.5 text-[13px] text-muted-foreground">{description}</p>}
      <div className="mt-3.5 grid gap-4">{children}</div>
    </section>
  );
}

// ToggleRow is a switch in a bordered row with its label on the left.
function ToggleRow({
  label,
  ariaLabel,
  checked,
  onChange,
}: {
  label: string;
  ariaLabel: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3.5 rounded-xl bg-card px-3.5 py-3 ring-1 ring-border ring-inset">
      <span className="min-w-0 font-semibold text-sm">{label}</span>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={ariaLabel} />
    </div>
  );
}

// StatusPill shows whether a channel is enabled, as a coloured pill with a dot.
function StatusPill({ on }: { on: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-[3px] font-semibold text-[12px]",
        on
          ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
          : "bg-slate-500/12 text-slate-600 dark:text-slate-300",
      )}
    >
      <span className={cn("size-1.5 rounded-full", on ? "bg-emerald-500" : "bg-slate-400")} />
      {on ? t("Enabled") : t("Disabled")}
    </span>
  );
}
