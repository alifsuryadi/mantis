"use client";

import * as React from "react";

import {
  BotIcon,
  ChevronRightIcon,
  Loader2Icon,
  type LucideIcon,
  PlusIcon,
  SearchIcon,
  SparklesIcon,
  Trash2Icon,
} from "lucide-react";
import { toast } from "sonner";

import { AgentEditor } from "@/components/agent-editor";
import { PageTitle } from "@/components/page-title";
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
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import type { Agent } from "@/lib/types";
import { cn } from "@/lib/utils";

import { createAgentDialogReducer, initialCreateAgentDialogState } from "./_state/create-agent-dialog.reducer";

const ACTION_BUTTON_CLASS = "h-9 rounded-[10px] px-3.5 font-bold text-[13px]";
const PRIMARY_SHADOW_CLASS = "shadow-[0_10px_22px_-12px_rgb(244_114_30/0.9)]";
const FIELD_CLASS = "h-9 rounded-[10px] text-[13px]";

// A status pill with a dot: slate for built-in agents, orange for custom ones, red for disabled.
function Pill({ tone, children }: { tone: "slate" | "orange" | "red"; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-[3px] font-semibold text-[12px]",
        tone === "slate" && "bg-slate-500/12 text-slate-600 dark:text-slate-300",
        tone === "orange" && "bg-primary/14 text-[#C4520C] dark:text-[#FF8B47]",
        tone === "red" && "bg-red-500/12 text-red-700 dark:text-red-300",
      )}
    >
      <span
        className={cn(
          "size-1.5 rounded-full",
          tone === "slate" && "bg-slate-400",
          tone === "orange" && "bg-primary",
          tone === "red" && "bg-red-500",
        )}
      />
      {children}
    </span>
  );
}

// The drawer header of the console design: a navy icon tile, the title and a muted line under it.
function DrawerHeader({
  icon: Icon,
  title,
  badge,
  children,
}: {
  icon: LucideIcon;
  title: React.ReactNode;
  badge?: React.ReactNode;
  children?: React.ReactNode;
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
        <SheetTitle className="flex flex-wrap items-center gap-2 font-bold text-[19px] tracking-[-0.01em]">
          {title}
          {badge}
        </SheetTitle>
        {children && <SheetDescription className="text-[13px]">{children}</SheetDescription>}
      </div>
    </SheetHeader>
  );
}

// AgentGridCard is one clickable card opening the agent's editor drawer. Custom
// (non-builtin) agents get a delete button.
function AgentGridCard({ agent, onOpen, onDelete }: { agent: Agent; onOpen: () => void; onDelete: () => void }) {
  const Icon = agent.builtin ? BotIcon : SparklesIcon;
  return (
    // biome-ignore lint/a11y/useSemanticElements: the card contains its own delete button; a native <button> would nest buttons (invalid HTML)
    <div
      role="button"
      tabIndex={0}
      aria-label={agent.name}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
      className={cn(
        "group flex min-w-0 cursor-pointer flex-col gap-2.5 rounded-[14px] bg-card p-[18px] outline-none ring-1 ring-border transition-[transform,box-shadow,opacity] duration-300 hover:-translate-y-0.5 hover:shadow-[0_18px_36px_-22px_rgb(30_38_54/0.45)] hover:ring-[#4D6080]/60 focus-visible:ring-2 focus-visible:ring-ring dark:hover:ring-[#93A8CC]/60",
        !agent.enabled && "opacity-70 hover:opacity-100",
      )}
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className="grid size-[42px] flex-none place-items-center rounded-xl bg-[#4D6080]/14 text-[#4D6080] transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-105 dark:bg-[#93A8CC]/14 dark:text-[#93A8CC]"
        >
          <Icon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <b className="block truncate text-[15px]">{agent.name}</b>
          <small className="block truncate font-mono text-[12.5px] text-muted-foreground">{agent.key}</small>
        </div>
      </div>
      <p className="line-clamp-2 min-h-[2lh] text-[13.5px] text-muted-foreground">
        {agent.description ? agent.description : t("(no description)")}
      </p>
      <div className="flex flex-wrap gap-1.5 text-[12px] text-muted-foreground">
        <span className="rounded-md bg-muted px-2 py-0.5">MCP {agent.mcp_count ?? 0}</span>
        <span className="rounded-md bg-muted px-2 py-0.5">{t("Skill {count}", { count: agent.skill_count ?? 0 })}</span>
        <span className="rounded-md bg-muted px-2 py-0.5">{t("Tools {count}", { count: agent.tool_count ?? 0 })}</span>
      </div>
      <div className="mt-auto flex items-center gap-2 border-t pt-2.5">
        {agent.builtin ? <Pill tone="slate">{t("Built-in")}</Pill> : <Pill tone="orange">{t("Custom")}</Pill>}
        {!agent.enabled && <Pill tone="red">{t("Disabled")}</Pill>}
        <div className="ml-auto flex shrink-0 items-center gap-0.5">
          {!agent.builtin && (
            <Button
              variant="ghost"
              size="icon"
              className="size-9 rounded-[10px] text-muted-foreground hover:text-destructive"
              aria-label={t("Delete agent")}
              title={t("Delete agent")}
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
            >
              <Trash2Icon className="size-4" />
            </Button>
          )}
          <span aria-hidden className="grid size-9 place-items-center text-muted-foreground">
            <ChevronRightIcon className="size-4" />
          </span>
        </div>
      </div>
    </div>
  );
}

function CreateAgentSheet({ onCreated }: { onCreated: (key: string) => void }) {
  const [state, dispatch] = React.useReducer(createAgentDialogReducer, initialCreateAgentDialogState);
  const { open, form } = state;
  const { key, name, description } = form;
  const busy = state.requests.create.pending;

  async function create() {
    dispatch({ type: "request/started", key: "create" });
    try {
      const a = await api.createAgent(key.trim(), name.trim(), description.trim());
      toast.success(t('Agent "{name}" created', { name: a.name }));
      dispatch({ type: "created" });
      onCreated(a.key);
    } catch (e) {
      toast.error(t("Create failed: {error}", { error: (e as Error).message }));
    } finally {
      dispatch({ type: "request/finished", key: "create" });
    }
  }

  const keyOk = /^[a-z][a-z0-9_]*$/.test(key.trim());
  const canCreate = keyOk && name.trim().length > 0 && !busy;

  return (
    <>
      <Button
        className={cn(ACTION_BUTTON_CLASS, PRIMARY_SHADOW_CLASS, "ml-auto")}
        onClick={() => dispatch({ type: "openChanged", open: true })}
      >
        <PlusIcon /> {t("Create agent")}
      </Button>
      <Sheet open={open} onOpenChange={(o) => dispatch({ type: "openChanged", open: o })}>
        <SheetContent
          side="right"
          className="flex flex-col gap-0 bg-background p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[600px]"
        >
          <DrawerHeader icon={PlusIcon} title={t("Create custom agent")} />
          <form
            className="min-h-0 flex-1 overflow-y-auto px-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (canCreate) void create();
            }}
          >
            <section className="grid gap-3.5 py-5">
              <p className="text-[13px] text-muted-foreground">
                {t(
                  "Create a conversational assistant. The key is the internal identifier and cannot change after creation; the name and description are for identification.",
                )}
              </p>
              <div className="grid gap-x-3 gap-y-4 sm:grid-cols-2">
                <div className="grid content-start gap-1.5">
                  <Label htmlFor="agent-key" className="font-semibold text-[13px] text-foreground/80">
                    {t("Key")}
                  </Label>
                  <Input
                    id="agent-key"
                    placeholder={t("e.g. research_helper")}
                    value={key}
                    onChange={(e) => dispatch({ type: "formFieldChanged", patch: { key: e.target.value } })}
                    className={cn(FIELD_CLASS, "font-mono")}
                    aria-invalid={key.length > 0 && !keyOk}
                  />
                  {key.length > 0 && !keyOk && (
                    <span className="text-[12.5px] text-destructive">
                      {t("Must start with a lowercase letter; only lowercase letters/digits/underscores")}
                    </span>
                  )}
                </div>
                <div className="grid content-start gap-1.5">
                  <Label htmlFor="agent-name" className="font-semibold text-[13px] text-foreground/80">
                    {t("Name")}
                  </Label>
                  <Input
                    id="agent-name"
                    placeholder={t("e.g. Research assistant")}
                    value={name}
                    onChange={(e) => dispatch({ type: "formFieldChanged", patch: { name: e.target.value } })}
                    className={FIELD_CLASS}
                  />
                </div>
                <div className="grid content-start gap-1.5 sm:col-span-2">
                  <Label htmlFor="agent-desc" className="font-semibold text-[13px] text-foreground/80">
                    {t("Description")}
                  </Label>
                  <Textarea
                    id="agent-desc"
                    placeholder={t("One line on what this agent does")}
                    rows={2}
                    value={description}
                    onChange={(e) => dispatch({ type: "formFieldChanged", patch: { description: e.target.value } })}
                    className="rounded-[10px] text-[13px]"
                  />
                </div>
              </div>
            </section>
          </form>
          <div className="flex items-center justify-end gap-2 border-t bg-card px-5 py-3.5">
            <Button
              variant="outline"
              className={ACTION_BUTTON_CLASS}
              onClick={() => dispatch({ type: "openChanged", open: false })}
            >
              {t("Cancel")}
            </Button>
            <Button className={cn(ACTION_BUTTON_CLASS, PRIMARY_SHADOW_CLASS)} onClick={create} disabled={!canCreate}>
              {busy ? <Loader2Icon className="animate-spin" /> : <PlusIcon />}
              {t("Create")}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

export default function AgentsPage() {
  const [agents, setAgents] = React.useState<Agent[]>([]);
  const [loaded, setLoaded] = React.useState(false);
  const [editKey, setEditKey] = React.useState<string | null>(null);
  const [query, setQuery] = React.useState("");
  const [pendingDelete, setPendingDelete] = React.useState<Agent | null>(null);

  const reload = React.useCallback(() => {
    api
      .agents()
      .then(setAgents)
      .catch(() => setAgents([]))
      .finally(() => setLoaded(true));
  }, []);
  React.useEffect(() => {
    reload();
  }, [reload]);

  async function del(agent: Agent) {
    try {
      await api.deleteAgent(agent.key);
      toast.success(t('Agent "{name}" deleted', { name: agent.name }));
      reload();
    } catch (e) {
      toast.error(t("Delete failed: {error}", { error: (e as Error).message }));
    }
  }

  // Search runs over the whole list: every agent is loaded at once, there is no paging.
  const shown = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return agents;
    return agents.filter((a) => [a.name, a.key, a.description ?? ""].some((v) => v.toLowerCase().includes(q)));
  }, [agents, query]);

  const editing = agents.find((a) => a.key === editKey) ?? null;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 md:gap-5">
      <div className="min-w-0">
        <PageTitle>{t("Agent")}</PageTitle>
        <p className="mt-2 max-w-3xl text-[14.5px] text-muted-foreground">
          {t("Prompts and configs for built-in agents, plus custom conversational agents.")}
        </p>
      </div>

      <Card className="gap-0 overflow-hidden py-0">
        <div className="flex shrink-0 flex-wrap items-center gap-2.5 border-b px-4 py-3.5">
          <InputGroup className="h-10 w-full rounded-[11px] sm:max-w-[260px]">
            <InputGroupInput
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("Search agents")}
              aria-label={t("Search agents")}
            />
            <InputGroupAddon>
              <SearchIcon aria-hidden="true" />
            </InputGroupAddon>
          </InputGroup>
          {loaded && (
            <span className="text-[13px] text-muted-foreground tabular-nums">
              {t("{shown} of {total}", { shown: shown.length, total: agents.length })}
            </span>
          )}
          <CreateAgentSheet
            onCreated={(key) => {
              reload();
              setEditKey(key);
            }}
          />
        </div>

        {!loaded ? (
          <p className="flex items-center justify-center gap-2 p-10 text-muted-foreground text-sm">
            <Loader2Icon className="size-4 animate-spin" /> {t("Loading…")}
          </p>
        ) : agents.length === 0 ? (
          <p className="p-10 text-center text-muted-foreground text-sm">{t("(no agents)")}</p>
        ) : shown.length === 0 ? (
          <div className="flex flex-col items-center gap-1.5 p-10 text-center text-muted-foreground text-sm">
            <SearchIcon className="size-5" />
            {t("No matching agents")}
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,290px),1fr))] gap-3.5 p-4">
            {shown.map((a) => (
              <AgentGridCard
                key={a.key}
                agent={a}
                onOpen={() => setEditKey(a.key)}
                onDelete={() => setPendingDelete(a)}
              />
            ))}
          </div>
        )}
      </Card>

      <AlertDialog open={pendingDelete !== null} onOpenChange={(o) => !o && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('Delete agent "{name}"?', { name: pendingDelete?.name ?? "" })}</AlertDialogTitle>
            <AlertDialogDescription>
              {t(
                "This also deletes its prompt, variables, visibility and tool bindings. This action cannot be undone.",
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("Cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (pendingDelete) void del(pendingDelete);
              }}
            >
              {t("Delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Sheet open={!!editing} onOpenChange={(o) => !o && setEditKey(null)}>
        <SheetContent
          side="right"
          className="flex flex-col gap-0 bg-background p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[780px]"
        >
          {editing && (
            <>
              <DrawerHeader
                icon={editing.builtin ? BotIcon : SparklesIcon}
                title={editing.name}
                badge={
                  <>
                    <span className="font-medium font-mono text-[12.5px] text-muted-foreground">{editing.key}</span>
                    {editing.builtin ? (
                      <Pill tone="slate">{t("Built-in")}</Pill>
                    ) : (
                      <Pill tone="orange">{t("Custom")}</Pill>
                    )}
                  </>
                }
              >
                {editing.description || t("Prompt, config, visible resources and tool bindings")}
              </DrawerHeader>
              <AgentEditor agentKey={editing.key} onSaved={reload} />
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
