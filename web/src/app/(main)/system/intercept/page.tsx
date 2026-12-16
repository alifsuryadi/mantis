"use client";

import * as React from "react";

import { isCancelledError, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BanIcon,
  BrainIcon,
  CheckIcon,
  ClipboardListIcon,
  Loader2Icon,
  type LucideIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  SearchIcon,
  ShieldAlertIcon,
  SlidersHorizontalIcon,
  Trash2Icon,
} from "lucide-react";
import { toast } from "sonner";

import {
  CONSOLE_TABLE_CLASS,
  LINE_TAB_CLASS,
  LINE_TABS_LIST_CLASS,
  TABLE_SCROLL_CLASS,
  TabCount,
} from "@/components/console-ui";
import { PageTitle } from "@/components/page-title";
import { ReadErrorNotice } from "@/components/read-error-notice";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useQueryState } from "@/hooks/use-query-state";
import { intlLocale, t } from "@/i18n";
import { api } from "@/lib/api";
import { formatTokens } from "@/lib/format";
import { refreshQueries, writeQueryData } from "@/lib/query/client";
import { queryKeys } from "@/lib/query/keys";
import { useFreshRead, useReadState } from "@/lib/query/use-fresh-read";
import type { InterceptAction, InterceptRule, JudgeConfig, JudgeDayUsage, Tool } from "@/lib/types";
import { cn } from "@/lib/utils";

import { initialInterceptPageState, interceptPageReducer, type RuleForm } from "./_state/intercept-page.reducer";
import { initialJudgeCardState, judgeCardReducer } from "./_state/judge-card.reducer";

// tRich translates a sentence whose {placeholders} are rendered as React nodes (e.g. emphasised spans or code).
function tRich(key: string, nodes: Record<string, React.ReactNode>): React.ReactNode[] {
  return t(key)
    .split(/(\{\w+\})/)
    .map((part, i) => {
      const name = /^\{(\w+)\}$/.exec(part)?.[1];
      // biome-ignore lint/suspicious/noArrayIndexKey: static sentence fragments
      return name && name in nodes ? <React.Fragment key={i}>{nodes[name]}</React.Fragment> : part;
    });
}

// JudgeStat is one stat tile (label + value).
function JudgeStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl bg-card px-3.5 py-3 shadow-sm ring-1 ring-border/70">
      <small className="block truncate font-semibold text-[12.5px] text-muted-foreground">{label}</small>
      <b className="mt-1.5 block font-extrabold text-xl leading-none tracking-[-0.02em] tabular-nums">{value}</b>
    </div>
  );
}

// JudgeSparkbars draws a mini bar chart of daily consumption (input+output) over the last N days with plain divs, avoiding a chart library dependency.
function JudgeSparkbars({ daily }: { daily: JudgeDayUsage[] }) {
  const max = Math.max(1, ...daily.map((d) => d.input_tokens + d.output_tokens));
  return (
    <div className="flex h-16 items-end gap-0.5">
      {daily.map((d) => {
        const total = d.input_tokens + d.output_tokens;
        const h = Math.max(2, Math.round((total / max) * 100));
        return (
          <div
            key={d.date}
            title={t("{date} · {calls} calls · {tokens} tokens", {
              date: d.date,
              calls: d.calls,
              tokens: formatTokens(total),
            })}
            className="min-w-[2px] flex-1 rounded-sm bg-primary/55 hover:bg-primary"
            style={{ height: `${h}%` }}
          />
        );
      })}
    </div>
  );
}

// ---- tool scope ----

// SDK tools are intentionally not seeded into the DB (they apply to every agent
// and have no per-agent binding). We hardcode them here so they still appear in
// the scope dialog.
function sdkTool(key: string, description: string): Tool {
  return { key, system: true, description, schema: {}, agents: [], enabled: true, kind: "builtin" };
}

const SDK_EXEC: Tool[] = [
  sdkTool("Bash", t("Execute commands in a shell")),
  sdkTool("WebFetch", t("Make HTTP/HTTPS requests (with proxy support)")),
  sdkTool("web_search", t("Web search")),
  sdkTool("shell_open", t("Open a persistent PTY interactive session")),
  sdkTool("shell_send", t("Send input to an interactive session")),
  sdkTool("shell_read", t("Read output from an interactive session")),
  sdkTool("shell_close", t("Close an interactive session")),
  sdkTool("shell_list", t("List all interactive sessions")),
];

const SDK_WRITE: Tool[] = [
  sdkTool("Write", t("Write files")),
  sdkTool("Edit", t("Edit files (exact replacement)")),
  sdkTool("MultiEdit", t("Edit files in batch")),
];

const SDK_KEYS = new Set([...SDK_EXEC, ...SDK_WRITE].map((tool) => tool.key));

function groupTools(dbTools: Tool[]) {
  const sys: Tool[] = [],
    custom: Tool[] = [];
  for (const tool of dbTools) {
    if (SDK_KEYS.has(tool.key)) continue; // already covered by hardcoded groups
    if (tool.system) sys.push(tool);
    else custom.push(tool);
  }
  return [
    { label: t("Execution"), tools: SDK_EXEC },
    { label: t("Write/Edit"), tools: SDK_WRITE },
    { label: t("System tools"), tools: sys },
    { label: t("Custom tools"), tools: custom },
  ].filter((g) => g.tools.length > 0);
}

// An argv pattern (JSON array of tokens) shown as a prefix: ["nmap"] -> "nmap *".
function argvLabel(pattern: string): string {
  try {
    const tokens: unknown = JSON.parse(pattern);
    if (Array.isArray(tokens)) return `${tokens.join(" ")} *`;
  } catch {
    // not a JSON array: show the raw pattern
  }
  return pattern;
}

// ---- small components ----

const HEADER_BUTTON_CLASS = "h-9 rounded-[10px] px-3.5 font-bold text-[13px]";
const PRIMARY_SHADOW = "shadow-[0_10px_22px_-12px_rgb(244_114_30/0.9)]";
const FORM_CONTROL_CLASS = "h-9 rounded-[10px] text-[13px]";

const PILL_CLASS =
  "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-[3px] font-semibold text-[12px]";

// ActionBadge shows a rule's policy as a coloured pill with a dot: Allow green, Block red, Ask amber.
function ActionBadge({ action }: { action: InterceptAction }) {
  let tone = "bg-amber-500/12 text-amber-700 dark:text-amber-300";
  let dot = "bg-amber-500";
  let label = t("Ask");
  if (action === "allow") {
    tone = "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300";
    dot = "bg-emerald-500";
    label = t("Allow");
  } else if (action === "deny") {
    tone = "bg-red-500/12 text-red-700 dark:text-red-300";
    dot = "bg-red-500";
    label = t("Block");
  }
  return (
    <span className={cn(PILL_CLASS, tone)}>
      <span className={cn("size-1.5 rounded-full", dot)} />
      {label}
    </span>
  );
}

// The three interception policies as radio cards, in the order of the console design.
const POLICY_OPTIONS: { value: InterceptAction; icon: LucideIcon; label: () => string; hint: () => string }[] = [
  {
    value: "deny",
    icon: BanIcon,
    label: () => t("Block"),
    hint: () => t("Cut it off and return a denial message to the model"),
  },
  {
    value: "allow",
    icon: CheckIcon,
    label: () => t("Allow"),
    hint: () => t("Pass through directly, skipping the remaining rules"),
  },
  {
    value: "ask",
    icon: ClipboardListIcon,
    label: () => t("Ask the user"),
    hint: () => t("Wait for approval"),
  },
];

function matchTypeLabel(type: InterceptRule["match_type"]) {
  if (type === "regex") return t("Regular expression");
  if (type === "argv") return t("Argv prefix (Bash only)");
  return t("String contains");
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label className="font-semibold text-[13px]">{label}</Label>
      {children}
    </div>
  );
}

// FormSection is one titled block of a drawer or settings card, as in the console design.
function FormSection({
  title,
  description,
  action,
  className,
  children,
}: {
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("flex min-w-0 flex-col gap-4", className)}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-bold text-[14.5px]">{title}</h3>
          {description ? <p className="mt-1 text-[12.5px] text-muted-foreground">{description}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

// SwitchRow is a bordered row with a label, an optional hint and a switch on the right.
function SwitchRow({
  id,
  label,
  hint,
  checked,
  disabled,
  onCheckedChange,
  trailing,
}: {
  id: string;
  label: string;
  hint?: React.ReactNode;
  checked: boolean;
  disabled?: boolean;
  onCheckedChange: (v: boolean) => void;
  trailing?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-[11px] border bg-card px-3.5 py-3">
      <label htmlFor={id} className="min-w-0 cursor-pointer">
        <span className="block font-semibold text-[13.5px]">{label}</span>
        {hint ? <span className="mt-0.5 block text-[12.5px] text-muted-foreground">{hint}</span> : null}
      </label>
      <div className="flex shrink-0 items-center gap-2">
        {trailing}
        <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onCheckedChange} />
      </div>
    </div>
  );
}

// DrawerTitle is the drawer heading with the navy icon tile in front.
function DrawerTitle({ icon: Icon, children }: { icon: LucideIcon; children: React.ReactNode }) {
  return (
    <SheetTitle className="flex items-center gap-3 pr-8 font-bold text-[17px]">
      <span
        aria-hidden
        className="grid size-9 flex-none place-items-center rounded-[10px] bg-sidebar text-primary dark:ring-1 dark:ring-white/10"
      >
        <Icon className="size-4" />
      </span>
      <span className="min-w-0 truncate">{children}</span>
    </SheetTitle>
  );
}

// ---- LLM fallback judge card ----

const FOLLOW_ACTIVE = "0"; // profile_id 0 = follow the active/default profile

function JudgeCard() {
  const [state, dispatch] = React.useReducer(judgeCardReducer, initialJudgeCardState);
  const { cfg } = state;

  const queryClient = useQueryClient();
  const configQuery = useQuery({ queryKey: queryKeys.interceptGetJudgeConfig(), queryFn: api.interceptGetJudgeConfig });
  const profilesQuery = useQuery({ queryKey: queryKeys.llmProfiles(), queryFn: api.llmProfiles });
  const profiles = profilesQuery.data ?? [];
  const profilesSeen = useReadState(queryKeys.llmProfiles()).seen;
  const [seeded, setSeeded] = React.useState(false);
  const reseed = React.useRef(false);
  const loading = !seeded || !profilesSeen;
  const judgeConfig = configQuery.data;
  const configUpdatedAt = configQuery.dataUpdatedAt;
  const configFresh = useFreshRead(queryKeys.interceptGetJudgeConfig());

  React.useEffect(() => {
    if (!judgeConfig || !configFresh || !configUpdatedAt || (seeded && !reseed.current)) return;
    reseed.current = false;
    setSeeded(true);
    dispatch({ type: "configLoaded", cfg: judgeConfig });
  }, [seeded, judgeConfig, configFresh, configUpdatedAt]);

  // Approval usage stats: failures must not break the config page; fetched only when enabled.
  const usageQuery = useQuery({
    queryKey: queryKeys.interceptJudgeUsage(30),
    queryFn: () => api.interceptJudgeUsage(30),
    enabled: cfg.enabled,
  });
  const usage = usageQuery.data ?? null;

  const saveRequest = useMutation({
    mutationFn: () => api.interceptSetJudgeConfig(cfg),
    onSuccess: async () => {
      toast.success(t("Model fallback config saved"));
      // read back: if the prompt was cleared, the built-in template is refilled
      reseed.current = true;
      await Promise.all([
        refreshQueries(queryClient, { queryKey: queryKeys.interceptGetJudgeConfig() }),
        refreshQueries(queryClient, { queryKey: queryKeys.llmProfiles() }),
      ]);
    },
    onError: (e) => toast.error(t("Save failed: {error}", { error: e.message })),
  });

  const restoreRequest = useMutation({
    // Clear the prompt and save → the server then returns the full built-in template, refilled into the input.
    mutationFn: async () => {
      await api.interceptSetJudgeConfig({ ...cfg, prompt: "" });
      return api.interceptGetJudgeConfig();
    },
    onSuccess: (j) => {
      void writeQueryData(queryClient, queryKeys.interceptGetJudgeConfig(), j);
      dispatch({ type: "configLoaded", cfg: j });
      toast.success(t("Built-in default template restored"));
    },
    onError: (e) => toast.error(t("Restore failed: {error}", { error: e.message })),
  });
  const saving = saveRequest.isPending || restoreRequest.isPending;

  return (
    <Card className="gap-0 py-0">
      {/* Enable switch and usage */}
      <FormSection
        className="p-5"
        title={t("Model fallback approval")}
        description={tRich(
          "Only commands inside the {scope} that {norule} are semantically judged by the model (allow / escalate to human / block)",
          {
            scope: <span className="font-medium text-foreground">{t("interception scope")}</span>,
            norule: <span className="font-medium text-foreground">{t("match no interception rule")}</span>,
          },
        )}
      >
        <SwitchRow
          id="judge-enabled"
          label={t("Model fallback approval")}
          checked={cfg.enabled}
          disabled={loading}
          onCheckedChange={(v) => dispatch({ type: "configChanged", patch: { enabled: v } })}
          trailing={
            <span className="text-[12.5px] text-muted-foreground">{cfg.enabled ? t("Enabled") : t("Disabled")}</span>
          }
        />

        {/* Approval token usage stats (global cumulative, independent of per-model configs) */}
        {cfg.enabled && usage && (
          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold text-[13px]">{t("Approval token consumption")}</p>
                <p className="mt-0.5 text-[12.5px] text-muted-foreground">
                  {t(
                    "Cumulative model fallback approval usage, metered separately (worker=judge), not mixed with per-model config stats",
                  )}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="h-8 rounded-[9px] font-semibold text-[12.5px]"
                onClick={() => void usageQuery.refetch()}
              >
                <RefreshCwIcon />
                {t("Refresh")}
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
              <JudgeStat label={t("Approval calls")} value={usage.calls.toLocaleString(intlLocale)} />
              <JudgeStat label={t("Input tokens")} value={formatTokens(usage.input_tokens)} />
              <JudgeStat label={t("Output tokens")} value={formatTokens(usage.output_tokens)} />
              <JudgeStat label={t("Cache read")} value={formatTokens(usage.cache_read_tokens)} />
              <JudgeStat label={t("Cache write")} value={formatTokens(usage.cache_write_tokens)} />
            </div>
            {usage.daily.length > 0 && (
              <div className="rounded-[11px] bg-muted/50 p-3.5">
                <p className="mb-2 font-semibold text-[12px] text-muted-foreground">
                  {t("Daily consumption over the last 30 days (input + output)")}
                </p>
                <JudgeSparkbars daily={usage.daily} />
              </div>
            )}
          </div>
        )}
      </FormSection>

      {cfg.enabled && (
        <>
          {/* Prompt editor */}
          <FormSection
            className="border-t p-5"
            title={t("Approval prompt")}
            description={t("The model decides ALLOW / ASK / DENY based on this; directly editable")}
            action={
              <Button
                variant="outline"
                size="sm"
                className="h-8 rounded-[9px] font-semibold text-[12.5px]"
                onClick={() => restoreRequest.mutate()}
                disabled={saving}
              >
                <RotateCcwIcon />
                {t("Restore default template")}
              </Button>
            }
          >
            <div className="flex flex-col gap-1.5">
              <Textarea
                aria-label={t("Approval prompt")}
                className="min-h-[18rem] resize-y rounded-[11px] font-mono text-[12.5px] leading-relaxed"
                value={cfg.prompt}
                onChange={(e) => dispatch({ type: "configChanged", patch: { prompt: e.target.value } })}
                placeholder={t("Leave empty to use the built-in template")}
                spellCheck={false}
              />
              <p className="text-right text-[11.5px] text-muted-foreground tabular-nums">
                {t("{count} chars", { count: cfg.prompt.length })}
              </p>
            </div>
          </FormSection>

          {/* Decision parameters */}
          <FormSection className="border-t p-5" title={t("Judge model and policy")}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("Approval model")}>
                <Select
                  value={String(cfg.profile_id || 0)}
                  onValueChange={(v) => dispatch({ type: "configChanged", patch: { profile_id: Number(v) } })}
                >
                  <SelectTrigger className={cn(FORM_CONTROL_CLASS, "w-full")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={FOLLOW_ACTIVE}>{t("Follow active profile")}</SelectItem>
                    {profiles.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name} ({p.model})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label={t("Judge mode")}>
                <Select
                  value={cfg.mode ?? "closed"}
                  onValueChange={(v) => dispatch({ type: "configChanged", patch: { mode: v as JudgeConfig["mode"] } })}
                >
                  <SelectTrigger className={cn(FORM_CONTROL_CLASS, "w-full")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="closed">
                      {t("Closed questions (code decides; prompt is the operator policy; failure asks)")}
                    </SelectItem>
                    <SelectItem value="freeform">{t("Free-form prompt (model decides)")}</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field label={t("Model judge timeout (seconds)")}>
                <Input
                  type="number"
                  min={1}
                  className={FORM_CONTROL_CLASS}
                  value={cfg.timeout_seconds}
                  onChange={(e) => {
                    const n = parseInt(e.target.value, 10);
                    if (n > 0) dispatch({ type: "configChanged", patch: { timeout_seconds: n } });
                  }}
                />
              </Field>
              <Field label={t("When the model fails (error / timeout / unparsable)")}>
                <Select
                  value={cfg.fail_action}
                  onValueChange={(v) =>
                    dispatch({ type: "configChanged", patch: { fail_action: v as JudgeConfig["fail_action"] } })
                  }
                >
                  <SelectTrigger className={cn(FORM_CONTROL_CLASS, "w-full")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="allow">{t("Allow")}</SelectItem>
                    <SelectItem value="ask">{t("Escalate to human approval")}</SelectItem>
                    <SelectItem value="deny">{t("Block")}</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </div>

            <p className="pt-1 font-semibold text-[12px] text-muted-foreground">
              {t('Human approval (when the model decides "ask")')}
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("Approval wait timeout (seconds)")}>
                <Input
                  type="number"
                  min={5}
                  className={FORM_CONTROL_CLASS}
                  value={cfg.ask_timeout_seconds}
                  onChange={(e) => {
                    const n = parseInt(e.target.value, 10);
                    if (n > 0) dispatch({ type: "configChanged", patch: { ask_timeout_seconds: n } });
                  }}
                />
              </Field>
              <Field label={t("Default action after timeout")}>
                <Select
                  value={cfg.ask_timeout_action}
                  onValueChange={(v) =>
                    dispatch({
                      type: "configChanged",
                      patch: { ask_timeout_action: v as JudgeConfig["ask_timeout_action"] },
                    })
                  }
                >
                  <SelectTrigger className={cn(FORM_CONTROL_CLASS, "w-full")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="deny">{t("Block")}</SelectItem>
                    <SelectItem value="allow">{t("Allow")}</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </div>
          </FormSection>
        </>
      )}

      <div className="flex justify-end border-t px-5 py-3.5">
        <Button
          className={cn(HEADER_BUTTON_CLASS, PRIMARY_SHADOW)}
          onClick={() => saveRequest.mutate()}
          disabled={saving || loading}
        >
          <CheckIcon />
          {saving ? t("Saving…") : t("Save config")}
        </Button>
      </div>
    </Card>
  );
}

// ---- page ----

export default function InterceptPage() {
  const [tab, setTab] = useQueryState("tab", "rules", ["rules", "judge"]);
  const [state, dispatch] = React.useReducer(interceptPageReducer, initialInterceptPageState);
  const { open, editing, form, regexWarn } = state.editor;

  // ---- tool scope dialog ----
  const { open: scopeOpen, enabledTools } = state.scope;

  // ---- data ----

  const queryClient = useQueryClient();
  const rulesQuery = useQuery({ queryKey: queryKeys.interceptRules(), queryFn: api.interceptRules });
  const rules = rulesQuery.data ?? [];
  const loading = rulesQuery.isPending;
  const rulesRead = useReadState(queryKeys.interceptRules());
  const rulesFresh = rulesRead.fresh;
  // header info bar: tools currently under interception
  const scopeQuery = useQuery({ queryKey: queryKeys.interceptGetToolConfig(), queryFn: api.interceptGetToolConfig });
  const scopeSeen = useReadState(queryKeys.interceptGetToolConfig()).seen;
  const scopeKnown = scopeQuery.data !== undefined;
  const scopeTools = scopeQuery.data?.enabled_tools ?? [];
  const allTools = useQuery({ queryKey: queryKeys.tools(), queryFn: api.tools, enabled: false }).data ?? [];

  const load = () => refreshQueries(queryClient, { queryKey: queryKeys.interceptRules() });

  React.useEffect(() => {
    if (form.match_type !== "regex" || !form.pattern) {
      dispatch({ type: "editorChanged", patch: { regexWarn: false } });
      return;
    }
    try {
      new RegExp(form.pattern);
      dispatch({ type: "editorChanged", patch: { regexWarn: false } });
    } catch {
      // JS RegExp does not support Go RE2 extended syntax (e.g. the (?i) inline flag).
      // This is only a preview validation failure, not proof of invalidity on the Go side; the server does the final check.
      dispatch({ type: "editorChanged", patch: { regexWarn: true } });
    }
  }, [form.pattern, form.match_type]);

  // ---- rule handlers ----

  const draft = React.useRef<RuleForm | null>(null);
  React.useEffect(() => {
    if (open && !editing) draft.current = form;
  }, [open, editing, form]);

  function set(patch: Partial<RuleForm>) {
    if (!editing) draft.current = { ...form, ...patch };
    dispatch({ type: "formFieldChanged", patch });
  }

  const saveRequest = useMutation({
    mutationFn: (rule: InterceptRule | null) =>
      rule ? api.updateInterceptRule(rule.id, form) : api.createInterceptRule(form),
    onSuccess: (_, rule) => {
      toast.success(rule ? t("Rule updated") : t("Rule created"));
      if (!rule) draft.current = null;
      dispatch({ type: "editorChanged", patch: { open: false } });
      void load();
    },
    onError: (e) => toast.error(e.message),
  });
  const saving = saveRequest.isPending;

  function openNew() {
    dispatch({ type: "newRuleOpened" });
    if (draft.current) dispatch({ type: "formFieldChanged", patch: draft.current });
  }

  function handleSave() {
    if (editing && !rulesFresh) return;
    if (!form.name.trim()) {
      toast.error(t("Name cannot be empty"));
      return;
    }
    if (!form.pattern.trim()) {
      toast.error(t("Pattern cannot be empty"));
      return;
    }
    saveRequest.mutate(editing);
  }

  async function handleDelete(id: number) {
    if (!rulesRead.seen) return;
    try {
      await api.deleteInterceptRule(id);
      toast.success(t("Rule deleted"));
      void load();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function handleToggle(rule: InterceptRule) {
    try {
      await api.toggleInterceptRule(rule.id, !rule.enabled);
      void load();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  // ---- scope handlers ----

  const scopeLoadRequest = useMutation({
    mutationFn: async () => {
      await Promise.all([
        queryClient.cancelQueries({ queryKey: queryKeys.tools() }),
        queryClient.cancelQueries({ queryKey: queryKeys.interceptGetToolConfig() }),
      ]);
      const [tools, cfg] = await Promise.allSettled([
        queryClient.fetchQuery({ queryKey: queryKeys.tools(), queryFn: api.tools }),
        queryClient.fetchQuery({ queryKey: queryKeys.interceptGetToolConfig(), queryFn: api.interceptGetToolConfig }),
      ]);
      if (cfg.status === "rejected") throw cfg.reason;
      if (tools.status === "rejected") throw tools.reason;
      return cfg.value;
    },
    onSuccess: (cfg) => dispatch({ type: "scopeLoaded", enabledTools: cfg.enabled_tools }),
    onError: (e) => {
      if (isCancelledError(e) || e === queryClient.getQueryState(queryKeys.interceptGetToolConfig())?.error) return;
      toast.error(t("Load failed: {error}", { error: e.message }));
    },
  });
  const scopeLoading = scopeLoadRequest.isPending;

  function openScope() {
    dispatch({ type: "scopeOpenChanged", open: true });
    scopeLoadRequest.mutate();
  }

  const scopeSaveRequest = useMutation({
    mutationFn: (tools: string[]) => api.interceptSetToolConfig(tools),
    onSuccess: (_, tools) => {
      toast.success(t("Interception scope saved"));
      void writeQueryData(queryClient, queryKeys.interceptGetToolConfig(), { enabled_tools: tools });
      dispatch({ type: "scopeOpenChanged", open: false });
    },
    onError: (e) => toast.error(t("Save failed: {error}", { error: e.message })),
  });
  const scopeSaving = scopeSaveRequest.isPending;

  const toolGroups = React.useMemo(() => groupTools(allTools), [allTools]);

  // ---- rule search (the list arrives whole from the API, so it is filtered here) ----

  const [query, setQuery] = React.useState("");
  const needle = query.trim().toLowerCase();
  const shownRules = needle
    ? rules.filter((rule) => rule.name.toLowerCase().includes(needle) || rule.pattern.toLowerCase().includes(needle))
    : rules;
  const scopeEmpty = scopeKnown && scopeTools.length === 0;

  // ---- render ----

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 md:gap-5">
      {/* ---- header ---- */}
      <div className="min-w-0">
        <PageTitle>{t("Command interception")}</PageTitle>
        <p className="mt-2 max-w-3xl text-[14.5px] text-muted-foreground">
          {t(
            "Tools are matched against interception rules before execution; unmatched commands can be judged by the model fallback",
          )}
        </p>
      </div>

      {/* ---- interception scope card (shared by rule matching and the model fallback: tools outside the scope are handled by neither) ---- */}
      <section
        className={cn(
          "flex flex-wrap items-center justify-between gap-3.5 rounded-xl bg-card px-5 py-4 shadow-sm ring-1 ring-border/70",
          scopeEmpty && "bg-amber-50/70 ring-amber-400/60 dark:bg-amber-950/20",
        )}
      >
        <div className="min-w-0 flex-1">
          <small className="block font-semibold text-[12.5px] text-muted-foreground">{t("Interception scope")}</small>
          {!scopeKnown ? (
            !scopeSeen && scopeQuery.isError ? (
              <div className="mt-2">
                <ReadErrorNotice error={scopeQuery.error} onRetry={() => void scopeQuery.refetch()} />
              </div>
            ) : (
              <p className="mt-1.5 text-[13px] text-muted-foreground">{t("Loading…")}</p>
            )
          ) : scopeTools.length === 0 ? (
            <p className="mt-1.5 font-semibold text-[13.5px] text-amber-700 dark:text-amber-400">
              {t("No tools enabled — neither interception rules nor the model fallback take effect")}
            </p>
          ) : (
            <>
              <b className="mt-1 mb-2 block font-extrabold text-xl tracking-[-0.02em]">
                {t("{count} tools", { count: scopeTools.length })}
              </b>
              <div className="flex flex-wrap gap-1">
                {scopeTools.map((tool) => (
                  <span
                    key={tool}
                    className="whitespace-nowrap rounded-md bg-muted px-2 py-0.5 font-mono text-[12px] text-muted-foreground"
                  >
                    {tool}
                  </span>
                ))}
              </div>
            </>
          )}
        </div>
        <Button
          variant={scopeTools.length === 0 ? "default" : "outline"}
          className={cn(HEADER_BUTTON_CLASS, "shrink-0", scopeTools.length === 0 && PRIMARY_SHADOW)}
          onClick={openScope}
        >
          <SlidersHorizontalIcon />
          {t("Adjust scope")}
        </Button>
      </section>

      <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col gap-4">
        <TabsList variant="line" className={LINE_TABS_LIST_CLASS}>
          <TabsTrigger value="rules" className={LINE_TAB_CLASS}>
            <ShieldAlertIcon />
            {t("Interception rules")}
            <TabCount value={rulesQuery.data ? rules.length : null} />
          </TabsTrigger>
          <TabsTrigger value="judge" className={LINE_TAB_CLASS}>
            <BrainIcon />
            {t("Model config")}
          </TabsTrigger>
        </TabsList>

        {/* ---- tab: interception rules ---- */}
        <TabsContent value="rules" className="mt-0 flex min-h-0 flex-col">
          <Card className="flex flex-col gap-0 py-0">
            <div className="flex shrink-0 flex-wrap items-center gap-2.5 border-b px-4 py-3.5">
              <InputGroup className="h-10 w-full rounded-[11px] sm:max-w-[260px]">
                <InputGroupInput
                  type="search"
                  placeholder={t("Search rules")}
                  aria-label={t("Search rules")}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <InputGroupAddon>
                  <SearchIcon aria-hidden="true" />
                </InputGroupAddon>
              </InputGroup>
              {rulesQuery.data ? (
                <span className="text-[13px] text-muted-foreground tabular-nums">
                  {t("{shown} of {total}", { shown: shownRules.length, total: rules.length })}
                </span>
              ) : null}
              <Button onClick={openNew} className={cn(HEADER_BUTTON_CLASS, PRIMARY_SHADOW, "ml-auto")}>
                <PlusIcon />
                {t("Create rule")}
              </Button>
            </div>

            {!rulesRead.seen && rulesQuery.isError ? (
              <div className="p-6">
                <ReadErrorNotice error={rulesQuery.error} onRetry={() => void load()} />
              </div>
            ) : loading ? (
              <div className="py-14 text-center">
                <Loader2Icon className="mx-auto size-5 animate-spin text-muted-foreground" />
                <span className="sr-only">{t("Loading…")}</span>
              </div>
            ) : rules.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
                <ShieldAlertIcon className="size-8 text-muted-foreground/40" />
                <p className="text-sm text-muted-foreground">{t("No rules yet")}</p>
                <Button
                  variant="outline"
                  className="h-9 rounded-[10px] px-3 font-semibold text-[13px]"
                  onClick={openNew}
                >
                  <PlusIcon />
                  {t("Create the first rule")}
                </Button>
              </div>
            ) : shownRules.length === 0 ? (
              <div className="py-14 text-center text-muted-foreground text-sm">
                <SearchIcon className="mx-auto mb-2 size-6 opacity-40" />
                {t("No matching rules")}
              </div>
            ) : (
              <div className={cn(TABLE_SCROLL_CLASS, "max-md:max-h-[70vh]")}>
                <Table className={cn(CONSOLE_TABLE_CLASS, "min-w-[56rem]")}>
                  <TableHeader className="sticky top-0 z-10">
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="w-20">{t("Priority")}</TableHead>
                      <TableHead>{t("Name")}</TableHead>
                      <TableHead className="w-32">{t("Target")}</TableHead>
                      <TableHead className="w-44">{t("Type")}</TableHead>
                      <TableHead>{t("Pattern")}</TableHead>
                      <TableHead className="w-24">{t("Policy")}</TableHead>
                      <TableHead className="w-20">{t("Enabled")}</TableHead>
                      <TableHead className="w-24" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {shownRules.map((rule) => (
                      <TableRow key={rule.id}>
                        <TableCell className={cn("font-mono text-[13px] tabular-nums", !rule.enabled && "opacity-50")}>
                          {rule.priority}
                        </TableCell>
                        <TableCell
                          className={cn(
                            "min-w-[11rem] whitespace-normal font-semibold text-[13px]",
                            !rule.enabled && "opacity-50",
                          )}
                        >
                          {rule.name}
                        </TableCell>
                        <TableCell className={cn("text-[13px]", !rule.enabled && "opacity-50")}>
                          {rule.match_target === "tool_name" ? t("Tool name") : t("Input content")}
                        </TableCell>
                        <TableCell className={cn("text-[13px] text-muted-foreground", !rule.enabled && "opacity-50")}>
                          {matchTypeLabel(rule.match_type)}
                        </TableCell>
                        <TableCell className={cn("max-w-0", !rule.enabled && "opacity-50")}>
                          <code
                            className="inline-block max-w-full truncate rounded-md bg-muted px-2 py-0.5 align-middle font-mono text-[12px]"
                            title={rule.pattern}
                          >
                            {rule.match_type === "argv" ? argvLabel(rule.pattern) : rule.pattern}
                          </code>
                        </TableCell>
                        <TableCell className={cn(!rule.enabled && "opacity-50")}>
                          <ActionBadge action={rule.action} />
                        </TableCell>
                        <TableCell>
                          <Switch
                            checked={rule.enabled}
                            aria-label={t("Enabled")}
                            onCheckedChange={() => handleToggle(rule)}
                          />
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center justify-end gap-0.5">
                            <Button
                              size="icon"
                              variant="ghost"
                              className="size-8 rounded-[9px] text-muted-foreground hover:text-foreground"
                              aria-label={t("Edit rule")}
                              onClick={() => dispatch({ type: "editRuleOpened", rule })}
                              disabled={!rulesFresh}
                            >
                              <PencilIcon className="size-4" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="size-8 rounded-[9px] text-muted-foreground hover:text-destructive"
                              aria-label={t("Delete")}
                              disabled={!rulesRead.seen}
                              onClick={() => handleDelete(rule.id)}
                            >
                              <Trash2Icon className="size-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}

            <p className="border-t px-4 py-2.5 text-[12.5px] text-muted-foreground">
              {t("Rules are matched one by one in priority order (higher numbers first); the first match wins")}
            </p>
          </Card>
        </TabsContent>

        {/* ---- tab: model config ---- */}
        <TabsContent value="judge" className="mt-0">
          <JudgeCard />
        </TabsContent>
      </Tabs>

      {/* ---- editor sheet ---- */}
      <Sheet open={open} onOpenChange={(next) => dispatch({ type: "editorChanged", patch: { open: next } })}>
        <SheetContent side="right" className="w-full! max-w-none! gap-0 p-0 sm:w-[34rem]! sm:max-w-[34rem]!">
          <SheetHeader className="border-b px-5 py-4">
            <DrawerTitle icon={editing ? PencilIcon : PlusIcon}>
              {editing ? t("Edit rule") : t("Create rule")}
            </DrawerTitle>
            <SheetDescription className="sr-only">
              {t("Higher priority matches first; the first matching rule wins and the rest are skipped")}
            </SheetDescription>
          </SheetHeader>

          <div className="min-h-0 flex-1 overflow-y-auto bg-muted/30">
            <FormSection
              className="p-5"
              title={t("Rule")}
              description={t("Higher priority matches first; the first matching rule wins and the rest are skipped")}
            >
              <Field label={t("Name")}>
                <Input
                  className={FORM_CONTROL_CLASS}
                  placeholder={t("Give the rule a name")}
                  value={form.name}
                  onChange={(e) => set({ name: e.target.value })}
                />
              </Field>

              <Field label={t("Priority (higher numbers match first)")}>
                <Input
                  type="number"
                  className={FORM_CONTROL_CLASS}
                  value={form.priority}
                  onChange={(e) => set({ priority: parseInt(e.target.value) || 0 })}
                />
              </Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("Match target")}>
                  <Select
                    value={form.match_target}
                    onValueChange={(v) => set({ match_target: v as RuleForm["match_target"] })}
                  >
                    <SelectTrigger className={cn(FORM_CONTROL_CLASS, "w-full")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="tool_name">{t("Tool name (tool_name)")}</SelectItem>
                      <SelectItem value="tool_input">{t("Input content (tool_input JSON)")}</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>

                <Field label={t("Match type")}>
                  <Select
                    value={form.match_type}
                    onValueChange={(v) => {
                      const match_type = v as RuleForm["match_type"];
                      // An argv rule always matches the Bash command in tool_input.
                      set(match_type === "argv" ? { match_type, match_target: "tool_input" } : { match_type });
                    }}
                  >
                    <SelectTrigger className={cn(FORM_CONTROL_CLASS, "w-full")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="string">{t("String contains")}</SelectItem>
                      <SelectItem value="regex">{t("Regular expression")}</SelectItem>
                      <SelectItem value="argv">{t("Argv prefix (Bash only)")}</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              </div>

              <Field label={t("Pattern")}>
                <Input
                  className={cn(FORM_CONTROL_CLASS, "font-mono")}
                  placeholder={
                    form.match_type === "regex" ? "^Bash$" : form.match_type === "argv" ? '["git","push"]' : "rm -rf"
                  }
                  value={form.pattern}
                  onChange={(e) => set({ pattern: e.target.value })}
                />
                {regexWarn && (
                  <p className="text-[12.5px] text-amber-700 dark:text-amber-400">
                    {tRich(
                      "Contains Go RE2 extended syntax (e.g. {example}); the browser cannot preview it, and the server validates on submission",
                      {
                        example: <code className="font-mono">(?i)</code>,
                      },
                    )}
                  </p>
                )}
                {form.match_type === "argv" && (
                  <p className="text-[12.5px] text-amber-700 dark:text-amber-400">
                    {t("JSON array of 1 to 8 tokens: the program and its subcommands, no flags.")}{" "}
                    {tRich("Matches a single simple Bash command whose prefix is exactly {prefix}.", {
                      prefix: <code className="font-mono">{argvLabel(form.pattern)}</code>,
                    })}{" "}
                    {tRich("Flags are not constrained: {pattern} also covers {command}.", {
                      pattern: <code className="font-mono">[&quot;git&quot;,&quot;push&quot;]</code>,
                      command: <code className="font-mono">git push --force</code>,
                    })}
                  </p>
                )}
              </Field>
            </FormSection>

            <FormSection className="border-t p-5" title={t("Policy")}>
              <Field label={t("Interception policy")}>
                <div role="radiogroup" aria-label={t("Interception policy")} className="grid gap-2 sm:grid-cols-3">
                  {POLICY_OPTIONS.map((option) => {
                    const checked = form.action === option.value;
                    return (
                      // biome-ignore lint/a11y/useSemanticElements: a card-shaped radio with a title and a description
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={checked}
                        onClick={() => set({ action: option.value })}
                        className={cn(
                          "flex min-w-0 flex-col items-start gap-1 rounded-[11px] border bg-card p-3 text-left outline-none transition-colors hover:border-primary/50 focus-visible:ring-3 focus-visible:ring-ring/50",
                          checked && "border-primary bg-primary/6 ring-1 ring-primary",
                        )}
                      >
                        <span className="flex w-full items-center gap-2 font-semibold text-[13.5px]">
                          <option.icon className={cn("size-4", checked ? "text-primary" : "text-muted-foreground")} />
                          <span className="min-w-0 flex-1">{option.label()}</span>
                          <span
                            aria-hidden
                            className={cn(
                              "grid size-4 place-items-center rounded-full border",
                              checked && "border-primary bg-primary",
                            )}
                          >
                            {checked ? <span className="size-1.5 rounded-full bg-primary-foreground" /> : null}
                          </span>
                        </span>
                        <span className="text-[12px] text-muted-foreground leading-snug">{option.hint()}</span>
                      </button>
                    );
                  })}
                </div>
              </Field>

              {form.action !== "allow" && (
                <Field
                  label={
                    form.action === "deny" ? t("Denial message (returned to the model)") : t("Approval note (optional)")
                  }
                >
                  <Textarea
                    placeholder={form.action === "deny" ? t("Blocked by the security policy") : ""}
                    value={form.message}
                    onChange={(e) => set({ message: e.target.value })}
                    rows={2}
                    className="resize-none rounded-[10px] text-[13px]"
                  />
                </Field>
              )}

              {form.action === "ask" && (
                <>
                  <SwitchRow
                    id="rule-timeout-enabled"
                    label={t("Enable approval timeout")}
                    hint={t("Handle automatically after the timeout instead of waiting")}
                    checked={form.timeout_enabled}
                    onCheckedChange={(v) => set({ timeout_enabled: v })}
                  />
                  {form.timeout_enabled && (
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label={t("Timeout (seconds)")}>
                        <Input
                          type="number"
                          min={5}
                          className={FORM_CONTROL_CLASS}
                          value={form.timeout_seconds}
                          onChange={(e) => {
                            const n = parseInt(e.target.value, 10);
                            if (n > 0) set({ timeout_seconds: n });
                          }}
                        />
                      </Field>
                      <Field label={t("Timeout action")}>
                        <Select
                          value={form.timeout_action}
                          onValueChange={(v) => set({ timeout_action: v as "deny" | "allow" })}
                        >
                          <SelectTrigger className={cn(FORM_CONTROL_CLASS, "w-full")}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="deny">{t("Auto-deny")}</SelectItem>
                            <SelectItem value="allow">{t("Auto-allow")}</SelectItem>
                          </SelectContent>
                        </Select>
                      </Field>
                    </div>
                  )}
                </>
              )}

              <SwitchRow
                id="rule-enabled"
                label={t("Enable this rule")}
                checked={form.enabled}
                onCheckedChange={(v) => set({ enabled: v })}
              />
            </FormSection>
          </div>

          <SheetFooter className="flex-row justify-end gap-2 border-t px-5 py-3.5">
            <Button
              variant="outline"
              className={HEADER_BUTTON_CLASS}
              onClick={() => {
                if (!editing) draft.current = null;
                dispatch({ type: "editorChanged", patch: { open: false } });
              }}
            >
              {t("Cancel")}
            </Button>
            <Button
              className={cn(HEADER_BUTTON_CLASS, PRIMARY_SHADOW)}
              onClick={handleSave}
              disabled={saving || (editing !== null && !rulesFresh)}
            >
              <CheckIcon />
              {saving ? t("Saving…") : t("Save")}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* ---- scope drawer ---- */}
      <Sheet open={scopeOpen} onOpenChange={(next) => dispatch({ type: "scopeOpenChanged", open: next })}>
        <SheetContent side="right" className="w-full! max-w-none! gap-0 p-0 sm:w-[32rem]! sm:max-w-[32rem]!">
          <SheetHeader className="border-b px-5 py-4">
            <DrawerTitle icon={SlidersHorizontalIcon}>{t("Interception scope")}</DrawerTitle>
            <SheetDescription className="text-[12.5px]">
              {t(
                "Only tools with interception enabled go through rule matching; all other tools pass through directly",
              )}
            </SheetDescription>
          </SheetHeader>

          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
            {scopeLoading ? (
              <div className="py-10 text-center">
                <Loader2Icon className="mx-auto size-5 animate-spin text-muted-foreground" />
                <span className="sr-only">{t("Loading…")}</span>
              </div>
            ) : (
              toolGroups.map((group) => (
                <section key={group.label} className="flex flex-col gap-1.5">
                  <h3 className="font-bold text-[13px]">{group.label}</h3>
                  <div className="overflow-hidden rounded-[11px] border bg-card">
                    {group.tools.map((tool) => (
                      <div
                        key={tool.key}
                        className="flex items-center gap-3 border-t px-3.5 py-2.5 first:border-t-0 hover:bg-muted/50"
                      >
                        <label htmlFor={`scope-${tool.key}`} className="min-w-0 flex-1 cursor-pointer">
                          <span className="flex items-center gap-1.5">
                            <span className="truncate font-mono font-semibold text-[13px]">{tool.key}</span>
                            {tool.kind && tool.kind !== "builtin" && (
                              <Badge variant="outline" className="px-1 py-0 text-[10px]">
                                {tool.kind}
                              </Badge>
                            )}
                          </span>
                          {tool.description && (
                            <span className="line-clamp-1 text-[12px] text-muted-foreground">{tool.description}</span>
                          )}
                        </label>
                        <Switch
                          id={`scope-${tool.key}`}
                          checked={enabledTools.has(tool.key)}
                          onCheckedChange={(v) => dispatch({ type: "scopeToolChecked", key: tool.key, checked: v })}
                        />
                      </div>
                    ))}
                  </div>
                </section>
              ))
            )}
          </div>

          <SheetFooter className="flex-row justify-end gap-2 border-t px-5 py-3.5">
            <Button
              variant="outline"
              className={HEADER_BUTTON_CLASS}
              onClick={() => dispatch({ type: "scopeOpenChanged", open: false })}
            >
              {t("Cancel")}
            </Button>
            <Button
              className={cn(HEADER_BUTTON_CLASS, PRIMARY_SHADOW)}
              onClick={() => scopeLoadRequest.isSuccess && scopeSaveRequest.mutate([...enabledTools])}
              disabled={scopeSaving || scopeLoading || !scopeLoadRequest.isSuccess}
            >
              <CheckIcon />
              {scopeSaving ? t("Saving…") : t("Save")}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}
