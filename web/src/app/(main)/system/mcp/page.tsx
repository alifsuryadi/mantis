"use client";

import * as React from "react";

import { type Query, useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  GlobeIcon,
  Loader2Icon,
  PencilIcon,
  PlugIcon,
  PlusIcon,
  RadioIcon,
  RefreshCwIcon,
  SearchIcon,
  TerminalIcon,
  Trash2Icon,
  WrenchIcon,
} from "lucide-react";
import { toast } from "sonner";

import { LINE_TAB_CLASS, LINE_TABS_LIST_CLASS, TabCount } from "@/components/console-ui";
import { PageTitle } from "@/components/page-title";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { intlLocale, t } from "@/i18n";
import { api } from "@/lib/api";
import { refreshQueries, writeQueryData } from "@/lib/query/client";
import { type ReadState, watchFreshRead } from "@/lib/query/fresh-read";
import { queryKeys } from "@/lib/query/keys";
import { retryToast, useReadState } from "@/lib/query/use-fresh-read";
import { useQueryErrorToast } from "@/lib/query/use-query-error-toast";
import type { MCPServer } from "@/lib/types";
import { cn } from "@/lib/utils";

import {
  type FormState,
  initialMCPPageState,
  type MCPEditorTab,
  mcpPageReducer,
  type Transport,
} from "./_state/mcp-page.reducer";

const VISIBILITY_TOAST = "mcp-visibility-failed";

// ── Mantis console pieces (local to this page) ─────────────────────────────

const HEADER_BUTTON_CLASS = "h-9 rounded-[10px] px-3.5 font-bold text-[13px]";
const PRIMARY_SHADOW_CLASS = "shadow-[0_10px_22px_-12px_rgb(244_114_30/0.9)]";
const FIELD_LABEL_CLASS = "font-semibold text-[13px]";
const FIELD_INPUT_CLASS = "h-10 rounded-[10px] bg-card dark:bg-card";

type PillTone = "green" | "red" | "slate";
const PILL_TONE: Record<PillTone, { pill: string; dot: string }> = {
  green: { pill: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300", dot: "bg-emerald-500" },
  red: { pill: "bg-red-500/12 text-red-700 dark:text-red-300", dot: "bg-red-500" },
  slate: { pill: "bg-slate-500/12 text-slate-600 dark:text-slate-300", dot: "bg-slate-400" },
};

function StatusPill({ tone, children }: { tone: PillTone; children: React.ReactNode }) {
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

// A drawer section: bold title, optional hint, then its fields. Sections are separated by a rule.
function FormSection({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="border-t py-5 first:border-t-0">
      <h3 className="font-bold text-[15px]">{title}</h3>
      {hint && <p className="mt-0.5 text-[13px] text-muted-foreground">{hint}</p>}
      <div className="mt-3.5 grid gap-3.5">{children}</div>
    </section>
  );
}

// A toggle chip: navy with an orange dot when on.
function ChipToggle({
  on,
  disabled,
  onClick,
  children,
}: {
  on: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 font-semibold text-[13px] transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        on
          ? "bg-sidebar text-white dark:bg-primary/15 dark:text-foreground dark:ring-1 dark:ring-primary/40"
          : "bg-card text-muted-foreground ring-1 ring-border hover:text-foreground",
      )}
    >
      {on && <span className="size-2 rounded-full bg-primary" />}
      {children}
    </button>
  );
}

const TRANSPORTS: { value: Transport; label: () => string; hint: () => string; icon: typeof TerminalIcon }[] = [
  { value: "stdio", label: () => t("stdio (local)"), hint: () => t("Local process"), icon: TerminalIcon },
  { value: "http", label: () => t("http (remote)"), hint: () => t("Streamable HTTP"), icon: GlobeIcon },
  { value: "sse", label: () => t("sse (legacy)"), hint: () => t("Older remote servers"), icon: RadioIcon },
];

export default function MCPPage() {
  const [state, dispatch] = React.useReducer(mcpPageReducer, initialMCPPageState);
  const { open, editing, tab, form } = state.editor; // editing null = add mode
  const [query, setQuery] = React.useState("");

  const queryClient = useQueryClient();
  const agentsQuery = useQuery({ queryKey: queryKeys.agents(), queryFn: api.agents });
  const agents = agentsQuery.data ?? [];
  useQueryErrorToast(agentsQuery, (message) => t("Load failed: {error}", { error: message }));
  const serversQuery = useQuery({ queryKey: queryKeys.mcpServers(), queryFn: api.mcpServers });
  const servers = serversQuery.data ?? [];
  const serversRead = useReadState(queryKeys.mcpServers());
  const serversFresh = serversRead.fresh;
  const visibilityQueries = useQueries({
    queries: servers.map((s) => ({
      queryKey: queryKeys.resourceVisibility("mcp", s.id),
      queryFn: () => api.resourceVisibility("mcp", s.id),
    })),
  });
  const visibility: Record<number, string[]> = {};
  servers.forEach((s, i) => {
    visibility[s.id] = visibilityQueries[i]?.data ?? [];
  });
  const [visibilityRead, setVisibilityRead] = React.useState<Record<number, ReadState>>({});
  const [visibilityFailed, setVisibilityFailed] = React.useState<Record<number, string>>({});
  React.useEffect(() => {
    const watch = watchFreshRead(
      queryClient,
      queryKeys.resourceVisibilityOf("mcp"),
      {
        onChange: (key, read) => {
          const id = Number(key[2]);
          setVisibilityRead((current) => ({ ...current, [id]: read }));
          if (read.fresh) {
            setVisibilityFailed((current) =>
              Object.fromEntries(Object.entries(current).filter(([k]) => Number(k) !== id)),
            );
          }
        },
        onFailed: (key, error) => setVisibilityFailed((current) => ({ ...current, [Number(key[2])]: error.message })),
      },
      { exact: false },
    );
    return () => {
      watch.stop();
      toast.dismiss(VISIBILITY_TOAST);
    };
  }, [queryClient]);
  const failedServers = servers.filter((s) => visibilityFailed[s.id] !== undefined);
  const failedIds = failedServers.map((s) => s.id).join(",");
  const visibilityFailure = failedServers.map((s) => `${s.name}: ${visibilityFailed[s.id]}`).join("; ");
  React.useEffect(() => {
    if (!visibilityFailure) {
      toast.dismiss(VISIBILITY_TOAST);
      return;
    }
    const failed = {
      queryKey: queryKeys.resourceVisibilityOf("mcp"),
      predicate: (query: Query) => failedIds.split(",").includes(String(query.queryKey[2])),
    };
    retryToast(VISIBILITY_TOAST, visibilityFailure, async () => {
      await queryClient.cancelQueries(failed);
      await queryClient.refetchQueries(failed);
    });
  }, [visibilityFailure, failedIds, queryClient]);
  const toolsQuery = useQuery({
    queryKey: queryKeys.mcpTools(editing?.id ?? 0),
    queryFn: () => api.mcpTools(editing?.id ?? 0),
    enabled: open && editing !== null,
  });
  useQueryErrorToast(toolsQuery, (message) => t("Load failed: {error}", { error: message }));
  const tools = editing ? (toolsQuery.data ?? []) : [];
  const toolsLoading = editing !== null && toolsQuery.isPending;

  const reload = () => {
    void refreshQueries(queryClient, { queryKey: queryKeys.agents() });
    void refreshQueries(queryClient, { queryKey: queryKeys.mcpServers() });
    void refreshQueries(queryClient, { queryKey: queryKeys.resourceVisibilityOf("mcp") });
  };

  const draft = React.useRef<FormState | null>(null);
  React.useEffect(() => {
    if (open && !editing) draft.current = form;
  }, [open, editing, form]);

  function setF(patch: Partial<FormState>) {
    if (!editing) draft.current = { ...form, ...patch };
    dispatch({ type: "formFieldChanged", patch });
  }

  function parseEnv(text: string): Record<string, string> {
    const out: Record<string, string> = {};
    for (const line of text.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const idx = trimmed.indexOf("=");
      if (idx > 0) {
        const key = trimmed.slice(0, idx).trim();
        if (key) out[key] = trimmed.slice(idx + 1).trim();
      }
    }
    return out;
  }
  function envToText(env: Record<string, string> | undefined): string {
    return Object.entries(env ?? {})
      .map(([k, v]) => `${k}=${v}`)
      .join("\n");
  }

  function openAdd() {
    dispatch({ type: "newServerOpened" });
    if (draft.current) dispatch({ type: "formFieldChanged", patch: draft.current });
  }

  function openEdit(s: MCPServer) {
    if (!serversFresh) return;
    dispatch({
      type: "editServerOpened",
      server: s,
      form: {
        name: s.name,
        transport: s.transport,
        command: s.command ?? "",
        args: (s.args ?? []).join(" "),
        url: s.url ?? "",
        env: envToText(s.env),
        insecure: s.insecure ?? false,
        timeoutSeconds: s.timeout_seconds ? String(s.timeout_seconds) : "",
      },
    });
  }

  const save = useMutation({
    mutationFn: (server: Parameters<typeof api.saveMcpServer>[0]) => api.saveMcpServer(server),
    gcTime: 0,
    onSettled: () => {
      save.reset();
    },
    onSuccess: (_, server) => {
      toast.success(server.id !== undefined ? t("Saved") : t("MCP server added"));
      if (server.id === undefined) draft.current = null;
      if (server.id === undefined) dispatch({ type: "editorChanged", patch: { open: false } });
      reload();
    },
    onError: (e) => toast.error(t("Save failed: {error}", { error: e.message })),
  });

  function saveForm() {
    if (!form.name.trim()) {
      toast.error(t("Please fill in the name"));
      return;
    }
    if (form.transport === "stdio" && !form.command.trim()) {
      toast.error(t("Please fill in the command"));
      return;
    }
    if (form.transport !== "stdio" && !form.url.trim()) {
      toast.error(t("Please fill in the remote URL"));
      return;
    }
    const current = editing ? servers.find((s) => s.id === editing.id) : undefined;
    if (editing && (!serversFresh || !current)) return;
    const base =
      form.transport !== "stdio"
        ? {
            transport: form.transport,
            url: form.url.trim(),
            command: "",
            args: [] as string[],
            env: parseEnv(form.env), // in remote mode env holds request headers
            insecure: form.insecure,
            ...(Number.isFinite(Number(form.timeoutSeconds)) && Number(form.timeoutSeconds) > 0
              ? { timeout_seconds: Number(form.timeoutSeconds) }
              : {}),
          }
        : {
            transport: "stdio" as const,
            command: form.command.trim(),
            args: form.args.trim() ? form.args.trim().split(/\s+/) : [],
            env: parseEnv(form.env),
            insecure: false,
          };
    save.mutate({
      ...(editing ? { id: editing.id } : {}),
      name: form.name.trim(),
      enabled: current ? current.enabled : true,
      ...base,
    });
  }

  const refresh = useMutation({
    mutationFn: (id: number) => api.refreshMcpServer(id),
    onSuccess: (found, id) => {
      void writeQueryData(queryClient, queryKeys.mcpTools(id), found);
      toast.success(t("Found {count} tools", { count: found.length }));
      reload();
    },
    onError: (e) => toast.error(t("Refresh failed: {error}", { error: e.message })),
  });

  async function removeServer(s: MCPServer) {
    if (!serversRead.seen) return;
    try {
      await api.deleteMcpServer(s.id);
      toast.success(t("Deleted: {name}", { name: s.name }));
      dispatch({ type: "editorChanged", patch: { open: false } });
      reload();
    } catch (e) {
      toast.error(t("Delete failed: {error}", { error: (e as Error).message }));
    }
  }

  async function toggleEnabled(s: MCPServer) {
    if (!serversFresh) return;
    try {
      await api.saveMcpServer({ ...s, enabled: !s.enabled });
      reload();
    } catch (e) {
      toast.error(t("Operation failed: {error}", { error: (e as Error).message }));
    }
  }

  const canToggleVisibility = (serverId: number, on: boolean) =>
    on ? !!visibilityRead[serverId]?.seen : !!visibilityRead[serverId]?.fresh && serversFresh;
  async function toggleVisibility(serverId: number, agentId: string, agentName: string) {
    const on = (visibility[serverId] ?? []).includes(agentId);
    if (!canToggleVisibility(serverId, on)) return;
    try {
      await api.toggleVisibility(agentId, "mcp", serverId, !on);
      toast.success(
        on
          ? t('Revoked visibility from "{agent}"', { agent: agentName })
          : t('Granted visibility to "{agent}"', { agent: agentName }),
      );
      reload();
    } catch (e) {
      toast.error(t("Operation failed: {error}", { error: (e as Error).message }));
    }
  }

  function renderForm() {
    return (
      <FormSection title={t("Server")}>
        <div className="grid gap-2">
          <Label className={FIELD_LABEL_CLASS}>{t("Transport")}</Label>
          <div role="radiogroup" aria-label={t("Transport")} className="grid gap-2 sm:grid-cols-3">
            {TRANSPORTS.map((opt) => {
              const on = form.transport === opt.value;
              return (
                // biome-ignore lint/a11y/useSemanticElements: a card-style radio, styled like the console's option tiles
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setF({ transport: opt.value })}
                  className={cn(
                    "relative flex flex-col gap-1 rounded-xl bg-card px-3.5 py-3 text-left transition",
                    on ? "bg-primary/8 ring-2 ring-primary" : "ring-1 ring-border hover:-translate-y-px",
                  )}
                >
                  <opt.icon className="size-[18px] text-blue-700 dark:text-blue-300" />
                  <b className="text-[14px]">{opt.label()}</b>
                  <small className="text-[12.5px] text-muted-foreground">{opt.hint()}</small>
                  <span
                    aria-hidden
                    className={cn(
                      "absolute top-2.5 right-2.5 size-[18px] rounded-full transition",
                      on
                        ? "bg-primary shadow-[inset_0_0_0_4px_var(--card)] ring-2 ring-primary"
                        : "ring-[1.5px] ring-border",
                    )}
                  />
                </button>
              );
            })}
          </div>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="m-name" className={FIELD_LABEL_CLASS}>
            {t("Name")}
          </Label>
          <Input
            id="m-name"
            className={cn(FIELD_INPUT_CLASS, "font-mono")}
            placeholder="filesystem"
            value={form.name}
            onChange={(e) => setF({ name: e.target.value })}
          />
        </div>
        {form.transport === "stdio" ? (
          <>
            <div className="grid gap-2">
              <Label htmlFor="m-cmd" className={FIELD_LABEL_CLASS}>
                {t("Command")}
              </Label>
              <Input
                id="m-cmd"
                className={cn(FIELD_INPUT_CLASS, "font-mono")}
                placeholder="npx"
                value={form.command}
                onChange={(e) => setF({ command: e.target.value })}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="m-args" className={FIELD_LABEL_CLASS}>
                {t("Arguments (space-separated)")}
              </Label>
              <Input
                id="m-args"
                className={cn(FIELD_INPUT_CLASS, "font-mono")}
                placeholder="-y @modelcontextprotocol/server-filesystem /data"
                value={form.args}
                onChange={(e) => setF({ args: e.target.value })}
              />
            </div>
          </>
        ) : (
          <>
            <div className="grid gap-2">
              <Label htmlFor="m-url" className={FIELD_LABEL_CLASS}>
                {t("Remote URL")}
              </Label>
              <Input
                id="m-url"
                className={cn(FIELD_INPUT_CLASS, "font-mono")}
                placeholder="https://mcp.example.com/mcp"
                value={form.url}
                onChange={(e) => setF({ url: e.target.value })}
              />
              <div className="flex items-center gap-2 text-[13px]">
                <Checkbox
                  aria-label={t("Skip TLS certificate verification (self-signed certs)")}
                  checked={form.insecure}
                  onCheckedChange={(v) => setF({ insecure: v === true })}
                />
                {t("Skip TLS certificate verification (self-signed certs)")}
              </div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="m-timeout" className={FIELD_LABEL_CLASS}>
                {t("Request timeout (seconds, default 120)")}
              </Label>
              <Input
                id="m-timeout"
                type="number"
                min={5}
                className={cn(FIELD_INPUT_CLASS, "sm:w-40")}
                placeholder="120"
                value={form.timeoutSeconds}
                onChange={(e) => setF({ timeoutSeconds: e.target.value })}
              />
            </div>
          </>
        )}
        <div className="grid gap-2">
          <Label htmlFor="m-env" className={FIELD_LABEL_CLASS}>
            {form.transport !== "stdio"
              ? t("Request headers (one KEY=VALUE per line, e.g. Authorization=Bearer xxx)")
              : t("Environment variables (one KEY=VALUE per line)")}
          </Label>
          <Textarea
            id="m-env"
            className="min-h-24 rounded-[10px] bg-card font-mono text-[13px] dark:bg-card"
            placeholder={form.transport !== "stdio" ? "Authorization=Bearer xxxx" : "API_KEY=xxxx\nFOO=bar"}
            value={form.env}
            onChange={(e) => setF({ env: e.target.value })}
          />
        </div>
      </FormSection>
    );
  }

  // Visibility is granted per agent and applies at once (edit mode only: a new server has no id yet).
  function renderVisibility(serverId: number) {
    const granted = visibility[serverId] ?? [];
    return (
      <FormSection title={t("Visibility (granted per agent)")}>
        {!agentsQuery.data ? (
          <p className="text-[13px] text-muted-foreground">{t("Loading…")}</p>
        ) : agents.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">{t("(no agents)")}</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {agents.map((a) => {
              const on = granted.includes(a.id);
              return (
                <ChipToggle
                  key={a.key}
                  on={on}
                  disabled={!canToggleVisibility(serverId, on)}
                  onClick={() => toggleVisibility(serverId, a.id, a.name)}
                >
                  {a.name}
                </ChipToggle>
              );
            })}
          </div>
        )}
      </FormSection>
    );
  }

  function renderTools() {
    return (
      <div className="flex flex-col gap-3 py-5">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[13px] text-muted-foreground tabular-nums">
            {t("{count} tools", { count: tools.length })}
          </span>
          <Button
            variant="outline"
            className="h-9 rounded-[10px] px-3 font-semibold text-[13px]"
            disabled={refresh.isPending}
            onClick={() => editing && refresh.mutate(editing.id)}
          >
            <RefreshCwIcon className={refresh.isPending ? "animate-spin" : ""} /> {t("Refresh")}
          </Button>
        </div>
        {toolsLoading ? (
          <p className="text-[13px] text-muted-foreground">{t("Loading…")}</p>
        ) : tools.length === 0 ? (
          <p className="rounded-xl border border-dashed p-6 text-center text-[13px] text-muted-foreground">
            {t("No tools discovered yet; click refresh to fetch again.")}
          </p>
        ) : (
          <div className="grid gap-1.5">
            {tools.map((tool) => (
              <div key={tool.name} className="flex gap-3 rounded-[10px] bg-card px-3.5 py-2.5 ring-1 ring-border">
                <WrenchIcon className="mt-0.5 size-4 shrink-0 text-primary" />
                <div className="min-w-0">
                  <code className="font-mono font-semibold text-[13px]">{tool.name}</code>
                  {tool.description && (
                    <p className="mt-0.5 text-[12.5px] text-muted-foreground leading-relaxed">{tool.description}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  const q = query.trim().toLowerCase();
  const shown = q
    ? servers.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.transport.toLowerCase().includes(q) ||
          (s.url ?? "").toLowerCase().includes(q) ||
          (s.command ?? "").toLowerCase().includes(q),
      )
    : servers;
  const saveDisabled = save.isPending || (editing !== null && !serversFresh);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 md:gap-5">
      {/* Header */}
      <div className="min-w-0">
        <PageTitle>MCP</PageTitle>
        <p className="mt-2 max-w-3xl text-[14.5px] text-muted-foreground">
          {t("External MCP tool servers · visibility granted per agent.")}
        </p>
      </div>

      <Card className="gap-0 overflow-hidden py-0">
        {/* Toolbar */}
        <div className="flex shrink-0 flex-wrap items-center gap-2.5 border-b px-4 py-3.5">
          <InputGroup className="h-10 w-full rounded-[11px] sm:max-w-[260px]">
            <InputGroupInput
              type="search"
              placeholder={t("Search servers")}
              aria-label={t("Search servers")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <InputGroupAddon>
              <SearchIcon aria-hidden="true" />
            </InputGroupAddon>
          </InputGroup>
          <span className="text-[13px] text-muted-foreground tabular-nums">
            {t("{shown} of {total}", { shown: shown.length, total: servers.length })}
          </span>
          <Button className={cn(HEADER_BUTTON_CLASS, PRIMARY_SHADOW_CLASS, "ml-auto")} onClick={openAdd}>
            <PlusIcon data-icon="inline-start" /> {t("Add MCP")}
          </Button>
        </div>

        {/* Server cards */}
        {!serversQuery.data ? (
          <div className="px-4 py-14 text-center">
            {serversQuery.isError ? (
              <p className="text-destructive text-sm">
                {t("Load failed: {error}", { error: serversQuery.error?.message ?? "" })}
              </p>
            ) : (
              <Loader2Icon className="mx-auto size-5 animate-spin text-muted-foreground" />
            )}
          </div>
        ) : shown.length === 0 ? (
          <div className="grid place-items-center gap-1.5 px-4 py-12 text-center text-muted-foreground text-sm">
            {q ? <SearchIcon className="size-7 opacity-50" /> : <PlugIcon className="size-7 opacity-50" />}
            <b className="text-foreground">{q ? t("Nothing matches") : t("No MCP servers yet")}</b>
            <span>{q ? t("Clear the search to see every server.") : t('Use "Add MCP" to add the first one.')}</span>
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,290px),1fr))] gap-3.5 p-4">
            {shown.map((s) => {
              const granted = new Set(visibility[s.id] ?? []);
              const tags = agents.filter((a) => granted.has(a.id)).map((a) => a.name);
              const toolCount = s.tools?.length ?? 0;
              const refreshing = refresh.isPending && refresh.variables === s.id;
              return (
                // biome-ignore lint/a11y/useSemanticElements: the card holds its own buttons, so it cannot be a <button>
                <div
                  key={s.id}
                  role="button"
                  tabIndex={0}
                  aria-label={t("Edit {key}", { key: s.name })}
                  onClick={(e) => {
                    if (e.target instanceof Element && e.target.closest("[data-card-click-ignore]")) return;
                    openEdit(s);
                  }}
                  onKeyDown={(e) => {
                    if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
                    e.preventDefault();
                    openEdit(s);
                  }}
                  className={cn(
                    "group flex cursor-pointer flex-col gap-2.5 rounded-[14px] bg-card p-[18px] text-left ring-1 ring-border transition duration-300 hover:-translate-y-[3px] hover:shadow-[0_18px_36px_-22px_rgb(30_38_54/0.45)] hover:ring-foreground/25 focus-visible:outline-2 focus-visible:outline-primary",
                    !s.enabled && "opacity-70",
                  )}
                >
                  <div className="flex items-center gap-3">
                    <span className="grid size-[42px] flex-none place-items-center rounded-xl bg-blue-500/14 text-blue-700 transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-105 dark:text-blue-300">
                      <PlugIcon className="size-[19px]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <b className="block truncate text-[15px]" title={s.name}>
                        {s.name}
                      </b>
                      <small
                        className="block truncate font-mono text-[12.5px] text-muted-foreground uppercase"
                        lang="en"
                      >
                        {s.transport}
                      </small>
                    </div>
                  </div>

                  {s.last_connect_ok === false ? (
                    <p
                      className="line-clamp-2 text-[13.5px] text-red-700 dark:text-red-300"
                      title={s.last_connect_err ?? t("connect failed")}
                    >
                      {t("down: {error}", {
                        error: s.last_connect_err ? s.last_connect_err.slice(0, 60) : t("connect failed"),
                      })}
                    </p>
                  ) : (
                    <p className="line-clamp-2 text-[13.5px] text-muted-foreground">
                      {s.last_connect_ok === true
                        ? t("ok {time}", {
                            time: s.last_connect_at ? new Date(s.last_connect_at).toLocaleTimeString(intlLocale) : "",
                          })
                        : t("not connected yet")}
                      {" · "}
                      {toolCount > 0 ? t("{count} tools", { count: toolCount }) : t("No tools discovered yet")}
                    </p>
                  )}

                  {tags.length > 0 && (
                    <span className="flex flex-wrap gap-1">
                      {tags.slice(0, 5).map((name) => (
                        <span
                          key={name}
                          className="whitespace-nowrap rounded-md bg-muted px-2 py-0.5 text-[12px] text-muted-foreground"
                        >
                          {name}
                        </span>
                      ))}
                      {tags.length > 5 && (
                        <span className="rounded-md bg-muted px-2 py-0.5 text-[12px] text-muted-foreground">
                          +{tags.length - 5}
                        </span>
                      )}
                    </span>
                  )}

                  <div className="mt-auto flex items-center gap-2 border-t pt-2.5" data-card-click-ignore>
                    {s.last_connect_ok === true ? (
                      <StatusPill tone="green">{t("Connected")}</StatusPill>
                    ) : s.last_connect_ok === false ? (
                      <StatusPill tone="red">{t("Down")}</StatusPill>
                    ) : (
                      <StatusPill tone="slate">{t("Not connected")}</StatusPill>
                    )}
                    <div className="ml-auto flex items-center gap-1">
                      <Switch
                        className="mr-1.5"
                        checked={s.enabled}
                        disabled={!serversFresh}
                        onCheckedChange={() => toggleEnabled(s)}
                        aria-label={t("Enable")}
                        title={t("Enable")}
                      />
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-9 rounded-[10px] text-muted-foreground"
                        aria-label={t("Refresh")}
                        title={t("Refresh")}
                        disabled={refresh.isPending}
                        onClick={() => refresh.mutate(s.id)}
                      >
                        <RefreshCwIcon className={cn("size-4", refreshing && "animate-spin")} />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-9 rounded-[10px] text-muted-foreground"
                        aria-label={t("Edit")}
                        title={t("Edit")}
                        disabled={!serversFresh}
                        onClick={() => openEdit(s)}
                      >
                        <PencilIcon className="size-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-9 rounded-[10px] text-muted-foreground hover:text-destructive"
                        aria-label={t("Delete")}
                        title={t("Delete")}
                        disabled={!serversRead.seen}
                        onClick={() => removeServer(s)}
                      >
                        <Trash2Icon className="size-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Sheet open={open} onOpenChange={(next) => dispatch({ type: "editorChanged", patch: { open: next } })}>
        <SheetContent className="w-full! max-w-none! gap-0 bg-background p-0 sm:w-[600px]! sm:max-w-[600px]!">
          <SheetHeader className="flex-row items-center gap-3 border-b bg-card px-5 py-4 pr-12">
            <span
              aria-hidden
              className="grid size-10 flex-none place-items-center rounded-xl bg-sidebar text-primary dark:ring-1 dark:ring-white/10"
            >
              {editing ? <PencilIcon className="size-[18px]" /> : <PlusIcon className="size-[18px]" />}
            </span>
            <div className="min-w-0">
              <SheetTitle className={cn("truncate text-[19px]", editing && "font-mono")}>
                {editing ? editing.name : t("Add MCP server")}
              </SheetTitle>
              <SheetDescription className="text-[13px]">
                {t("stdio (local process) or http (remote Streamable HTTP)")}
              </SheetDescription>
            </div>
          </SheetHeader>

          {editing ? (
            <Tabs
              value={tab}
              onValueChange={(v) => dispatch({ type: "editorChanged", patch: { tab: v as MCPEditorTab } })}
              className="flex min-h-0 flex-1 flex-col gap-0"
            >
              <div className="shrink-0 bg-card px-3">
                <TabsList variant="line" className={cn(LINE_TABS_LIST_CLASS, "border-b-0")}>
                  <TabsTrigger value="config" className={LINE_TAB_CLASS}>
                    <PlugIcon />
                    {t("Config")}
                  </TabsTrigger>
                  <TabsTrigger value="tools" className={LINE_TAB_CLASS}>
                    <WrenchIcon />
                    {t("Tools")}
                    <TabCount value={tools.length ? tools.length : null} />
                  </TabsTrigger>
                </TabsList>
              </div>
              <TabsContent value="config" className="mt-0 flex min-h-0 flex-1 flex-col border-t">
                <div className="min-h-0 flex-1 overflow-y-auto px-5">
                  {renderForm()}
                  {renderVisibility(editing.id)}
                </div>
                <div className="flex shrink-0 items-center justify-end gap-2 border-t bg-card px-5 py-3.5">
                  <Button
                    className={cn(HEADER_BUTTON_CLASS, PRIMARY_SHADOW_CLASS)}
                    onClick={saveForm}
                    disabled={saveDisabled}
                  >
                    {t("Save")}
                  </Button>
                </div>
              </TabsContent>
              <TabsContent value="tools" className="mt-0 min-h-0 flex-1 overflow-y-auto border-t px-5">
                {renderTools()}
              </TabsContent>
            </Tabs>
          ) : (
            <>
              <div className="min-h-0 flex-1 overflow-y-auto px-5">{renderForm()}</div>
              <div className="flex shrink-0 items-center justify-end gap-2 border-t bg-card px-5 py-3.5">
                <Button
                  className={cn(HEADER_BUTTON_CLASS, PRIMARY_SHADOW_CLASS)}
                  onClick={saveForm}
                  disabled={saveDisabled}
                >
                  <PlusIcon data-icon="inline-start" /> {t("Add")}
                </Button>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
