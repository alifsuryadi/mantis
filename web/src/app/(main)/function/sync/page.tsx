"use client";

import * as React from "react";

import {
  ChevronLeftIcon,
  ChevronRightIcon,
  FolderSyncIcon,
  Loader2Icon,
  PlugIcon,
  RefreshCwIcon,
  SearchIcon,
  WrenchIcon,
} from "lucide-react";
import { toast } from "sonner";

import { CONSOLE_TABLE_CLASS, TABLE_SCROLL_CLASS } from "@/components/console-ui";
import { PageTitle } from "@/components/page-title";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import type { SSProject, SSTask } from "@/lib/types";
import { cn } from "@/lib/utils";

import { type Dimension, initialSyncWorkbenchState, syncWorkbenchReducer } from "./_state/sync-workbench.reducer";

type SSStatus = {
  exists: boolean;
  configured: boolean;
  enabled: boolean;
  reachable: boolean;
  url?: string;
  tools: string[];
};

const ASSET_TYPES: { key: string; label: string }[] = [
  { key: "subdomain", label: t("Subdomain") },
  { key: "service", label: t("Service") },
  { key: "app", label: t("App") },
];

// Shared looks of this page, after the console design.
const HEADER_BUTTON_CLASS = "h-9 rounded-[10px] px-3.5 font-bold text-[13px]";
const PRIMARY_SHADOW = "shadow-[0_10px_22px_-12px_rgb(244_114_30/0.9)]";
const FIELD_CLASS = "h-10 rounded-[10px] font-mono text-[13px]";

type PillTone = "green" | "red" | "amber" | "slate";

const PILL_TONE: Record<PillTone, { pill: string; dot: string }> = {
  green: { pill: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300", dot: "bg-emerald-500" },
  red: { pill: "bg-red-500/12 text-red-700 dark:text-red-300", dot: "bg-red-500" },
  amber: { pill: "bg-amber-500/15 text-amber-700 dark:text-amber-300", dot: "bg-amber-500" },
  slate: { pill: "bg-slate-500/12 text-slate-600 dark:text-slate-300", dot: "bg-slate-400" },
};

function Pill({ tone, children }: { tone: PillTone; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-[3px] font-semibold text-[12px]",
        PILL_TONE[tone].pill,
      )}
    >
      <span className={cn("size-1.5 rounded-full", PILL_TONE[tone].dot)} />
      {children}
    </span>
  );
}

// The title row of a card: an orange icon, the bold title and anything after it, actions on the right.
function CardHead({
  icon: Icon,
  title,
  after,
  actions,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: React.ReactNode;
  after?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5">
      <h2 className="flex min-w-0 flex-wrap items-center gap-2 font-bold text-[15px]">
        <Icon className="size-[17px] shrink-0 text-primary" />
        {title}
        {after}
      </h2>
      {actions}
    </div>
  );
}

export default function AssetSyncPage() {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 md:gap-5">
      <div className="min-w-0">
        <PageTitle>{t("Asset sync")}</PageTitle>
        <p className="mt-2 max-w-3xl text-[14.5px] text-muted-foreground">
          {t("Sync assets into the store from external data sources")}
        </p>
      </div>
      <ScopeSentryPanel />
    </div>
  );
}

function ScopeSentryPanel() {
  const [status, setStatus] = React.useState<SSStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = React.useState(true);

  const loadStatus = React.useCallback(() => {
    setLoadingStatus(true);
    api
      .ssStatus()
      .then(setStatus)
      .catch((e) => toast.error(t("Failed to read data source status: {error}", { error: e.message })))
      .finally(() => setLoadingStatus(false));
  }, []);

  React.useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const ready = !!status && status.exists && status.configured && status.enabled;

  return (
    <div className="flex flex-col gap-4">
      <DataSourceCard status={status} loading={loadingStatus} onChanged={loadStatus} />
      {ready ? (
        <SyncWorkbench />
      ) : (
        <Card className="items-center gap-2.5 px-4 py-12 text-center">
          <FolderSyncIcon className="size-8 text-primary/70" aria-hidden="true" />
          <p className="max-w-md text-muted-foreground text-sm">
            {t("Once the data source is ready, you can pick projects / tasks to sync.")}
          </p>
        </Card>
      )}
    </div>
  );
}

// ── Data source card ─────────────────────────────────────────────────────────────────────

function DataSourceCard({
  status,
  loading,
  onChanged,
}: {
  status: SSStatus | null;
  loading: boolean;
  onChanged: () => void;
}) {
  const [url, setUrl] = React.useState("");
  const [apiKey, setApiKey] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (status?.url) setUrl(status.url);
  }, [status?.url]);

  const create = async () => {
    setBusy(true);
    try {
      await api.ssDatasource({});
      toast.success(t("ScopeSentry data source created; fill in the URL and key"));
      onChanged();
    } catch (e) {
      toast.error(t("Create failed: {error}", { error: (e as Error).message }));
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!url.trim()) return toast.error(t("Please enter the MCP URL"));
    setBusy(true);
    try {
      const r = await api.ssDatasource({ url: url.trim(), api_key: apiKey.trim() });
      toast.success(r.enabled ? t("Data source saved and enabled") : t("Saved (enable conditions not yet met)"));
      setApiKey("");
      onChanged();
    } catch (e) {
      toast.error(t("Save failed: {error}", { error: (e as Error).message }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="gap-4 px-4 py-4 sm:px-5">
      <CardHead
        icon={PlugIcon}
        title="ScopeSentry"
        after={<StatusPill status={status} loading={loading} />}
        actions={
          <Button
            variant="outline"
            className="h-9 rounded-[10px] px-3 font-semibold text-[13px]"
            onClick={onChanged}
            disabled={loading}
          >
            <RefreshCwIcon className={cn(loading && "animate-spin")} /> {t("Refresh")}
          </Button>
        }
      />
      {!status?.exists ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/60 px-4 py-3.5">
          <p className="min-w-0 flex-1 basis-64 text-[13px] text-muted-foreground">
            {t("No ScopeSentry data source yet. Creating one adds a placeholder MCP (empty URL/key, disabled).")}
          </p>
          <Button onClick={create} disabled={busy} className={cn(HEADER_BUTTON_CLASS, PRIMARY_SHADOW)}>
            {t("Create data source")}
          </Button>
        </div>
      ) : (
        <>
          {!status.configured && (
            <p className="rounded-[10px] bg-amber-500/10 px-3.5 py-2.5 text-[13px] text-amber-700 dark:text-amber-300">
              {t("The data source is created but not configured; fill in the MCP URL and API key, then enable it.")}
            </p>
          )}
          {status.configured && !status.enabled && (
            <p className="rounded-[10px] bg-amber-500/10 px-3.5 py-2.5 text-[13px] text-amber-700 dark:text-amber-300">
              {t("The data source is configured but not enabled; it will be enabled automatically on save.")}
            </p>
          )}
          <div className="grid gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="ss-url" className="font-semibold text-[13px]">
                MCP URL
              </Label>
              <Input
                id="ss-url"
                className={FIELD_CLASS}
                placeholder="http://<host>:8082/mcp"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ss-key" className="font-semibold text-[13px]">
                {t("API Key (X-API-Key)")}
                <span className="font-normal text-[12px] text-muted-foreground">{t("optional")}</span>
              </Label>
              <Input
                id="ss-key"
                type="password"
                autoComplete="off"
                className={FIELD_CLASS}
                placeholder="ssk_..."
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
              />
              <p className="text-[12px] text-muted-foreground">{t("Leave empty to keep the current value.")}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 border-t pt-4">
            {status.enabled && status.tools.length > 0 && (
              <span className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground">
                <WrenchIcon className="size-3.5" aria-hidden="true" />
                {t("{count} tools discovered", { count: status.tools.length })}
              </span>
            )}
            <Button onClick={save} disabled={busy} className={cn("ml-auto", HEADER_BUTTON_CLASS, PRIMARY_SHADOW)}>
              {t("Save & enable")}
            </Button>
          </div>
        </>
      )}
    </Card>
  );
}

function StatusPill({ status, loading }: { status: SSStatus | null; loading: boolean }) {
  if (loading || !status) return <Pill tone="slate">{t("Checking…")}</Pill>;
  if (!status.exists) return <Pill tone="red">{t("Not created")}</Pill>;
  if (!status.configured) return <Pill tone="amber">{t("Not configured")}</Pill>;
  if (!status.enabled) return <Pill tone="amber">{t("Not enabled")}</Pill>;
  if (status.reachable) return <Pill tone="green">{t("Connected")}</Pill>;
  return <Pill tone="red">{t("Unreachable")}</Pill>;
}

// ── Sync workbench (project / task dimension) ────────────────────────────────────────────────

function SyncWorkbench() {
  const [state, dispatch] = React.useReducer(syncWorkbenchReducer, initialSyncWorkbenchState);
  const { dimension, search } = state.browse;
  const { page, size } = state.pagination;
  const { projects, tasks, loading } = state.list;
  const { assetTypes, createCompany } = state.options;
  const syncing = state.requests.sync.pending;
  const result = state.syncResult;
  const selected = state.selection;

  const load = React.useCallback(() => {
    dispatch({ type: "listLoadStarted" });
    const fn =
      dimension === "project"
        ? api.ssProjects(page, size, search).then((r) => dispatch({ type: "projectsLoaded", projects: r.projects }))
        : api.ssTasks(page, size, search).then((r) => dispatch({ type: "tasksLoaded", tasks: r }));
    fn.catch((e) => toast.error(t("Failed to load the list: {error}", { error: e.message }))).finally(() =>
      dispatch({ type: "listLoadFinished" }),
    );
  }, [dimension, page, size, search]);

  React.useEffect(() => {
    load();
  }, [load]);

  const rows = dimension === "project" ? projects : tasks;
  const idOf = (row: SSProject | SSTask) => (dimension === "project" ? (row as SSProject).id : (row as SSTask).name);

  const chosenTypes = ASSET_TYPES.filter((t) => assetTypes[t.key]).map((t) => t.key);

  const runSync = async () => {
    if (selected.size === 0)
      return toast.error(dimension === "project" ? t("Select at least one project") : t("Select at least one task"));
    if (chosenTypes.length === 0) return toast.error(t("Select at least one asset type"));
    dispatch({ type: "syncStarted" });
    try {
      const r = await api.ssSync({
        dimension,
        targets: [...selected],
        asset_types: chosenTypes,
        create_company: dimension === "project" ? createCompany : false,
      });
      dispatch({ type: "syncSucceeded", result: r });
      const total = Object.values(r.synced ?? {}).reduce((a, b) => a + b, 0);
      toast.success(t("Sync finished; {count} assets ingested in total", { count: total }));
    } catch (e) {
      toast.error(t("Sync failed: {error}", { error: (e as Error).message }));
    } finally {
      dispatch({ type: "request/finished", key: "sync" });
    }
  };

  const rowCheckbox = (id: string, name: string) => (
    <TableCell onClick={(e) => e.stopPropagation()}>
      <Checkbox
        aria-label={name}
        checked={selected.has(id)}
        onCheckedChange={() => dispatch({ type: "selection/toggled", id })}
      />
    </TableCell>
  );

  const renderRows = () => {
    if (loading) {
      return (
        <TableRow>
          <TableCell colSpan={4} className="py-14 text-center">
            <Loader2Icon className="mx-auto size-5 animate-spin text-muted-foreground" aria-label={t("Loading…")} />
          </TableCell>
        </TableRow>
      );
    }
    if (rows.length === 0) {
      return (
        <TableRow>
          <TableCell colSpan={4} className="py-14 text-center text-muted-foreground text-sm">
            <SearchIcon className="mx-auto mb-2 size-6 opacity-40" aria-hidden="true" />
            {t("No data")}
          </TableCell>
        </TableRow>
      );
    }
    if (dimension === "project") {
      return projects.map((p) => (
        <TableRow
          key={p.id}
          className={cn("cursor-pointer", selected.has(p.id) && "bg-primary/8!")}
          onClick={() => dispatch({ type: "selection/toggled", id: p.id })}
        >
          {rowCheckbox(p.id, p.name)}
          <TableCell className="max-w-0 truncate font-bold text-[13px]" title={p.name}>
            {p.name}
          </TableCell>
          <TableCell className="text-[13px]">
            {p.tag ? (
              <span className="whitespace-nowrap rounded-md bg-muted px-2 py-0.5 text-[12px] text-muted-foreground">
                {p.tag}
              </span>
            ) : (
              <span className="text-muted-foreground">—</span>
            )}
          </TableCell>
          <TableCell className="text-right text-[13px] tabular-nums">{p.AssetCount ?? 0}</TableCell>
        </TableRow>
      ));
    }
    return tasks.map((task) => (
      <TableRow
        key={task.id}
        className={cn("cursor-pointer", selected.has(task.name) && "bg-primary/8!")}
        onClick={() => dispatch({ type: "selection/toggled", id: task.name })}
      >
        {rowCheckbox(task.name, task.name)}
        <TableCell className="max-w-0 truncate font-bold text-[13px]" title={task.name}>
          {task.name}
        </TableCell>
        <TableCell>
          {task.progress != null ? (
            <Pill tone={task.progress === 100 ? "green" : "amber"}>{`${task.progress}%`}</Pill>
          ) : (
            <span className="text-muted-foreground">—</span>
          )}
        </TableCell>
        <TableCell className="whitespace-nowrap text-[13px] text-muted-foreground tabular-nums">
          {task.endTime || task.creatTime || "—"}
        </TableCell>
      </TableRow>
    ));
  };

  return (
    <Card className="gap-0 overflow-hidden py-0">
      {/* Title + dimension switch */}
      <div className="flex flex-col gap-4 px-4 pt-4 pb-3.5 sm:px-5">
        <CardHead
          icon={FolderSyncIcon}
          title={t("Pick data to sync")}
          actions={
            <Tabs
              value={dimension}
              onValueChange={(v) => dispatch({ type: "dimensionChanged", dimension: v as Dimension })}
            >
              <TabsList className="h-9! rounded-[10px] ring-1 ring-border">
                <TabsTrigger value="project" className="rounded-[7px] px-3 font-semibold text-[13px]">
                  {t("By project")}
                </TabsTrigger>
                <TabsTrigger value="task" className="rounded-[7px] px-3 font-semibold text-[13px]">
                  {t("By task")}
                </TabsTrigger>
              </TabsList>
            </Tabs>
          }
        />

        {/* Asset types + options */}
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-[13px] text-muted-foreground">{t("Assets to sync:")}</span>
          <div className="flex flex-wrap gap-1.5">
            {ASSET_TYPES.map((type) => {
              const on = !!assetTypes[type.key];
              return (
                <button
                  key={type.key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => dispatch({ type: "assetTypeToggled", key: type.key, checked: !on })}
                  className={cn(
                    "inline-flex h-9 items-center gap-1.5 rounded-full px-3 font-semibold text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                    on
                      ? "bg-sidebar text-white dark:ring-1 dark:ring-white/10"
                      : "bg-card text-muted-foreground ring-1 ring-border hover:text-foreground",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn("size-2 rounded-full bg-primary transition-transform", on ? "scale-100" : "scale-0")}
                  />
                  {type.label}
                </button>
              );
            })}
          </div>
          {dimension === "project" && (
            <label
              htmlFor="create-company"
              className="flex cursor-pointer items-center gap-3 rounded-xl bg-card px-3 py-2 font-semibold text-[13px] ring-1 ring-border"
            >
              {t("Create a company per project and write its asset scope")}
              <Switch
                id="create-company"
                checked={createCompany}
                onCheckedChange={(c) => dispatch({ type: "createCompanyChanged", checked: !!c })}
              />
            </label>
          )}
        </div>
      </div>

      {/* Search + actions */}
      <div className="flex shrink-0 flex-wrap items-center gap-2.5 border-t px-4 py-3.5 sm:px-5">
        <InputGroup className="h-10 w-full rounded-[11px] sm:max-w-[280px]">
          <InputGroupInput
            type="search"
            placeholder={dimension === "project" ? t("Search project names") : t("Search task names")}
            aria-label={dimension === "project" ? t("Search project names") : t("Search task names")}
            value={search}
            onChange={(e) => dispatch({ type: "searchChanged", search: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                dispatch({ type: "searchSubmitted" });
                load();
              }
            }}
          />
          <InputGroupAddon>
            <SearchIcon aria-hidden="true" />
          </InputGroupAddon>
        </InputGroup>
        <Button
          variant="outline"
          size="icon"
          className="size-9 rounded-[10px]"
          onClick={load}
          disabled={loading}
          aria-label={t("Refresh")}
          title={t("Refresh")}
        >
          <RefreshCwIcon className={cn(loading && "animate-spin")} />
        </Button>
        <span className="text-[13px] text-muted-foreground tabular-nums">
          {t("{count} selected", { count: selected.size })}
        </span>
        <Button
          onClick={runSync}
          disabled={syncing || selected.size === 0}
          className={cn("ml-auto", HEADER_BUTTON_CLASS, PRIMARY_SHADOW)}
        >
          {syncing ? <Loader2Icon className="animate-spin" /> : <FolderSyncIcon />} {t("Sync selected")}
        </Button>
      </div>

      {/* List */}
      <div className={cn(TABLE_SCROLL_CLASS, "max-h-[70vh] border-t")}>
        <Table className={cn(CONSOLE_TABLE_CLASS, "min-w-[36rem] table-fixed")}>
          <TableHeader className="sticky top-0 z-10">
            <TableRow>
              <TableHead className="w-12">
                <Checkbox
                  aria-label={t("Select all")}
                  checked={rows.length > 0 && selected.size === rows.length}
                  onCheckedChange={() => dispatch({ type: "allRowsToggled", ids: rows.map(idOf) })}
                />
              </TableHead>
              <TableHead>{dimension === "project" ? t("Project name") : t("Task name")}</TableHead>
              {dimension === "project" ? (
                <>
                  <TableHead className="w-[30%]">{t("Tag")}</TableHead>
                  <TableHead className="w-28 text-right">{t("Assets")}</TableHead>
                </>
              ) : (
                <>
                  <TableHead className="w-32">{t("Status")}</TableHead>
                  <TableHead className="w-48">{t("Time")}</TableHead>
                </>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>{renderRows()}</TableBody>
        </Table>
      </div>

      {/* Paging */}
      <div className="flex shrink-0 items-center justify-end gap-2 border-t px-4 py-2.5 text-[13px] text-muted-foreground sm:px-5">
        <Button
          variant="outline"
          size="icon"
          className="size-8 rounded-[9px]"
          disabled={page <= 1 || loading}
          aria-label={t("Previous page")}
          onClick={() => dispatch({ type: "pageStepped", delta: -1 })}
        >
          <ChevronLeftIcon />
        </Button>
        <span className="tabular-nums">{t("Page {page}", { page })}</span>
        <Button
          variant="outline"
          size="icon"
          className="size-8 rounded-[9px]"
          disabled={rows.length < size || loading}
          aria-label={t("Next page")}
          onClick={() => dispatch({ type: "pageStepped", delta: 1 })}
        >
          <ChevronRightIcon />
        </Button>
      </div>

      {/* Result */}
      {result && <SyncResult result={result} />}
    </Card>
  );
}

function SyncResult({ result }: { result: Awaited<ReturnType<typeof api.ssSync>> }) {
  const synced = result.synced ?? {};
  const labels: Record<string, string> = { subdomain: t("Subdomain"), service: t("Service"), app: t("App"), ip: "IP" };
  return (
    <section role="status" className="space-y-2.5 border-t bg-muted/40 px-4 py-3.5 text-[13px] sm:px-5">
      <div className="flex flex-wrap gap-2">
        {Object.entries(synced).map(([k, v]) => (
          <span
            key={k}
            className="inline-flex items-center gap-1.5 rounded-full bg-card px-2.5 py-[3px] font-semibold text-[12px] ring-1 ring-border"
          >
            {labels[k] ?? k}
            <span className="text-primary tabular-nums">{v}</span>
          </span>
        ))}
      </div>
      {result.companies && result.companies.length > 0 && (
        <p className="text-muted-foreground">
          {t("Companies created/updated: {names}", { names: result.companies.join(", ") })}
        </p>
      )}
      {result.warnings && result.warnings.length > 0 && (
        <ul className="list-inside list-disc text-amber-700 dark:text-amber-300">
          {result.warnings.map((wm) => (
            <li key={wm}>{wm}</li>
          ))}
        </ul>
      )}
      {result.errors && result.errors.length > 0 && (
        <ul className="list-inside list-disc text-red-700 dark:text-red-300">
          {result.errors.slice(0, 20).map((em) => (
            <li key={em}>{em}</li>
          ))}
          {result.errors.length > 20 && <li>{t("… {count} errors in total", { count: result.errors.length })}</li>}
        </ul>
      )}
    </section>
  );
}
