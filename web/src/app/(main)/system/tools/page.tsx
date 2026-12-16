"use client";

import * as React from "react";

import {
  FileCodeIcon,
  GlobeIcon,
  PencilIcon,
  PlayIcon,
  PlusIcon,
  RotateCcwIcon,
  SaveIcon,
  SearchIcon,
  SquareTerminalIcon,
  TerminalIcon,
  Trash2Icon,
  TriangleAlertIcon,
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
import { useQueryState } from "@/hooks/use-query-state";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import type { Agent, Tool } from "@/lib/types";
import { cn } from "@/lib/utils";

import {
  type CustomToolForm,
  type CustomToolKind,
  customToolDialogReducer,
  initialCustomToolDialogState,
} from "./_state/custom-tool-dialog.reducer";
import { createToolEditorState, type ParamRow, toolEditorReducer } from "./_state/tool-editor.reducer";
import { initialToolsPageState, toolsPageReducer } from "./_state/tools-page.reducer";

// ── Mantis console pieces (local to this page) ─────────────────────────────

const ACTION_BUTTON_CLASS = "h-9 rounded-[10px] px-3.5 font-bold text-[13px]";
const PRIMARY_SHADOW_CLASS = "shadow-[0_10px_22px_-12px_rgb(244_114_30/0.9)]";
const FIELD_LABEL_CLASS = "font-semibold text-[13px]";
const FIELD_INPUT_CLASS = "h-10 rounded-[10px] bg-card dark:bg-card";
const FIELD_TEXTAREA_CLASS = "rounded-[10px] bg-card font-mono text-[13px] dark:bg-card";
const DRAWER_CLASS = "w-full! max-w-none! gap-0 bg-background p-0";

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

// AgentChips binds agents by key; the key shows next to the name.
function AgentChips({
  agents,
  bound,
  disabled,
  onToggle,
}: {
  agents: Agent[];
  bound: string[];
  disabled?: boolean;
  onToggle: (key: string) => void;
}) {
  if (agents.length === 0) return <span className="text-[13px] text-muted-foreground">{t("(no agents)")}</span>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {agents.map((ag) => (
        <ChipToggle key={ag.key} on={bound.includes(ag.key)} disabled={disabled} onClick={() => onToggle(ag.key)}>
          {ag.name}
          <span className="font-mono font-normal text-[11.5px] opacity-70">{ag.key}</span>
        </ChipToggle>
      ))}
    </div>
  );
}

// A labelled switch on its own row, like the console's toggle rows.
function SwitchRow({
  id,
  label,
  checked,
  onCheckedChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl bg-card px-3.5 py-3 ring-1 ring-border">
      <Label htmlFor={id} className="font-semibold text-[13.5px]">
        {label}
      </Label>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  );
}

// DrawerHeader: the navy icon tile, a title and a subtitle.
function DrawerHeader({
  icon: Icon,
  title,
  sub,
  mono,
}: {
  icon: typeof PencilIcon;
  title: string;
  sub: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <SheetHeader className="flex-row items-center gap-3 border-b bg-card px-5 py-4 pr-12">
      <span
        aria-hidden
        className="grid size-10 flex-none place-items-center rounded-xl bg-sidebar text-primary dark:ring-1 dark:ring-white/10"
      >
        <Icon className="size-[18px]" />
      </span>
      <div className="min-w-0">
        <SheetTitle className={cn("truncate text-[19px]", mono && "font-mono")}>{title}</SheetTitle>
        <SheetDescription className="text-[13px]">{sub}</SheetDescription>
      </div>
    </SheetHeader>
  );
}

const CUSTOM_KINDS: { value: CustomToolKind; hint: () => string; icon: typeof TerminalIcon }[] = [
  { value: "shell", hint: () => t("Bash environment declaration"), icon: SquareTerminalIcon },
  { value: "command", hint: () => t("Runs a command template"), icon: PlayIcon },
  { value: "script", hint: () => t("Runs a Python script"), icon: FileCodeIcon },
  { value: "http", hint: () => t("Calls an HTTP endpoint"), icon: GlobeIcon },
];

// Traffic tools are host tools gated by the global traffic capture switch: bindable, but
// only usable when capture is on. Keep in sync with traffic.SeedToolMetas.
const TRAFFIC_TOOL_KEYS = new Set(["traffic_search", "traffic_get"]);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toRows(schema: Record<string, any>): ParamRow[] {
  const props = (schema?.properties ?? {}) as Record<string, Record<string, unknown>>;
  const required = new Set<string>((schema?.required as string[]) ?? []);
  const rows: ParamRow[] = [];
  for (const [name, p] of Object.entries(props)) {
    const type = String(p?.type ?? "");
    const hasDefault = p != null && "default" in p && (p as Record<string, unknown>).default != null;
    rows.push({
      name,
      type,
      required: required.has(name),
      description: String(p?.description ?? ""),
      defaultStr: hasDefault ? String((p as Record<string, unknown>).default) : "",
      scalar: ["string", "integer", "number", "boolean"].includes(type),
    });
    // Expand items.properties for array params so sub-fields are editable.
    if (type === "array") {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const itemProps = (p as any)?.items?.properties as Record<string, Record<string, unknown>> | undefined;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const itemRequired = new Set<string>(((p as any)?.items?.required as string[]) ?? []);
      if (itemProps) {
        for (const [subName, subP] of Object.entries(itemProps)) {
          const subType = String((subP as Record<string, unknown>)?.type ?? "");
          const subHasDefault = subP != null && "default" in subP && subP.default != null;
          rows.push({
            name: subName,
            type: subType,
            required: itemRequired.has(subName),
            description: String(subP?.description ?? ""),
            defaultStr: subHasDefault ? String(subP.default) : "",
            scalar: ["string", "integer", "number", "boolean"].includes(subType),
            parentKey: name,
          });
        }
      }
    }
  }
  return rows;
}

// coerceDefault turns the edited default string back into a typed JSON value, or
// undefined to drop the "default" key entirely.
function coerceDefault(type: string, raw: string): unknown {
  const s = raw.trim();
  if (s === "") return undefined;
  if (type === "integer" || type === "number") {
    const n = Number(s);
    return Number.isNaN(n) ? undefined : n;
  }
  if (type === "boolean") return s === "true";
  return raw;
}

// applyRows writes edited rows back into a deep-copied schema (structure untouched).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function applyRows(schema: Record<string, any>, rows: ParamRow[]): Record<string, any> {
  const next = structuredClone(schema ?? {});
  const props = (next.properties ?? {}) as Record<string, Record<string, unknown>>;
  for (const r of rows) {
    if (r.parentKey) {
      // Sub-field of an array param's items.properties
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const parent = props[r.parentKey] as any;
      const subP = parent?.items?.properties?.[r.name] as Record<string, unknown> | undefined;
      if (!subP) continue;
      subP.description = r.description;
      if (r.scalar) {
        const dv = coerceDefault(r.type, r.defaultStr);
        if (dv === undefined) delete subP.default;
        else subP.default = dv;
      }
    } else {
      const p = props[r.name];
      if (!p) continue;
      p.description = r.description;
      if (r.scalar) {
        const dv = coerceDefault(r.type, r.defaultStr);
        if (dv === undefined) delete p.default;
        else p.default = dv;
      }
    }
  }
  return next;
}

// ToolEditor is the full edit form for one tool, rendered inside the drawer.
function ToolEditor({
  tool,
  agents,
  captureOn,
  onSaved,
  onClose,
}: {
  tool: Tool;
  agents: Agent[];
  captureOn: boolean;
  onSaved: () => void;
  onClose: () => void;
}) {
  // traffic tools can't be bound/enabled until the global traffic capture switch is on.
  const trafficGated = TRAFFIC_TOOL_KEYS.has(tool.key) && !captureOn;
  const [state, dispatch] = React.useReducer(toolEditorReducer, tool, (initial) =>
    createToolEditorState(initial, toRows(initial.schema)),
  );
  const { description, bound, enabled, rows } = state.form;
  const saving = state.requests.save.pending;

  async function save() {
    dispatch({ type: "request/started", key: "save" });
    try {
      await api.saveTool(tool.key, {
        description,
        schema: applyRows(tool.schema, rows),
        agents: bound,
        enabled,
      });
      toast.success(t('Tool "{key}" saved', { key: tool.key }));
      onSaved();
      onClose();
    } catch (e) {
      toast.error(t("Save failed: {error}", { error: (e as Error).message }));
    } finally {
      dispatch({ type: "request/finished", key: "save" });
    }
  }
  async function reset() {
    try {
      await api.resetTool(tool.key);
      toast.success(t('Restored "{key}" to the code default', { key: tool.key }));
      onSaved();
      onClose();
    } catch (e) {
      toast.error(t("Restore failed: {error}", { error: (e as Error).message }));
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-5">
        <FormSection title={t("Bindings")} hint={t("Controls which agents get this tool.")}>
          {trafficGated && (
            <div className="flex gap-2.5 rounded-xl bg-amber-500/10 px-3.5 py-3 text-[13px] text-amber-800 ring-1 ring-amber-500/30 dark:text-amber-200">
              <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" />
              <p>
                {(() => {
                  const [before, after] = t("This tool depends on {capture}.").split("{capture}");
                  return (
                    <>
                      {before}
                      <b>{t("traffic capture")}</b>
                      {after}
                    </>
                  );
                })()} {t(
                  'Enable traffic capture under "System settings" first before binding it to agents and enabling it.',
                )}
              </p>
            </div>
          )}
          <div className="grid gap-2">
            <Label className={FIELD_LABEL_CLASS}>{t("Bind agents")}</Label>
            <AgentChips
              agents={agents}
              bound={bound}
              disabled={trafficGated}
              onToggle={(agent) => dispatch({ type: "agentToggled", agent })}
            />
          </div>
          <SwitchRow
            id={`en-${tool.key}`}
            label={t("Enable")}
            checked={enabled}
            onCheckedChange={(v) => dispatch({ type: "formFieldChanged", patch: { enabled: v } })}
          />
        </FormSection>

        <FormSection title={t("Description")}>
          <div className="grid gap-2">
            <Label htmlFor={`desc-${tool.key}`} className={FIELD_LABEL_CLASS}>
              {t("Tool description (sent to the model)")}
            </Label>
            <Textarea
              id={`desc-${tool.key}`}
              className={FIELD_TEXTAREA_CLASS}
              rows={6}
              value={description}
              onChange={(e) => dispatch({ type: "formFieldChanged", patch: { description: e.target.value } })}
            />
          </div>
        </FormSection>

        <FormSection
          title={t("Parameters")}
          hint={t("Parameters (name / type / required are read-only; description and default are editable)")}
        >
          {rows.length === 0 && <span className="text-[13px] text-muted-foreground">{t("(no parameters)")}</span>}
          {rows.map((r, i) => (
            <div
              key={(r.parentKey ?? "") + "." + r.name}
              className={cn(
                "grid gap-2.5",
                r.parentKey ? "ml-3 border-border border-l-2 py-1 pl-3" : "rounded-xl bg-card p-3.5 ring-1 ring-border",
              )}
            >
              <div className="flex flex-wrap items-center gap-2">
                {r.parentKey && <span className="font-mono text-[11px] text-muted-foreground">↳</span>}
                <span className="font-mono font-semibold text-[13px]">{r.name}</span>
                <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                  {r.type || "?"}
                </span>
                {r.required && (
                  <span className="rounded-md bg-primary/12 px-1.5 py-0.5 font-bold text-[11px] text-primary">
                    {t("Required")}
                  </span>
                )}
                {r.parentKey && <span className="text-[11px] text-muted-foreground">{t("items sub-field")}</span>}
              </div>
              <div className="grid gap-2.5 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                <div className="grid gap-1">
                  <Label className="text-[12px] text-muted-foreground">{t("Description")}</Label>
                  <Input
                    className="h-9 rounded-[10px] bg-card text-[13px] dark:bg-card"
                    value={r.description}
                    onChange={(e) => dispatch({ type: "rowChanged", index: i, patch: { description: e.target.value } })}
                  />
                </div>
                <div className="grid gap-1">
                  <Label className="text-[12px] text-muted-foreground">{t("Default")}</Label>
                  <Input
                    className="h-9 rounded-[10px] bg-card font-mono text-[13px] dark:bg-card"
                    placeholder={r.scalar ? t("(empty = no default)") : t("scalars only")}
                    disabled={!r.scalar}
                    value={r.defaultStr}
                    onChange={(e) => dispatch({ type: "rowChanged", index: i, patch: { defaultStr: e.target.value } })}
                  />
                </div>
              </div>
            </div>
          ))}
        </FormSection>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2 border-t bg-card px-5 py-3.5">
        <Button variant="outline" className={ACTION_BUTTON_CLASS} onClick={reset}>
          <RotateCcwIcon /> {t("Restore defaults")}
        </Button>
        <div className="ml-auto flex items-center gap-2">
          <Button variant="outline" className={ACTION_BUTTON_CLASS} onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button className={cn(ACTION_BUTTON_CLASS, PRIMARY_SHADOW_CLASS)} onClick={save} disabled={saving}>
            <SaveIcon /> {t("Save")}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ToolCard is one clickable tile in the catalog grid.
function ToolCard({ tool, onClick }: { tool: Tool; onClick: () => void }) {
  const Icon = tool.system ? WrenchIcon : TerminalIcon;
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "group flex flex-col gap-2.5 rounded-[14px] bg-card p-[18px] text-left ring-1 ring-border transition duration-300 hover:-translate-y-[3px] hover:shadow-[0_18px_36px_-22px_rgb(30_38_54/0.45)] hover:ring-foreground/25 focus-visible:outline-2 focus-visible:outline-primary",
        !tool.enabled && "opacity-60",
      )}
    >
      <div className="flex w-full items-center gap-3">
        <span className="grid size-[42px] flex-none place-items-center rounded-xl bg-blue-500/14 text-blue-700 transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-105 dark:text-blue-300">
          <Icon className="size-[19px]" />
        </span>
        <div className="min-w-0 flex-1">
          <b className="block truncate text-[15px]" title={tool.key}>
            {tool.key}
          </b>
          <small className="block truncate font-mono text-[12.5px] text-muted-foreground">
            {tool.system ? t("System") : t("Custom · {kind}", { kind: tool.kind ?? "" })}
          </small>
        </div>
        {tool.deferred && (
          <span className="shrink-0 rounded-md bg-primary/15 px-2 py-0.5 font-bold text-[11.5px] text-primary">
            {t("deferred")}
          </span>
        )}
      </div>
      <p className="line-clamp-2 text-[13.5px] text-muted-foreground">{tool.description || t("(no description)")}</p>
      <span className="flex flex-wrap gap-1">
        <span
          className="whitespace-nowrap rounded-md bg-muted px-2 py-0.5 text-[12px] text-muted-foreground tabular-nums"
          title={t("{count} calls in total", { count: tool.calls ?? 0 })}
        >
          {t("{count} calls", { count: tool.calls ?? 0 })}
        </span>
        {tool.agents.length === 0 ? (
          <span className="rounded-md bg-muted px-2 py-0.5 text-[12px] text-muted-foreground">
            {t("(no agents bound)")}
          </span>
        ) : (
          tool.agents.map((a) => (
            <span
              key={a}
              className="whitespace-nowrap rounded-md bg-muted px-2 py-0.5 text-[12px] text-muted-foreground"
            >
              {a}
            </span>
          ))
        )}
      </span>
      <div className="mt-auto flex w-full items-center gap-2 border-t pt-2.5">
        <StatusPill on={tool.enabled} />
        <span
          aria-hidden
          className="ml-auto grid size-9 place-items-center rounded-[10px] text-muted-foreground transition-colors group-hover:bg-muted group-hover:text-foreground"
        >
          <PencilIcon className="size-4" />
        </span>
      </div>
    </button>
  );
}

function EmptyCards({ icon: Icon, text }: { icon: typeof WrenchIcon; text: string }) {
  return (
    <div className="grid place-items-center gap-2 px-4 py-12 text-center text-muted-foreground text-sm">
      <Icon className="size-7 opacity-50" />
      <span>{text}</span>
    </div>
  );
}

const CARD_GRID_CLASS = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,290px),1fr))] gap-3.5 p-4";

export default function ToolsPage() {
  const [tab, setTab] = useQueryState("tab", "system", ["system", "custom"]);
  const [state, dispatch] = React.useReducer(toolsPageReducer, initialToolsPageState);
  const { tools, agents, captureOn } = state.data;
  const { query } = state;
  const { selectedKey, customEdit } = state.editing;

  const reload = React.useCallback(() => {
    api
      .tools()
      .then((tools) => dispatch({ type: "toolsLoaded", tools }))
      .catch(() => dispatch({ type: "toolsLoaded", tools: [] }));
  }, []);
  React.useEffect(() => {
    reload();
    api
      .agents()
      .then((agents) => dispatch({ type: "agentsLoaded", agents }))
      .catch((error) => console.error("Failed to load agents for tools:", error));
    api
      .settings()
      .then((s) => dispatch({ type: "captureLoaded", captureOn: !!s.traffic_capture }))
      .catch((error) => console.error("Failed to load traffic capture settings:", error));
  }, [reload]);

  const selected = tools.find((tool) => tool.key === selectedKey) ?? null;
  const matchTool = React.useCallback(
    (tool: Tool) => {
      const q = query.trim().toLowerCase();
      if (!q) return true;
      return (
        tool.key.toLowerCase().includes(q) ||
        tool.description.toLowerCase().includes(q) ||
        tool.agents.some((a) => a.toLowerCase().includes(q))
      );
    },
    [query],
  );
  const systemTools = tools.filter((tool) => tool.system && matchTool(tool));
  const customTools = tools.filter((tool) => !tool.system && matchTool(tool));
  const allSystemCount = tools.filter((tool) => tool.system).length;
  const allCustomCount = tools.filter((tool) => !tool.system).length;

  // The toolbar is the same on both tabs; only the count and the create button differ.
  const toolbar = (shown: number, total: number, create: boolean) => (
    <div className="flex shrink-0 flex-wrap items-center gap-2.5 border-b px-4 py-3.5">
      <InputGroup className="h-10 w-full rounded-[11px] sm:max-w-[300px]">
        <InputGroupInput
          type="search"
          placeholder={t("Search tool name, description, agent…")}
          aria-label={t("Search tool name, description, agent…")}
          value={query}
          onChange={(e) => dispatch({ type: "queryChanged", query: e.target.value })}
        />
        <InputGroupAddon>
          <SearchIcon aria-hidden="true" />
        </InputGroupAddon>
      </InputGroup>
      <span className="text-[13px] text-muted-foreground tabular-nums">
        {t("{shown} of {total}", { shown, total })}
      </span>
      {create && (
        <Button
          className={cn(ACTION_BUTTON_CLASS, PRIMARY_SHADOW_CLASS, "ml-auto")}
          onClick={() => dispatch({ type: "customToolCreateStarted" })}
        >
          <PlusIcon data-icon="inline-start" /> {t("Create custom tool")}
        </Button>
      )}
    </div>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 md:gap-5">
      {/* Header */}
      <div className="min-w-0">
        <PageTitle>{t("Tools")}</PageTitle>
        <p className="mt-2 max-w-3xl text-[14.5px] text-muted-foreground">
          {t("Descriptions and bindings for system tools, plus custom tools (shell, command, script, http).")}
        </p>
      </div>

      <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-col gap-4">
        <div className="shrink-0">
          <TabsList variant="line" className={LINE_TABS_LIST_CLASS}>
            <TabsTrigger value="system" className={LINE_TAB_CLASS}>
              <WrenchIcon />
              {t("System tools")}
              <TabCount value={allSystemCount} />
            </TabsTrigger>
            <TabsTrigger value="custom" className={LINE_TAB_CLASS}>
              <TerminalIcon />
              {t("Custom tools")}
              <TabCount value={allCustomCount} />
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="system" className="mt-0">
          <Card className="gap-0 overflow-hidden py-0">
            {toolbar(systemTools.length, allSystemCount, false)}
            {systemTools.length === 0 ? (
              <EmptyCards
                icon={query.trim() ? SearchIcon : WrenchIcon}
                text={
                  query.trim()
                    ? t("No matching system tools")
                    : t("(no system tools yet, waiting for the backend seed)")
                }
              />
            ) : (
              <div className={CARD_GRID_CLASS}>
                {systemTools.map((tool) => (
                  <ToolCard key={tool.key} tool={tool} onClick={() => dispatch({ type: "toolOpened", tool })} />
                ))}
              </div>
            )}
          </Card>
        </TabsContent>

        <TabsContent value="custom" className="mt-0">
          <Card className="gap-0 overflow-hidden py-0">
            {toolbar(customTools.length, allCustomCount, true)}
            {customTools.length === 0 ? (
              <EmptyCards
                icon={query.trim() ? SearchIcon : TerminalIcon}
                text={
                  query.trim()
                    ? t("No matching custom tools")
                    : t("(no custom tools yet; click 'Create custom tool' in the top right)")
                }
              />
            ) : (
              <div className={CARD_GRID_CLASS}>
                {customTools.map((tool) => (
                  <ToolCard key={tool.key} tool={tool} onClick={() => dispatch({ type: "toolOpened", tool })} />
                ))}
              </div>
            )}
          </Card>
        </TabsContent>
      </Tabs>

      <Sheet open={!!selected} onOpenChange={(o) => !o && dispatch({ type: "toolEditorClosed" })}>
        <SheetContent className={cn(DRAWER_CLASS, "sm:w-[600px]! sm:max-w-[600px]!")}>
          {selected && (
            <>
              <DrawerHeader
                icon={PencilIcon}
                title={selected.key}
                mono
                sub={t("Edit the description, parameter defaults and agent bindings")}
              />
              <ToolEditor
                key={selected.key}
                tool={selected}
                agents={agents}
                captureOn={captureOn}
                onSaved={reload}
                onClose={() => dispatch({ type: "toolEditorClosed" })}
              />
            </>
          )}
        </SheetContent>
      </Sheet>

      <CustomToolDialog
        edit={customEdit}
        agents={agents}
        onClose={() => dispatch({ type: "customEditorClosed" })}
        onSaved={() => {
          dispatch({ type: "customEditorClosed" });
          reload();
        }}
      />
    </div>
  );
}

// ---- custom tool editor ----

function CustomToolDialog({
  edit,
  agents,
  onClose,
  onSaved,
}: {
  edit: Tool | "new" | null;
  agents: Agent[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const isNew = edit === "new";
  const tool = edit && edit !== "new" ? edit : null;
  const [state, dispatch] = React.useReducer(customToolDialogReducer, initialCustomToolDialogState);
  const { key, description, kind, ex, schemaText, bound, deferred, enabled } = state.form;
  const draft = React.useRef<CustomToolForm | null>(null);
  const { paramsText, result: testResult } = state.test;
  const saving = state.requests.save.pending;
  const testing = state.requests.test.pending;

  // (re)load form state when opening.
  React.useEffect(() => {
    if (!edit) return;
    dispatch({ type: "editLoaded", edit });
    if (edit === "new" && draft.current) {
      const { ex, ...patch } = draft.current;
      dispatch({ type: "formFieldChanged", patch });
      dispatch({ type: "execFieldChanged", patch: ex });
    }
  }, [edit]);

  function buildExec(): Record<string, unknown> {
    if (kind === "shell") return {};
    const t = ex.timeout_ms ? Number(ex.timeout_ms) : undefined;
    if (kind === "command") return { command: ex.command, timeout_ms: t };
    if (kind === "script") return { code: ex.code, timeout_ms: t };
    let headers: Record<string, string> = {};
    if (ex.headers.trim()) {
      try {
        headers = JSON.parse(ex.headers);
      } catch {
        /* validated on save */
      }
    }
    return {
      method: ex.method,
      url: ex.url,
      headers,
      body: ex.body,
      timeout_ms: t,
      proxy: ex.proxy,
      use_recording_proxy: ex.use_recording_proxy,
    };
  }

  async function save() {
    if (isNew && !/^[a-z][a-z0-9_]*$/.test(key.trim())) {
      toast.error(t("key must start with a lowercase letter and contain only lowercase letters/digits/underscores"));
      return;
    }
    let schema: Record<string, unknown> = {};
    if (schemaText.trim()) {
      try {
        schema = JSON.parse(schemaText);
      } catch {
        toast.error(t("Invalid parameter JSON Schema"));
        return;
      }
    }
    if (kind === "http" && ex.headers.trim()) {
      try {
        JSON.parse(ex.headers);
      } catch {
        toast.error(t("Invalid headers JSON"));
        return;
      }
    }
    if (kind === "http") {
      const props = (schema as { properties?: Record<string, unknown> }).properties;
      if (!props || Object.keys(props).length === 0) {
        toast.error(t("http tools must provide a parameter JSON Schema (with properties; cannot be empty)"));
        return;
      }
    }
    dispatch({ type: "request/started", key: "save" });
    const payload = {
      description,
      schema: kind === "shell" ? {} : schema,
      agents: bound,
      enabled,
      kind,
      exec: buildExec(),
      deferred: kind === "shell" ? false : deferred,
    };
    try {
      if (isNew) await api.createCustomTool({ key: key.trim(), ...payload });
      else await api.updateCustomTool(tool!.key, payload);
      if (isNew) draft.current = null;
      toast.success(isNew ? t("Custom tool created") : t("Saved"));
      onSaved();
    } catch (e) {
      toast.error(t("Save failed: {error}", { error: (e as Error).message }));
    } finally {
      dispatch({ type: "request/finished", key: "save" });
    }
  }
  async function del() {
    if (!tool) return;
    try {
      await api.deleteCustomTool(tool.key);
      toast.success(t("Deleted"));
      onSaved();
    } catch (e) {
      toast.error(t("Delete failed: {error}", { error: (e as Error).message }));
    }
  }
  // runTest dry-runs the CURRENT form (unsaved) with the sample params, so a
  // template/script/request can be debugged before saving.
  async function runTest() {
    let params: Record<string, unknown> = {};
    if (paramsText.trim()) {
      try {
        params = JSON.parse(paramsText);
      } catch {
        toast.error(t("Invalid test parameter JSON"));
        return;
      }
    }
    if (kind === "http" && ex.headers.trim()) {
      try {
        JSON.parse(ex.headers);
      } catch {
        toast.error(t("Invalid headers JSON"));
        return;
      }
    }
    dispatch({ type: "testStarted" });
    try {
      // key: a saved tool's stored secrets replace the masked placeholders.
      const r = await api.testCustomTool({ key: tool?.key, kind, exec: buildExec(), params });
      dispatch({ type: "testChanged", patch: { result: r } });
    } catch (e) {
      dispatch({ type: "testChanged", patch: { result: { output: (e as Error).message, is_error: true } } });
    } finally {
      dispatch({ type: "request/finished", key: "test" });
    }
  }

  function closeDrawer() {
    if (isNew) draft.current = state.form;
    onClose();
  }

  return (
    <Sheet
      open={!!edit}
      onOpenChange={(next) => {
        if (next) return;
        closeDrawer();
      }}
    >
      <SheetContent className={cn(DRAWER_CLASS, "sm:w-[780px]! sm:max-w-[780px]!")}>
        <DrawerHeader
          icon={isNew ? PlusIcon : PencilIcon}
          title={isNew ? t("Create custom tool") : t("Edit {key}", { key: tool?.key ?? "" })}
          sub={isNew ? t("Custom tools") : t("Custom · {kind}", { kind: tool?.kind ?? "" })}
        />

        <div className="min-h-0 flex-1 overflow-y-auto px-5">
          <FormSection
            title={t("Tool")}
            hint={t(
              "shell = a bash environment declaration (name + description only, telling the model bash is available); command/script/http need an execution spec.",
            )}
          >
            <div className="grid gap-2">
              <Label htmlFor="ct-key" className={FIELD_LABEL_CLASS}>
                {t("Key")}
              </Label>
              <Input
                id="ct-key"
                className={cn(FIELD_INPUT_CLASS, "font-mono")}
                placeholder={t("e.g. nmap_scan")}
                value={key}
                disabled={!isNew}
                onChange={(e) => dispatch({ type: "formFieldChanged", patch: { key: e.target.value } })}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="ct-desc" className={FIELD_LABEL_CLASS}>
                {t("Description (sent to the model)")}
              </Label>
              <Textarea
                id="ct-desc"
                rows={3}
                className="rounded-[10px] bg-card dark:bg-card"
                value={description}
                onChange={(e) => dispatch({ type: "formFieldChanged", patch: { description: e.target.value } })}
              />
            </div>
            <div className="grid gap-2">
              <Label className={FIELD_LABEL_CLASS}>{t("Type")}</Label>
              <div role="radiogroup" aria-label={t("Type")} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {CUSTOM_KINDS.map((opt) => {
                  const on = kind === opt.value;
                  return (
                    // biome-ignore lint/a11y/useSemanticElements: a card-style radio, styled like the console's option tiles
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => dispatch({ type: "formFieldChanged", patch: { kind: opt.value } })}
                      className={cn(
                        "relative flex flex-col gap-1 rounded-xl bg-card px-3.5 py-3 text-left transition",
                        on ? "bg-primary/8 ring-2 ring-primary" : "ring-1 ring-border hover:-translate-y-px",
                      )}
                    >
                      <opt.icon className="size-[18px] text-blue-700 dark:text-blue-300" />
                      <b className="font-mono text-[14px]">{opt.value}</b>
                      <small className="text-[12.5px] text-muted-foreground leading-snug">{opt.hint()}</small>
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
              {kind === "shell" && (
                <p className="rounded-xl bg-muted/70 px-3.5 py-3 text-[13px] text-muted-foreground">
                  {t(
                    'Suited to well-known tools like nmap, sqlmap, ffuf — the model already knows their usage; you only need to declare "can be invoked in bash". The name + description are appended to the Bash tool\'s description.',
                  )}
                </p>
              )}
            </div>
          </FormSection>

          {kind !== "shell" && (
            <FormSection title={t("Execution spec")}>
              {kind === "command" && (
                <div className="grid gap-2">
                  <Label htmlFor="ct-command" className={FIELD_LABEL_CLASS}>
                    {t("Command template (placeholder {param}, e.g. nmap -p {ports} {target})")}
                  </Label>
                  <Textarea
                    id="ct-command"
                    className={FIELD_TEXTAREA_CLASS}
                    rows={2}
                    value={ex.command}
                    onChange={(e) => dispatch({ type: "execFieldChanged", patch: { command: e.target.value } })}
                  />
                </div>
              )}
              {kind === "script" && (
                <div className="grid gap-2">
                  <Label htmlFor="ct-code" className={FIELD_LABEL_CLASS}>
                    {t('Python body (params arrive via stdin JSON / os.environ["TOOL_X"])')}
                  </Label>
                  <Textarea
                    id="ct-code"
                    className={FIELD_TEXTAREA_CLASS}
                    rows={10}
                    value={ex.code}
                    placeholder={"import json,sys\nargs=json.load(sys.stdin)\nprint(...)"}
                    onChange={(e) => dispatch({ type: "execFieldChanged", patch: { code: e.target.value } })}
                  />
                </div>
              )}
              {kind === "http" && (
                <>
                  <div className="grid gap-3.5 sm:grid-cols-[7rem_minmax(0,1fr)]">
                    <div className="grid gap-2">
                      <Label htmlFor="ct-method" className={FIELD_LABEL_CLASS}>
                        {t("Method")}
                      </Label>
                      <Input
                        id="ct-method"
                        className={cn(FIELD_INPUT_CLASS, "font-mono")}
                        value={ex.method}
                        onChange={(e) => dispatch({ type: "execFieldChanged", patch: { method: e.target.value } })}
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="ct-url" className={FIELD_LABEL_CLASS}>
                        {t("URL (may contain {param})")}
                      </Label>
                      <Input
                        id="ct-url"
                        className={cn(FIELD_INPUT_CLASS, "font-mono text-[13px]")}
                        value={ex.url}
                        onChange={(e) => dispatch({ type: "execFieldChanged", patch: { url: e.target.value } })}
                      />
                    </div>
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="ct-headers" className={FIELD_LABEL_CLASS}>
                      {t("Headers (JSON, may contain {param})")}
                    </Label>
                    <Textarea
                      id="ct-headers"
                      className={FIELD_TEXTAREA_CLASS}
                      rows={2}
                      value={ex.headers}
                      placeholder={'{"Authorization": "Bearer {token}"}'}
                      onChange={(e) => dispatch({ type: "execFieldChanged", patch: { headers: e.target.value } })}
                    />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="ct-body" className={FIELD_LABEL_CLASS}>
                      {t("Body (may contain {param})")}
                    </Label>
                    <Textarea
                      id="ct-body"
                      className={FIELD_TEXTAREA_CLASS}
                      rows={2}
                      value={ex.body}
                      onChange={(e) => dispatch({ type: "execFieldChanged", patch: { body: e.target.value } })}
                    />
                  </div>
                  <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
                    <div className="grid w-full gap-2 sm:w-64">
                      <Label htmlFor="ct-proxy" className={FIELD_LABEL_CLASS}>
                        {t("Proxy URL (empty = direct)")}
                      </Label>
                      <Input
                        id="ct-proxy"
                        className={cn(FIELD_INPUT_CLASS, "font-mono text-[13px]")}
                        value={ex.proxy}
                        onChange={(e) => dispatch({ type: "execFieldChanged", patch: { proxy: e.target.value } })}
                      />
                    </div>
                    <div className="flex h-10 items-center gap-2 text-[13px]">
                      <Checkbox
                        aria-label={t("Use recording proxy")}
                        checked={ex.use_recording_proxy}
                        onCheckedChange={(v) =>
                          dispatch({ type: "execFieldChanged", patch: { use_recording_proxy: !!v } })
                        }
                      />
                      {t("Use recording proxy")}
                    </div>
                  </div>
                </>
              )}

              <div className="grid gap-2">
                <Label htmlFor="ct-timeout" className={FIELD_LABEL_CLASS}>
                  {t("Timeout (ms, empty = default)")}
                </Label>
                <Input
                  id="ct-timeout"
                  type="number"
                  className={cn(FIELD_INPUT_CLASS, "w-full sm:w-40")}
                  value={ex.timeout_ms}
                  onChange={(e) => dispatch({ type: "execFieldChanged", patch: { timeout_ms: e.target.value } })}
                />
              </div>

              <div className="grid gap-2">
                <Label htmlFor="ct-schema" className={FIELD_LABEL_CLASS}>
                  {kind === "http"
                    ? t("Parameter JSON Schema (required for http tools, must include properties)")
                    : t("Parameter JSON Schema (empty = a thin {args} shell is generated automatically)")}
                </Label>
                <Textarea
                  id="ct-schema"
                  className={FIELD_TEXTAREA_CLASS}
                  rows={4}
                  value={schemaText}
                  placeholder={'{"type":"object","properties":{"target":{"type":"string"}},"required":["target"]}'}
                  onChange={(e) => dispatch({ type: "formFieldChanged", patch: { schemaText: e.target.value } })}
                />
              </div>
            </FormSection>
          )}

          <FormSection title={t("Access")}>
            <div className="grid gap-2">
              <Label className={FIELD_LABEL_CLASS}>{t("Bind agents")}</Label>
              <AgentChips
                agents={agents}
                bound={bound}
                onToggle={(agent) => dispatch({ type: "agentToggled", agent })}
              />
            </div>
            <SwitchRow
              id="ct-enabled"
              label={t("Enable")}
              checked={enabled}
              onCheckedChange={(v) => dispatch({ type: "formFieldChanged", patch: { enabled: v } })}
            />
            {kind !== "shell" && (
              <SwitchRow
                id="ct-deferred"
                label={t("deferred (enable only for many rarely-used tools)")}
                checked={deferred}
                onCheckedChange={(v) => dispatch({ type: "formFieldChanged", patch: { deferred: v } })}
              />
            )}
          </FormSection>

          {kind !== "shell" && (
            <FormSection title={t("Test run")} hint={t("Test run (uses the current form, nothing is saved)")}>
              <Textarea
                aria-label={t("Test run")}
                className={FIELD_TEXTAREA_CLASS}
                rows={2}
                value={paramsText}
                placeholder={t('Sample params JSON, e.g. {"target":"example.com"}')}
                onChange={(e) => dispatch({ type: "testChanged", patch: { paramsText: e.target.value } })}
              />
              <div>
                <Button
                  variant="outline"
                  className="h-9 rounded-[10px] px-3 font-semibold text-[13px]"
                  onClick={runTest}
                  disabled={testing}
                >
                  <PlayIcon /> {testing ? t("Running…") : t("Test run")}
                </Button>
              </div>
              {testResult && (
                <pre
                  className={cn(
                    "max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-sidebar p-3.5 font-mono text-[#E3E8F1] text-[12.5px] leading-relaxed",
                    testResult.is_error && "text-red-300",
                  )}
                >
                  {testResult.output || t("(no output)")}
                </pre>
              )}
            </FormSection>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 border-t bg-card px-5 py-3.5">
          {!isNew && (
            <Button
              variant="ghost"
              className={cn(ACTION_BUTTON_CLASS, "text-destructive hover:bg-destructive/10 hover:text-destructive")}
              onClick={del}
            >
              <Trash2Icon /> {t("Delete")}
            </Button>
          )}
          <div className="ml-auto flex items-center gap-2">
            <Button variant="outline" className={ACTION_BUTTON_CLASS} onClick={closeDrawer}>
              {t("Cancel")}
            </Button>
            <Button className={cn(ACTION_BUTTON_CLASS, PRIMARY_SHADOW_CLASS)} onClick={save} disabled={saving}>
              <SaveIcon /> {isNew ? t("Create") : t("Save")}
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
