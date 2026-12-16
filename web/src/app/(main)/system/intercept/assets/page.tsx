"use client";

import * as React from "react";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BanIcon, CheckIcon, Loader2Icon, PencilIcon, PlusIcon, SearchIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";

import { CONSOLE_TABLE_CLASS, TABLE_SCROLL_CLASS } from "@/components/console-ui";
import { PageTitle } from "@/components/page-title";
import { ReadErrorNotice } from "@/components/read-error-notice";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { refreshQueries } from "@/lib/query/client";
import { queryKeys } from "@/lib/query/keys";
import { useReadState } from "@/lib/query/use-fresh-read";
import type { AssetInterceptKind, AssetInterceptRule } from "@/lib/types";
import { cn } from "@/lib/utils";

import {
  assetInterceptPageReducer,
  initialAssetInterceptPageState,
  type RuleForm,
} from "./_state/asset-intercept-page.reducer";

// ---- kind metadata ----

const KIND_OPTIONS: { value: AssetInterceptKind; label: string; group: string; placeholder: string }[] = [
  { value: "exact_domain", label: t("Domain (exact)"), group: "Exact match", placeholder: "example.gov.cn" },
  { value: "exact_ip", label: t("IP (exact)"), group: "Exact match", placeholder: "203.0.113.10" },
  { value: "exact_url", label: t("URL (exact)"), group: "Exact match", placeholder: "https://example.gov.cn/login" },
  { value: "domain_suffix", label: t("Domain (suffix)"), group: "Exact match", placeholder: "example.gov.cn" },
  { value: "fuzzy_domain", label: t("Domain (fuzzy)"), group: "Fuzzy match", placeholder: ".gov.cn" },
  { value: "fuzzy_ip", label: t("IP (fuzzy)"), group: "Fuzzy match", placeholder: "203.0.113." },
  { value: "fuzzy_url", label: t("URL (fuzzy)"), group: "Fuzzy match", placeholder: "/admin" },
  { value: "cidr", label: t("CIDR network"), group: "CIDR", placeholder: "192.168.0.0/16" },
];

const KIND_LABEL: Record<AssetInterceptKind, string> = Object.fromEntries(
  KIND_OPTIONS.map((o) => [o.value, o.label]),
) as Record<AssetInterceptKind, string>;

const KIND_GROUPS = ["Exact match", "Fuzzy match", "CIDR"];

const HEADER_BUTTON_CLASS = "h-9 rounded-[10px] px-3.5 font-bold text-[13px]";
const PRIMARY_SHADOW = "shadow-[0_10px_22px_-12px_rgb(244_114_30/0.9)]";
const FORM_CONTROL_CLASS = "h-9 rounded-[10px] text-[13px]";

function kindGroup(kind: AssetInterceptKind) {
  return KIND_OPTIONS.find((o) => o.value === kind)?.group ?? "Exact match";
}

// KindBadge shows the match type as a pill with a dot: exact red, fuzzy slate, CIDR amber.
function KindBadge({ kind }: { kind: AssetInterceptKind }) {
  const fuzzy = kind.startsWith("fuzzy_");
  const cidr = kind === "cidr";
  let tone = "bg-red-500/12 text-red-700 dark:text-red-300";
  let dot = "bg-red-500";
  if (fuzzy) {
    tone = "bg-slate-500/12 text-slate-700 dark:text-slate-300";
    dot = "bg-slate-500";
  } else if (cidr) {
    tone = "bg-amber-500/12 text-amber-700 dark:text-amber-300";
    dot = "bg-amber-500";
  }
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-[3px] font-semibold text-[12px]",
        tone,
      )}
    >
      <span className={cn("size-1.5 rounded-full", dot)} />
      {KIND_LABEL[kind]}
    </span>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label className="font-semibold text-[13px]">{label}</Label>
      {children}
      {hint && <p className="text-[12px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

// Light frontend validation (matching the backend: only exact_ip / cidr get format checks, the rest is left to the backend).
function frontValidate(form: RuleForm): string | null {
  const p = form.pattern.trim();
  if (!p) return t("Match content cannot be empty");
  if (form.kind === "cidr" && !/^[0-9a-fA-F:.]+\/\d{1,3}$/.test(p)) {
    return t("Invalid CIDR format, e.g. 192.168.0.0/16");
  }
  return null;
}

// ---- page ----

export default function AssetInterceptPage() {
  const [state, dispatch] = React.useReducer(assetInterceptPageReducer, initialAssetInterceptPageState);
  const { open, editing, form } = state.editor;

  const queryClient = useQueryClient();
  const rulesQuery = useQuery({
    queryKey: queryKeys.assetInterceptRules(),
    queryFn: () => api.assetInterceptRules(),
  });
  const rules = rulesQuery.data ?? [];
  const loading = rulesQuery.isPending;
  const rulesRead = useReadState(queryKeys.assetInterceptRules());
  const rulesFresh = rulesRead.fresh;
  const reload = () => void refreshQueries(queryClient, { queryKey: queryKeys.assetInterceptRules() });

  const save = useMutation({
    mutationFn: async ({ id, payload }: { id: number | null; payload: RuleForm }) => {
      if (id !== null) await api.updateAssetInterceptRule(id, payload);
      else await api.createAssetInterceptRule(payload);
    },
    onSuccess: (_, { id }) => {
      toast.success(id !== null ? t("Rule updated") : t("Rule created"));
      if (id === null) draft.current = null;
      dispatch({ type: "editorOpenChanged", open: false });
      reload();
    },
    onError: (e) => toast.error(e.message),
  });
  const saving = save.isPending;

  const draft = React.useRef<RuleForm | null>(null);
  React.useEffect(() => {
    if (open && !editing) draft.current = form;
  }, [open, editing, form]);

  function openNew() {
    dispatch({ type: "newRuleOpened" });
    if (draft.current) dispatch({ type: "formFieldChanged", patch: draft.current });
  }

  function handleSave() {
    if (editing && !rulesFresh) return;
    const err = frontValidate(form);
    if (err) {
      toast.error(err);
      return;
    }
    save.mutate({ id: editing?.id ?? null, payload: { ...form, pattern: form.pattern.trim() } });
  }

  async function handleDelete(rule: AssetInterceptRule) {
    if (!rulesRead.seen) return;
    if (
      !window.confirm(
        t('Are you sure you want to delete asset interception rule "{pattern}"?', { pattern: rule.pattern }),
      )
    )
      return;
    try {
      await api.deleteAssetInterceptRule(rule.id);
      toast.success(t("Rule deleted"));
      reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function handleToggle(rule: AssetInterceptRule) {
    try {
      await api.toggleAssetInterceptRule(rule.id, !rule.enabled);
      reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const placeholder = KIND_OPTIONS.find((o) => o.value === form.kind)?.placeholder ?? "";

  // Search and type chips: the list arrives whole from the API, so it is filtered here.
  const [query, setQuery] = React.useState("");
  const [group, setGroup] = React.useState<string | null>(null);
  const needle = query.trim().toLowerCase();
  const shownRules = rules.filter(
    (rule) =>
      (!group || kindGroup(rule.kind) === group) &&
      (!needle || rule.pattern.toLowerCase().includes(needle) || rule.note.toLowerCase().includes(needle)),
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 md:gap-5">
      {/* header */}
      <div className="min-w-0">
        <PageTitle>{t("Asset interception")}</PageTitle>
        <p className="mt-2 max-w-3xl text-[14.5px] text-muted-foreground">
          {t(
            "Global asset blocklist: matching domains / IPs / URLs / networks are intercepted; no operations run against them",
          )}
        </p>
      </div>

      <Card className="flex flex-col gap-0 py-0">
        <div className="flex shrink-0 flex-wrap items-center gap-2.5 border-b px-4 py-3.5">
          <InputGroup className="h-10 w-full rounded-[11px] sm:max-w-[260px]">
            <InputGroupInput
              type="search"
              placeholder={t("Search match content or note")}
              aria-label={t("Search match content or note")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <InputGroupAddon>
              <SearchIcon aria-hidden="true" />
            </InputGroupAddon>
          </InputGroup>
          <div className="flex flex-wrap items-center gap-1.5">
            {[null, ...KIND_GROUPS].map((g) => {
              const active = group === g;
              return (
                <button
                  key={g ?? "all"}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setGroup(g)}
                  className={cn(
                    "h-8 rounded-full border px-3 font-semibold text-[12.5px] outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
                    active
                      ? "border-transparent bg-sidebar text-white dark:bg-primary dark:text-primary-foreground"
                      : "bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  {g ? t(g) : t("All")}
                </button>
              );
            })}
          </div>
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
            <ReadErrorNotice error={rulesQuery.error} onRetry={reload} />
          </div>
        ) : loading ? (
          <div className="py-14 text-center">
            <Loader2Icon className="mx-auto size-5 animate-spin text-muted-foreground" />
            <span className="sr-only">{t("Loading…")}</span>
          </div>
        ) : rules.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
            <BanIcon className="size-8 text-muted-foreground/40" />
            <p className="text-sm text-muted-foreground">{t("No asset interception rules yet")}</p>
            <Button variant="outline" className="h-9 rounded-[10px] px-3 font-semibold text-[13px]" onClick={openNew}>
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
            <Table className={cn(CONSOLE_TABLE_CLASS, "min-w-[46rem]")}>
              <TableHeader className="sticky top-0 z-10">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-40">{t("Type")}</TableHead>
                  <TableHead className="w-[34%]">{t("Match content")}</TableHead>
                  <TableHead>{t("Note")}</TableHead>
                  <TableHead className="w-20">{t("Enabled")}</TableHead>
                  <TableHead className="w-24" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {shownRules.map((rule) => (
                  <TableRow key={rule.id}>
                    <TableCell className={cn(!rule.enabled && "opacity-50")}>
                      <KindBadge kind={rule.kind} />
                    </TableCell>
                    <TableCell className={cn("max-w-0", !rule.enabled && "opacity-50")}>
                      <code
                        className="inline-block max-w-full truncate rounded-md bg-muted px-2 py-0.5 align-middle font-mono text-[12px]"
                        title={rule.pattern}
                      >
                        {rule.pattern}
                      </code>
                    </TableCell>
                    <TableCell className={cn("max-w-0", !rule.enabled && "opacity-50")}>
                      <span className="block truncate font-semibold text-[13px]" title={rule.note}>
                        {rule.note || "—"}
                      </span>
                      {rule.builtin && <span className="block text-[12px] text-muted-foreground">{t("Built-in")}</span>}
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
                          aria-label={t("Edit asset interception rule")}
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
                          onClick={() => handleDelete(rule)}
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
          {t(
            "Supports exact and fuzzy matching for domains / IPs / URLs, plus CIDR networks; ships with built-in fuzzy blocks for government (.gov / .gov.cn) and education (.edu / .edu.cn) sites",
          )}
        </p>
      </Card>

      {/* editor sheet */}
      <Sheet open={open} onOpenChange={(next) => dispatch({ type: "editorOpenChanged", open: next })}>
        <SheetContent side="right" className="w-full! max-w-none! gap-0 p-0 sm:w-[32rem]! sm:max-w-[32rem]!">
          <SheetHeader className="border-b px-5 py-4">
            <SheetTitle className="flex items-center gap-3 pr-8 font-bold text-[17px]">
              <span
                aria-hidden
                className="grid size-9 flex-none place-items-center rounded-[10px] bg-sidebar text-primary dark:ring-1 dark:ring-white/10"
              >
                {editing ? <PencilIcon className="size-4" /> : <PlusIcon className="size-4" />}
              </span>
              <span className="min-w-0 truncate">
                {editing ? t("Edit asset interception rule") : t("Create asset interception rule")}
              </span>
            </SheetTitle>
            <SheetDescription className="sr-only">
              {t("Target assets matching this rule are intercepted globally")}
            </SheetDescription>
          </SheetHeader>

          <div className="min-h-0 flex-1 overflow-y-auto bg-muted/30">
            <section className="flex min-w-0 flex-col gap-4 p-5">
              <div>
                <h3 className="font-bold text-[14.5px]">{t("Rule")}</h3>
                <p className="mt-1 text-[12.5px] text-muted-foreground">
                  {t("Target assets matching this rule are intercepted globally")}
                </p>
              </div>

              <Field label={t("Match type")}>
                <Select
                  value={form.kind}
                  onValueChange={(v) =>
                    dispatch({ type: "formFieldChanged", patch: { kind: v as AssetInterceptKind } })
                  }
                >
                  <SelectTrigger className={cn(FORM_CONTROL_CLASS, "w-full")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {KIND_GROUPS.map((g) => (
                      <React.Fragment key={g}>
                        <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          {t(g)}
                        </div>
                        {KIND_OPTIONS.filter((o) => o.group === g).map((o) => (
                          <SelectItem key={o.value} value={o.value}>
                            {o.label}
                          </SelectItem>
                        ))}
                      </React.Fragment>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              <Field
                label={t("Match content")}
                hint={
                  form.kind === "cidr"
                    ? t("CIDR network, e.g. 192.168.0.0/16")
                    : form.kind.startsWith("fuzzy_")
                      ? t("Fuzzy match: hits when the target contains this content")
                      : t("Exact match: the target must equal this content exactly")
                }
              >
                <Input
                  className={cn(FORM_CONTROL_CLASS, "font-mono")}
                  placeholder={placeholder}
                  value={form.pattern}
                  onChange={(e) => dispatch({ type: "formFieldChanged", patch: { pattern: e.target.value } })}
                />
              </Field>

              <Field label={t("Note (optional)")}>
                <Textarea
                  placeholder={t("Describe what this rule is for")}
                  value={form.note}
                  onChange={(e) => dispatch({ type: "formFieldChanged", patch: { note: e.target.value } })}
                  rows={2}
                  className="resize-none rounded-[10px] text-[13px]"
                />
              </Field>

              <div className="flex items-center justify-between gap-3 rounded-[11px] border bg-card px-3.5 py-3">
                <Label htmlFor="asset-rule-enabled" className="cursor-pointer font-semibold text-[13.5px]">
                  {t("Enable this rule")}
                </Label>
                <Switch
                  id="asset-rule-enabled"
                  checked={form.enabled}
                  onCheckedChange={(v) => dispatch({ type: "formFieldChanged", patch: { enabled: v } })}
                />
              </div>
            </section>
          </div>

          <SheetFooter className="flex-row justify-end gap-2 border-t px-5 py-3.5">
            <Button
              variant="outline"
              className={HEADER_BUTTON_CLASS}
              onClick={() => {
                if (!editing) draft.current = null;
                dispatch({ type: "editorOpenChanged", open: false });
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
    </div>
  );
}
