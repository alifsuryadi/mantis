"use client";

import * as React from "react";

import { type Query, useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronRightIcon,
  FilePlusIcon,
  FileTextIcon,
  FolderIcon,
  FolderOpenIcon,
  FolderPlusIcon,
  LayoutDashboardIcon,
  PencilIcon,
  PlusIcon,
  SaveIcon,
  SparklesIcon,
  Trash2Icon,
  TriangleAlertIcon,
  UploadIcon,
} from "lucide-react";
import { toast } from "sonner";

import { LINE_TAB_CLASS, LINE_TABS_LIST_CLASS, TabCount } from "@/components/console-ui";
import { PageTitle } from "@/components/page-title";
import { ReadErrorNotice } from "@/components/read-error-notice";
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
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { formatShortDateTime } from "@/lib/format";
import { refreshQueries, writeQueryData } from "@/lib/query/client";
import { type ReadState, watchFreshRead } from "@/lib/query/fresh-read";
import { queryKeys } from "@/lib/query/keys";
import { retryToast, useReadState } from "@/lib/query/use-fresh-read";
import type { MissingSkill, SkillItem } from "@/lib/types";
import { cn } from "@/lib/utils";

import {
  type Creating,
  initialSkillsPageState,
  type PendingDelete,
  type Selected,
  skillsPageReducer,
} from "./_state/skills-page.reducer";

// ── Mantis console pieces (local to this page) ─────────────────────────────

const HEADER_BUTTON_CLASS = "h-9 rounded-[10px] px-3.5 font-bold text-[13px]";
const PRIMARY_SHADOW_CLASS = "shadow-[0_10px_22px_-12px_rgb(244_114_30/0.9)]";
const SMALL_BUTTON_CLASS = "h-8 rounded-[9px] px-2.5 font-semibold text-[12.5px]";
const FIELD_LABEL_CLASS = "font-semibold text-[13px]";
const FIELD_INPUT_CLASS = "h-10 rounded-[10px] bg-card dark:bg-card";
// Tree rows: the hover actions sit over the row end, on the row's own background.
const TREE_ACTIONS_CLASS = "absolute inset-y-0 right-1 hidden items-center gap-0.5 rounded-md pl-1 group-hover:flex";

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

// A block in the right panel: a rule above, a small bold heading, then its content.
function Block({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="border-t py-4">
      <h3 className="font-bold text-[14px]">
        {title}
        {hint && <span className="ml-1.5 font-normal text-[12.5px] text-muted-foreground">{hint}</span>}
      </h3>
      <div className="mt-2.5">{children}</div>
    </section>
  );
}

// A drawer section: bold title, optional hint, then its fields.
function FormSection({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="border-t py-5 first:border-t-0">
      <h3 className="font-bold text-[15px]">{title}</h3>
      {hint && <p className="mt-0.5 text-[13px] text-muted-foreground">{hint}</p>}
      <div className="mt-3.5 grid gap-3.5">{children}</div>
    </section>
  );
}

// The overview's key figures: the first card navy, the rest white, each with a hint line.
function OverviewStats({ items }: { items: { label: string; value: React.ReactNode; hint?: string }[] }) {
  return (
    <section aria-label={t("Skill library overview")} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map((s, index) => (
        <div
          key={s.label}
          className={cn(
            "rounded-xl px-4 py-3.5 shadow-sm ring-1 ring-border/70 transition-transform duration-300 hover:-translate-y-0.5",
            index === 0 ? "bg-sidebar text-white ring-0 dark:ring-1 dark:ring-white/10" : "bg-card",
          )}
        >
          <small
            className={cn(
              "block truncate font-semibold text-[13px]",
              index === 0 ? "text-[#BFC8D9]" : "text-muted-foreground",
            )}
          >
            {s.label}
          </small>
          <b className="mt-2 block font-extrabold text-3xl tabular-nums leading-none tracking-[-0.03em]">{s.value}</b>
          {s.hint && (
            <span
              className={cn(
                "mt-1.5 block truncate text-[12px]",
                index === 0 ? "text-[#BFC8D9]/80" : "text-muted-foreground",
              )}
            >
              {s.hint}
            </span>
          )}
        </div>
      ))}
    </section>
  );
}

const NO_SKILLS: SkillItem[] = [];

// ── Tree node ──────────────────────────────────────────────────────────────
interface TreeNode {
  name: string;
  path: string; // relative to skill root, dirs WITHOUT trailing slash
  type: "file" | "dir";
  children: TreeNode[];
}

// Backend returns dirs as "scripts/" (trailing slash) and files as "scripts/a.py".
function buildTree(entries: string[]): TreeNode[] {
  const root: TreeNode[] = [];
  const dirMap = new Map<string, TreeNode>();

  function ensureDir(dirPath: string, parentNodes: TreeNode[]): TreeNode[] {
    if (dirMap.has(dirPath)) return dirMap.get(dirPath)!.children;
    const parts = dirPath.split("/");
    let nodes = root;
    let cur = "";
    for (const part of parts) {
      cur = cur ? `${cur}/${part}` : part;
      if (!dirMap.has(cur)) {
        const d: TreeNode = { name: part, path: cur, type: "dir", children: [] };
        nodes.push(d);
        dirMap.set(cur, d);
      }
      nodes = dirMap.get(cur)!.children;
    }
    return nodes;
  }

  for (const entry of [...entries].sort()) {
    if (entry.endsWith("/")) {
      // Explicit directory entry — ensure the node exists (may already be created)
      ensureDir(entry.slice(0, -1), root);
    } else {
      // File — ensure parent dirs exist, then push file node
      const parts = entry.split("/");
      let nodes = root;
      let cur = "";
      for (let i = 0; i < parts.length - 1; i++) {
        cur = cur ? `${cur}/${parts[i]}` : parts[i];
        if (!dirMap.has(cur)) {
          const d: TreeNode = { name: parts[i], path: cur, type: "dir", children: [] };
          nodes.push(d);
          dirMap.set(cur, d);
        }
        nodes = dirMap.get(cur)!.children;
      }
      const fname = parts[parts.length - 1];
      if (fname) nodes.push({ name: fname, path: entry, type: "file", children: [] });
    }
  }
  sortNodes(root);
  return root;
}

// sortNodes orders every level like a file explorer: directories before files,
// then case-insensitive by name. Recurses into children.
function sortNodes(nodes: TreeNode[]): void {
  nodes.sort((a, b) => {
    if (a.type !== b.type) return a.type === "dir" ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });
  for (const n of nodes) {
    if (n.children.length > 0) sortNodes(n.children);
  }
}

// ── Overview (empty-state) ──────────────────────────────────────────────────
// Shown when nothing is selected: a library-wide snapshot from data already loaded
// (the skill list carries per-skill usage; missing is fetched alongside). No extra
// requests — this is pure aggregation over props.
function SkillsOverview({
  skills,
  missing,
  onSelect,
}: {
  skills: SkillItem[];
  missing: MissingSkill[];
  onSelect: (name: string) => void;
}) {
  const agg = React.useMemo(() => {
    const totalCalls = skills.reduce((n, s) => n + s.calls, 0);
    const used = skills.filter((s) => s.calls > 0);
    const ranked = [...used].sort((a, b) => b.calls - a.calls);
    const neverUsed = skills.filter((s) => s.calls === 0);
    const recent = skills
      .filter((s) => s.last_used)
      .sort((a, b) => (a.last_used! < b.last_used! ? 1 : -1))
      .slice(0, 6);
    const missingCalls = missing.reduce((n, m) => n + m.calls, 0);
    return {
      totalCalls,
      usedCount: used.length,
      ranked,
      topCalls: ranked[0]?.calls ?? 0,
      neverUsed,
      recent,
      missingCalls,
    };
  }, [skills, missing]);

  if (skills.length === 0) {
    return (
      <div className="grid h-full min-h-[18rem] place-items-center content-center gap-2 text-center text-muted-foreground text-sm">
        <SparklesIcon className="size-7 opacity-50" />
        <p className="max-w-sm">{t('No skills yet — click "Create" or "Upload archive" on the left to get started')}</p>
      </div>
    );
  }

  const stats: { label: string; value: React.ReactNode; hint?: string }[] = [
    { label: t("Total skills"), value: skills.length, hint: t("{count} have been called", { count: agg.usedCount }) },
    { label: t("Total calls"), value: agg.totalCalls },
    {
      label: t("Unused"),
      value: agg.neverUsed.length,
      hint: agg.neverUsed.length > 0 ? t("never loaded by any agent") : t("all used"),
    },
    {
      label: t("Missed calls"),
      value: agg.missingCalls,
      hint: missing.length > 0 ? t("{count} missing skills", { count: missing.length }) : t("none"),
    },
  ];

  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-extrabold text-[22px] tracking-[-0.02em]">{t("Skill library overview")}</h2>
        <p className="mt-0.5 text-[13.5px] text-muted-foreground">
          {t(
            "Select a skill on the left to view details and call history, or get a quick picture of overall usage here.",
          )}
        </p>
      </div>

      <OverviewStats items={stats} />

      <div className="grid gap-6 pt-1 lg:grid-cols-2">
        {/* call ranking */}
        <div className="min-w-0">
          <h3 className="mb-2 font-bold text-[14px]">{t("Call ranking")}</h3>
          {agg.ranked.length === 0 ? (
            <p className="rounded-xl border border-dashed p-4 text-center text-[13px] text-muted-foreground">
              {t("No skill call records yet.")}
            </p>
          ) : (
            <div className="space-y-0.5">
              {agg.ranked.slice(0, 8).map((s) => (
                <button
                  key={s.name}
                  type="button"
                  onClick={() => onSelect(s.name)}
                  className="grid w-full grid-cols-[minmax(0,8rem)_minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-1.5 py-1.5 text-left text-[13px] hover:bg-muted"
                >
                  <span className="truncate font-mono text-[12.5px]" title={s.name}>
                    {s.name}
                  </span>
                  <span className="h-2 overflow-hidden rounded-full bg-muted">
                    <span
                      className="block h-full rounded-full bg-primary"
                      style={{ width: `${agg.topCalls > 0 ? (s.calls / agg.topCalls) * 100 : 0}%` }}
                    />
                  </span>
                  <b className="tabular-nums" title={t("{count} calls", { count: s.calls })}>
                    {s.calls}
                  </b>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="min-w-0">
          {/* recent calls */}
          <h3 className="mb-2 font-bold text-[14px]">{t("Recent calls")}</h3>
          {agg.recent.length === 0 ? (
            <p className="px-1.5 text-[13px] text-muted-foreground">{t("No records yet.")}</p>
          ) : (
            <div>
              {agg.recent.map((s) => (
                <button
                  key={s.name}
                  type="button"
                  onClick={() => onSelect(s.name)}
                  className="flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-[13.5px] hover:bg-muted"
                >
                  <SparklesIcon className="size-4 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1 truncate font-mono text-[13px]" title={s.name}>
                    {s.name}
                  </span>
                  <small className="shrink-0 text-[12px] text-muted-foreground tabular-nums">
                    {formatShortDateTime(s.last_used, { seconds: false, empty: t("Never called") })}
                  </small>
                </button>
              ))}
            </div>
          )}

          {/* unused (candidates for cleanup / exposure) */}
          <h3 className="mt-4 mb-2 font-bold text-[14px]">
            {t("Unused skills")}
            {agg.neverUsed.length > 0 && <span className="font-normal"> ({agg.neverUsed.length})</span>}
          </h3>
          {agg.neverUsed.length === 0 ? (
            <p className="px-1.5 text-[13px] text-muted-foreground">{t("All skills have been called.")}</p>
          ) : (
            <div>
              {agg.neverUsed.map((s) => (
                <button
                  key={s.name}
                  type="button"
                  onClick={() => onSelect(s.name)}
                  title={s.name}
                  className="flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-[13.5px] hover:bg-muted"
                >
                  <FolderIcon className="size-4 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1 truncate font-mono text-[13px]">{s.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────
const VISIBILITY_TOAST = "skill-visibility-failed";

function readPending(query: { isError: boolean; error: Error | null; refetch: () => Promise<unknown> }) {
  return query.isError ? (
    <ReadErrorNotice error={query.error} onRetry={() => void query.refetch()} />
  ) : (
    <p className="text-xs text-muted-foreground">{t("Loading…")}</p>
  );
}

export default function SkillsPage() {
  const [state, dispatch] = React.useReducer(skillsPageReducer, initialSkillsPageState);
  const { expanded, selected, editor, inlineCreate, newSkill, detailMcps, pendingDelete } = state;

  // file editor
  const { content: fileContent, dirty } = editor;

  // inline create — using a ref to avoid stale closure in onBlur
  const { creating, name: newEntryName } = inlineCreate;
  const inlineRef = React.useRef<HTMLInputElement>(null);
  // cancelRef prevents onBlur from committing when Escape was pressed
  const cancelRef = React.useRef(false);

  // new skill dialog
  const { open: newOpen, form: newSkillForm } = newSkill;
  const {
    name: newName,
    desc: newDesc,
    license: newLicense,
    compat: newCompat,
    inst: newInst,
    mcps: newMcps,
    visibility: newVisibility,
  } = newSkillForm;
  const uploadRef = React.useRef<HTMLInputElement>(null);

  // ── Data ──────────────────────────────────────────────────────────────────
  const queryClient = useQueryClient();
  const agentsQuery = useQuery({ queryKey: queryKeys.agents(), queryFn: api.agents });
  const agents = agentsQuery.data ?? [];
  const mcpQuery = useQuery({ queryKey: queryKeys.mcpServers(), queryFn: api.mcpServers });
  const mcpOptions = mcpQuery.data ?? [];
  const missing = useQuery({ queryKey: queryKeys.missingSkills(), queryFn: () => api.missingSkills() }).data ?? [];
  const skillsQuery = useQuery({ queryKey: queryKeys.skills(), queryFn: api.skills });
  const skills = skillsQuery.data ?? NO_SKILLS;
  const skillsRead = useReadState(queryKeys.skills());
  const skillsFresh = skillsRead.fresh;
  const visibility = useQueries({
    queries: skills.map((s) => ({
      queryKey: queryKeys.skillVisibility(s.name),
      queryFn: () => api.skillVisibility(s.name),
    })),
    combine: (results) => Object.fromEntries(skills.map((s, i) => [s.name, results[i]?.data ?? []])),
  });
  const [visibilityRead, setVisibilityRead] = React.useState<Record<string, ReadState>>({});
  const [visibilityFailed, setVisibilityFailed] = React.useState<Record<string, string>>({});
  React.useEffect(() => {
    const watch = watchFreshRead(
      queryClient,
      queryKeys.skillVisibilityAll(),
      {
        onChange: (key, read) => {
          const name = String(key[1]);
          setVisibilityRead((current) => ({ ...current, [name]: read }));
          if (read.fresh) {
            setVisibilityFailed((current) => Object.fromEntries(Object.entries(current).filter(([k]) => k !== name)));
          }
        },
        onFailed: (key, error) => setVisibilityFailed((current) => ({ ...current, [String(key[1])]: error.message })),
      },
      { exact: false },
    );
    return () => {
      watch.stop();
      toast.dismiss(VISIBILITY_TOAST);
    };
  }, [queryClient]);
  const failedSkills = skills.filter((s) => visibilityFailed[s.name] !== undefined).map((s) => s.name);
  const failedNames = failedSkills.join("\n");
  const visibilityFailure = failedSkills.map((name) => `${name}: ${visibilityFailed[name]}`).join("; ");
  React.useEffect(() => {
    if (!visibilityFailure) {
      toast.dismiss(VISIBILITY_TOAST);
      return;
    }
    const failed = {
      queryKey: queryKeys.skillVisibilityAll(),
      predicate: (query: Query) => failedNames.split("\n").includes(String(query.queryKey[1])),
    };
    retryToast(VISIBILITY_TOAST, visibilityFailure, async () => {
      await queryClient.cancelQueries(failed);
      await queryClient.refetchQueries(failed);
    });
  }, [visibilityFailure, failedNames, queryClient]);
  const canToggleVisibility = (skillName: string, on: boolean) =>
    on ? !!visibilityRead[skillName]?.seen : !!visibilityRead[skillName]?.fresh && skillsFresh;

  // Call stats: counts/last-used come back with api.skills(); selecting a skill fetches its
  // recent call details. missing = skills invoked by name that do not exist (wanted but absent).
  const detailSkill = selected?.path === null ? selected.skill : null;
  const usageQuery = useQuery({
    queryKey: queryKeys.skillUsage(detailSkill ?? "", 20),
    queryFn: () => api.skillUsage(detailSkill ?? "", 20),
    enabled: detailSkill !== null,
  });
  const usageCalls = usageQuery.data ?? [];
  const usageLoading = detailSkill !== null && usageQuery.isPending;

  const openFile = selected?.path != null ? { skill: selected.skill, path: selected.path } : null;
  const fileQuery = useQuery({
    queryKey: queryKeys.readSkillFile(openFile?.skill ?? "", openFile?.path ?? ""),
    queryFn: () => api.readSkillFile(openFile?.skill ?? "", openFile?.path ?? ""),
    enabled: openFile !== null,
    gcTime: 0,
  });

  const reload = () => {
    void refreshQueries(queryClient, { queryKey: queryKeys.skills() });
    void refreshQueries(queryClient, { queryKey: queryKeys.missingSkills() });
    void refreshQueries(queryClient, { queryKey: queryKeys.skillVisibilityAll() });
  };

  // ── Upload a .zip skill ───────────────────────────────────────────────────
  const upload = useMutation({
    mutationFn: async (file: File) => {
      try {
        return await api.uploadSkill(file, false);
      } catch (e) {
        const msg = (e as Error).message;
        // offer overwrite when the skill already exists
        if (!msg.includes("already exists")) throw e;
        if (!window.confirm(`${msg}\n\n${t("Overwrite the skill with the same name?")}`)) return null;
        return api.uploadSkill(file, true);
      }
    },
    onSuccess: (r) => {
      if (!r) return;
      toast.success(t("Skill installed: {name} ({count} files)", { name: r.name, count: r.files }));
      reload();
    },
    onError: (e) => toast.error(t("Upload failed: {error}", { error: e.message })),
    gcTime: 0,
    onSettled: () => {
      upload.reset();
    },
  });
  function onUploadPick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = ""; // reset so picking the same file again re-fires
    if (f) upload.mutate(f);
  }

  React.useEffect(() => {
    if (creating) {
      // Small timeout so the element is actually in the DOM before focusing
      setTimeout(() => inlineRef.current?.focus(), 20);
    }
  }, [creating]);

  // Sync detail-panel MCP state when the selected skill changes.
  React.useEffect(() => {
    if (!selected || selected.path !== null) return;
    const sk = skills.find((s) => s.name === selected.skill);
    dispatch({ type: "detailMcpsSet", mcps: sk?.mcps ?? [] });
  }, [selected, skills]);

  const [fileLoadedFor, setFileLoadedFor] = React.useState<Selected | null>(null);
  const fileLoading = openFile !== null && fileLoadedFor !== selected;
  const selectedAt = React.useRef(0);
  React.useEffect(() => {
    if (!selected || selected.path === null) {
      dispatch({ type: "fileCleared" });
      return;
    }
    selectedAt.current = Date.now();
    void refreshQueries(queryClient, {
      queryKey: queryKeys.readSkillFile(selected.skill, selected.path),
      exact: true,
    });
  }, [selected, queryClient]);
  React.useEffect(() => {
    if (!selected || selected.path === null || fileQuery.data === undefined) return;
    if (fileLoadedFor === selected || fileQuery.dataUpdatedAt < selectedAt.current) return;
    setFileLoadedFor(selected);
    dispatch({ type: "fileLoaded", content: fileQuery.data });
  }, [selected, fileQuery.data, fileQuery.dataUpdatedAt, fileLoadedFor]);

  // ── Inline create ─────────────────────────────────────────────────────────
  function startCreate(skill: string, inDir: string, kind: "file" | "dir") {
    cancelRef.current = false;
    dispatch({ type: "inlineCreateStarted", skill, inDir, kind });
  }

  // Use a ref snapshot so commitCreate reads the latest creating value
  // without depending on potentially stale closure state.
  const creatingRef = React.useRef<Creating>(null);
  React.useEffect(() => {
    creatingRef.current = creating;
  }, [creating]);
  const newEntryRef = React.useRef("");
  React.useEffect(() => {
    newEntryRef.current = newEntryName;
  }, [newEntryName]);

  async function commitCreate() {
    if (cancelRef.current) {
      cancelRef.current = false;
      return;
    }
    const c = creatingRef.current;
    const name = newEntryRef.current.trim();
    dispatch({ type: "inlineCreateEnded" });
    if (!c || !name) return;

    const fullPath = c.inDir ? `${c.inDir}/${name}` : name;
    try {
      if (c.kind === "dir") {
        await api.createSkillDir(c.skill, fullPath);
        toast.success(t("Folder created: {path}", { path: fullPath }));
        dispatch({ type: "pathExpanded", skill: c.skill, dirPath: fullPath });
      } else {
        await api.writeSkillFile(c.skill, fullPath, "");
        toast.success(t("File created: {path}", { path: fullPath }));
        dispatch({ type: "selected", selected: { skill: c.skill, path: fullPath } });
        dispatch({ type: "pathExpanded", skill: c.skill, dirPath: c.inDir });
      }
      reload();
    } catch (e) {
      toast.error(t("Create failed: {error}", { error: (e as Error).message }));
    }
  }

  function cancelCreate() {
    cancelRef.current = true;
    dispatch({ type: "inlineCreateEnded" });
  }

  const deletion = useMutation({
    mutationFn: async (p: NonNullable<PendingDelete>) => {
      if (p.kind === "skill") await api.deleteSkill(p.skill);
      else await api.deleteSkillPath(p.skill, p.path);
    },
    onSuccess: (_, p) => {
      if (p.kind === "skill") {
        toast.success(t("Skill deleted: {name}", { name: p.skill }));
        // Deselects only when the deleted skill is the one open.
        dispatch({ type: "skillDeleted", skill: p.skill });
      } else {
        toast.success(t("Deleted: {path}", { path: p.path }));
        // Deselects only when the deleted file is the one open.
        dispatch({ type: "pathDeleted", skill: p.skill, path: p.path });
      }
      reload();
    },
    onError: (e) => toast.error(t("Delete failed: {error}", { error: e.message })),
    onSettled: () => dispatch({ type: "pendingDeleteChanged", pendingDelete: null }),
  });

  function runPendingDelete() {
    if (pendingDelete && skillsRead.seen) deletion.mutate(pendingDelete);
  }

  const fileSave = useMutation({
    mutationFn: (f: { skill: string; path: string; content: string }) => api.writeSkillFile(f.skill, f.path, f.content),
    onSuccess: (_, f) => {
      void writeQueryData(queryClient, queryKeys.readSkillFile(f.skill, f.path), f.content);
      toast.success(t("Saved"));
      dispatch({ type: "fileSaved" });
    },
    onError: (e) => toast.error(t("Save failed: {error}", { error: e.message })),
  });

  function saveFile() {
    if (!selected || selected.path === null || fileLoadedFor !== selected) return;
    fileSave.mutate({ skill: selected.skill, path: selected.path, content: fileContent });
  }

  async function toggleSkillMcp(skillName: string, mcpName: string, mcpOn: boolean) {
    if (!skillsFresh) return;
    const next = mcpOn ? [...detailMcps, mcpName] : detailMcps.filter((n) => n !== mcpName);
    dispatch({ type: "detailMcpsSet", mcps: next });
    try {
      await api.updateSkillMeta(skillName, { mcps: next });
      toast.success(mcpOn ? t('Linked "{name}"', { name: mcpName }) : t('Unlinked "{name}"', { name: mcpName }));
      reload();
    } catch (e) {
      // roll back on error
      dispatch({ type: "detailMcpsSet", mcps: detailMcps });
      toast.error(t("Operation failed: {error}", { error: (e as Error).message }));
    }
  }

  async function toggleVisibility(skillName: string, agentId: string, agentName: string) {
    const on = (visibility[skillName] ?? []).includes(agentId);
    if (!canToggleVisibility(skillName, on)) return;
    try {
      await api.toggleSkillVisibility(agentId, skillName, !on);
      toast.success(
        on
          ? t('Revoked visibility to "{name}"', { name: agentName })
          : t('Granted visibility to "{name}"', { name: agentName }),
      );
      void refreshQueries(queryClient, { queryKey: queryKeys.skillVisibility(skillName), exact: true });
    } catch (e) {
      toast.error(t("Operation failed: {error}", { error: (e as Error).message }));
    }
  }

  const skillCreate = useMutation({
    mutationFn: async ({
      skill,
      visibility,
    }: {
      skill: Parameters<typeof api.createSkill>[0];
      visibility: string[];
    }) => {
      await api.createSkill(skill);
      // apply initial visibility (fire-and-forget per agent; best-effort)
      await Promise.all(visibility.map((id) => api.toggleSkillVisibility(id, skill.name, true)));
    },
    onSuccess: () => {
      toast.success(t("Skill created"));
      dispatch({ type: "newSkillCreated" });
      reload();
    },
    onError: (e) => toast.error(t("Create failed: {error}", { error: e.message })),
  });

  function createNewSkill() {
    if (!newName.trim()) {
      toast.error(t("Please fill in the name"));
      return;
    }
    if (!newDesc.trim()) {
      toast.error(t("description is required"));
      return;
    }
    skillCreate.mutate({
      skill: {
        name: newName.trim(),
        description: newDesc.trim(),
        license: newLicense.trim() || undefined,
        compatibility: newCompat.trim() || undefined,
        mcps: newMcps.length ? newMcps : undefined,
        instructions: newInst.trim() || undefined,
      },
      visibility: newVisibility,
    });
  }

  // ── Inline input JSX helper (NOT a React component — avoids remount on re-render) ──
  // Defined as a plain function returning JSX so React never sees a new component type.
  function inlineInputJSX(indent: number) {
    return (
      <div key="__inline_create__" className="flex items-center gap-1.5 py-0.5 pr-2" style={{ paddingLeft: indent }}>
        {creating?.kind === "dir" ? (
          <FolderIcon className="size-3.5 shrink-0 text-primary" />
        ) : (
          <FileTextIcon className="size-3.5 shrink-0 text-muted-foreground" />
        )}
        <Input
          ref={inlineRef}
          className="h-7 flex-1 rounded-md bg-card px-1.5 py-0 font-mono text-[12.5px] dark:bg-card"
          placeholder={creating?.kind === "dir" ? "folder-name" : "filename.py"}
          value={newEntryName}
          onChange={(e) => dispatch({ type: "inlineCreateNameChanged", name: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              cancelRef.current = false;
              void commitCreate();
            }
            if (e.key === "Escape") cancelCreate();
          }}
          onBlur={() => {
            void commitCreate();
          }}
        />
      </div>
    );
  }

  // ── Recursive tree renderer ───────────────────────────────────────────────
  function renderTree(nodes: TreeNode[], skill: string, depth: number): React.ReactNode {
    // depth+1: the skill root sits at 10px; its children indent one step
    // further in so the tree reads as nested under the skill folder.
    const baseIndent = 10 + (depth + 1) * 14;
    return nodes.map((node) => {
      if (node.type === "dir") {
        const key = `${skill}:${node.path}`;
        const open = expanded.has(key);
        return (
          <div key={node.path}>
            <div
              role="treeitem"
              aria-expanded={open}
              tabIndex={0}
              className="group relative flex min-h-8 cursor-pointer select-none items-center gap-1.5 rounded-lg pr-1 font-mono text-[12.5px] text-muted-foreground hover:bg-muted hover:text-foreground"
              style={{ paddingLeft: baseIndent }}
              onClick={() => dispatch({ type: "nodeToggled", key })}
              onKeyDown={(e) => {
                if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
                e.preventDefault();
                dispatch({ type: "nodeToggled", key });
              }}
            >
              <ChevronRightIcon className={cn("size-3 shrink-0 transition-transform", open && "rotate-90")} />
              {open ? (
                <FolderOpenIcon className="size-3.5 shrink-0 text-primary" />
              ) : (
                <FolderIcon className="size-3.5 shrink-0 text-primary" />
              )}
              <span className="min-w-0 flex-1 truncate" title={node.path}>
                {node.name}
              </span>
              {/* Absolute so a long name can never push the actions out of view */}
              <span className={cn(TREE_ACTIONS_CLASS, "bg-muted")}>
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-6"
                  title={t("New file")}
                  onClick={(e) => {
                    e.stopPropagation();
                    startCreate(skill, node.path, "file");
                  }}
                >
                  <FilePlusIcon className="size-3.5 text-muted-foreground" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-6"
                  title={t("New folder")}
                  onClick={(e) => {
                    e.stopPropagation();
                    startCreate(skill, node.path, "dir");
                  }}
                >
                  <FolderPlusIcon className="size-3.5 text-muted-foreground" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-6"
                  title={t("Delete folder")}
                  onClick={(e) => {
                    e.stopPropagation();
                    dispatch({ type: "pendingDeleteChanged", pendingDelete: { kind: "dir", skill, path: node.path } });
                  }}
                >
                  <Trash2Icon className="size-3.5 text-destructive" />
                </Button>
              </span>
            </div>
            {open && (
              <>
                {renderTree(node.children, skill, depth + 1)}
                {creating?.skill === skill && creating.inDir === node.path && inlineInputJSX(baseIndent + 14)}
              </>
            )}
          </div>
        );
      }

      // file node
      const isSelected = selected?.skill === skill && selected.path === node.path;
      return (
        <div
          key={node.path}
          role="treeitem"
          aria-selected={isSelected}
          tabIndex={0}
          className={cn(
            "group relative flex min-h-8 cursor-pointer select-none items-center gap-1.5 rounded-lg pr-1 font-mono text-[12.5px]",
            isSelected
              ? "bg-primary/12 text-foreground shadow-[inset_3px_0_0_var(--primary)]"
              : "text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
          style={{ paddingLeft: baseIndent + 18 }}
          onClick={() => dispatch({ type: "selected", selected: { skill, path: node.path } })}
          onKeyDown={(e) => {
            if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
            e.preventDefault();
            dispatch({ type: "selected", selected: { skill, path: node.path } });
          }}
        >
          <FileTextIcon className="size-3.5 shrink-0" />
          <span className="min-w-0 flex-1 truncate" title={node.path}>
            {node.name}
          </span>
          <span className={cn(TREE_ACTIONS_CLASS, isSelected ? "bg-card" : "bg-muted")}>
            <Button
              size="icon"
              variant="ghost"
              className="size-6"
              title={t("Delete file")}
              onClick={(e) => {
                e.stopPropagation();
                dispatch({ type: "pendingDeleteChanged", pendingDelete: { kind: "file", skill, path: node.path } });
              }}
            >
              <Trash2Icon className="size-3.5 text-destructive" />
            </Button>
          </span>
        </div>
      );
    });
  }

  const selectedSkill = selected ? (skills.find((s) => s.name === selected.skill) ?? null) : null;
  const selectedVisible = selectedSkill ? (visibility[selectedSkill.name] ?? []) : [];

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 md:gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3.5">
        <div className="min-w-0">
          <PageTitle>{t("Skill")}</PageTitle>
          <p className="mt-2 max-w-3xl text-[14.5px] text-muted-foreground">
            {t("Skill library · agentskills.io spec · visibility granted per agent.")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Gap list: skills agents invoke by name but missing from the library — direct evidence of what to add. */}
          {missing.length > 0 && (
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" className={HEADER_BUTTON_CLASS}>
                  <TriangleAlertIcon className="size-4 text-amber-500" />
                  {t("{count} missed calls", { count: missing.length })}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-[min(22rem,calc(100vw-2rem))] p-3">
                <p className="mb-2 px-1 text-[12.5px] text-muted-foreground">
                  {t("Skills agents invoke by name that do not exist in the library. Sorted by invocation count.")}
                </p>
                <div className="space-y-0.5">
                  {missing.map((m) => (
                    <div key={m.skill} className="flex items-center gap-2.5 rounded-[10px] px-2 py-2 hover:bg-muted">
                      <SparklesIcon className="size-4 shrink-0 text-primary" />
                      <div className="min-w-0 flex-1">
                        <code className="block truncate font-mono font-semibold text-[13px]" title={m.skill}>
                          {m.skill}
                        </code>
                        <small className="block text-[12px] text-muted-foreground">
                          {formatShortDateTime(m.last_used, { seconds: false, empty: t("Never called") })}
                        </small>
                      </div>
                      <span className="shrink-0 text-[12px] text-muted-foreground tabular-nums">
                        {t("{count} calls", { count: m.calls })}
                      </span>
                    </div>
                  ))}
                </div>
              </PopoverContent>
            </Popover>
          )}
          <input ref={uploadRef} type="file" accept=".zip,application/zip" className="hidden" onChange={onUploadPick} />
          <Button
            variant="outline"
            className={HEADER_BUTTON_CLASS}
            disabled={upload.isPending}
            onClick={() => uploadRef.current?.click()}
            title={t("Upload a .zip archive containing SKILL.md")}
          >
            <UploadIcon className="size-4" />
            {upload.isPending ? t("Uploading…") : t("Upload archive")}
          </Button>
          <Button
            className={cn(HEADER_BUTTON_CLASS, PRIMARY_SHADOW_CLASS)}
            onClick={() => dispatch({ type: "newSkillOpenChanged", open: true })}
          >
            <PlusIcon data-icon="inline-start" />
            {t("Create skill")}
          </Button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-[260px_minmax(0,1fr)] md:items-start">
        {/* ── left: the library tree ── */}
        <Card className="gap-0 overflow-hidden py-0">
          <div className="flex items-center gap-2 px-4 pt-3.5 pb-2">
            <SparklesIcon className="size-4 text-primary" />
            <h2 className="flex-1 font-bold text-[14.5px]">{t("Library")}</h2>
            <span className="text-[12.5px] text-muted-foreground tabular-nums">{skills.length}</span>
          </div>
          <div
            role="tree"
            aria-label={t("Library")}
            className="max-h-[50vh] overflow-y-auto px-2 pb-1 scrollbar-thin md:max-h-[calc(100vh-21rem)]"
          >
            {skills.map((s) => {
              const isOpen = expanded.has(s.name);
              const tree = buildTree(s.files);
              const isSkillSelected = selected?.skill === s.name && selected.path === null;
              return (
                <div key={s.name}>
                  {/* skill root node */}
                  <div
                    role="treeitem"
                    aria-expanded={isOpen}
                    aria-selected={isSkillSelected}
                    tabIndex={0}
                    className={cn(
                      "group relative flex min-h-10 cursor-pointer select-none items-center gap-2 rounded-[10px] px-2.5 text-[14px] transition-colors",
                      isSkillSelected ? "bg-primary/12 shadow-[inset_3px_0_0_var(--primary)]" : "hover:bg-muted",
                    )}
                    onClick={() => {
                      dispatch({ type: "nodeToggled", key: s.name });
                      dispatch({ type: "selected", selected: { skill: s.name, path: null } });
                    }}
                    onKeyDown={(e) => {
                      if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
                      e.preventDefault();
                      dispatch({ type: "nodeToggled", key: s.name });
                      dispatch({ type: "selected", selected: { skill: s.name, path: null } });
                    }}
                  >
                    {isOpen ? (
                      <FolderOpenIcon className="size-4 shrink-0 text-primary" />
                    ) : (
                      <FolderIcon className="size-4 shrink-0 text-primary" />
                    )}
                    <span className="min-w-0 flex-1 truncate font-mono text-[13px]" title={s.name}>
                      {s.name}
                    </span>
                    <span
                      className="shrink-0 text-[12px] text-muted-foreground tabular-nums"
                      title={t("Called {count} times · last {time}", {
                        count: s.calls,
                        time: formatShortDateTime(s.last_used, { seconds: false, empty: t("Never called") }),
                      })}
                    >
                      {s.calls}
                    </span>
                    <span className={cn(TREE_ACTIONS_CLASS, isSkillSelected ? "bg-card" : "bg-muted")}>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-6"
                        title={t("New file")}
                        onClick={(e) => {
                          e.stopPropagation();
                          startCreate(s.name, "", "file");
                        }}
                      >
                        <FilePlusIcon className="size-3.5 text-muted-foreground" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-6"
                        title={t("New folder")}
                        onClick={(e) => {
                          e.stopPropagation();
                          startCreate(s.name, "", "dir");
                        }}
                      >
                        <FolderPlusIcon className="size-3.5 text-muted-foreground" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-6"
                        title={t("Delete skill")}
                        onClick={(e) => {
                          e.stopPropagation();
                          dispatch({ type: "pendingDeleteChanged", pendingDelete: { kind: "skill", skill: s.name } });
                        }}
                      >
                        <Trash2Icon className="size-3.5 text-destructive" />
                      </Button>
                    </span>
                  </div>

                  {/* expanded: recursive file tree */}
                  {isOpen && (
                    <div className="pb-1">
                      {renderTree(tree, s.name, 0)}
                      {creating?.skill === s.name && creating.inDir === "" && inlineInputJSX(24)}
                    </div>
                  )}
                </div>
              );
            })}

            {!skillsQuery.data ? (
              <div className="p-2">{readPending(skillsQuery)}</div>
            ) : (
              skills.length === 0 && (
                <p className="p-2 text-[12.5px] text-muted-foreground">
                  {t('No skills yet — click "Create" to get started')}
                </p>
              )
            )}
          </div>
          <div className="mx-2 mt-1 border-t py-2">
            <button
              type="button"
              aria-current={!selected}
              onClick={() => dispatch({ type: "selected", selected: null })}
              className={cn(
                "flex min-h-10 w-full items-center gap-2.5 rounded-[10px] px-2.5 text-left text-[14px] transition-colors",
                !selected ? "bg-primary/12 shadow-[inset_3px_0_0_var(--primary)]" : "hover:bg-muted",
              )}
            >
              <LayoutDashboardIcon className="size-4 text-primary" />
              {t("Skill library overview")}
            </button>
          </div>
        </Card>

        {/* ── right panel ── */}
        <Card className="min-h-[26rem] min-w-0 gap-0 p-5">
          {!selected && !skillsQuery.data && readPending(skillsQuery)}
          {!selected && skillsQuery.data && (
            <SkillsOverview
              skills={skills}
              missing={missing}
              onSelect={(name) => dispatch({ type: "selected", selected: { skill: name, path: null } })}
            />
          )}

          {selected && selected.path === null && selectedSkill && (
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="flex min-w-0 flex-1 items-center gap-2 font-bold text-[15px]">
                  <SparklesIcon className="size-4 shrink-0 text-primary" />
                  <span className="truncate font-mono">{selectedSkill.name}</span>
                </h2>
                {selectedSkill.files.includes("SKILL.md") && (
                  <Button
                    variant="outline"
                    className={SMALL_BUTTON_CLASS}
                    onClick={() =>
                      dispatch({ type: "selected", selected: { skill: selectedSkill.name, path: "SKILL.md" } })
                    }
                  >
                    <PencilIcon className="size-3.5" />
                    {t("Edit SKILL.md")}
                  </Button>
                )}
                <Button
                  variant="outline"
                  className={cn(SMALL_BUTTON_CLASS, "hover:text-destructive")}
                  onClick={() =>
                    dispatch({
                      type: "pendingDeleteChanged",
                      pendingDelete: { kind: "skill", skill: selectedSkill.name },
                    })
                  }
                >
                  <Trash2Icon className="size-3.5" />
                  {t("Delete")}
                </Button>
              </div>
              {selectedSkill.description && (
                <p className="mt-2 text-[13.5px] text-muted-foreground">{selectedSkill.description}</p>
              )}

              <dl className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] gap-x-3.5 gap-y-2.5 py-4 text-[13.5px]">
                <dt className="text-muted-foreground">license</dt>
                <dd className="min-w-0 break-words">{selectedSkill.license || "—"}</dd>
                <dt className="text-muted-foreground">compatibility</dt>
                <dd className="min-w-0 break-words">{selectedSkill.compatibility || "—"}</dd>
                <dt className="text-muted-foreground">{t("Calls")}</dt>
                <dd className="tabular-nums">{selectedSkill.calls}</dd>
                <dt className="text-muted-foreground">{t("Tasks covered")}</dt>
                <dd className="tabular-nums">{selectedSkill.tasks}</dd>
                <dt className="text-muted-foreground">{t("Last called")}</dt>
                <dd className="tabular-nums">
                  {formatShortDateTime(selectedSkill.last_used, { seconds: false, empty: t("Never called") })}
                </dd>
                <dt className="text-muted-foreground">{t("Called by:")}</dt>
                <dd className="flex min-w-0 flex-wrap gap-1">
                  {selectedSkill.usage_agents.length > 0
                    ? selectedSkill.usage_agents.map((k) => (
                        <span key={k} className="rounded-md bg-muted px-2 py-0.5 font-mono text-[12px]">
                          {k}
                        </span>
                      ))
                    : "—"}
                </dd>
              </dl>

              <Block title={t("Linked MCP")} hint={t("(tools are disclosed/unlocked only when the skill loads)")}>
                {!mcpQuery.data ? (
                  readPending(mcpQuery)
                ) : mcpOptions.length === 0 ? (
                  <p className="text-[13px] text-muted-foreground">
                    {t('No MCP servers yet; add one on the "MCP" page.')}
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {mcpOptions.map((m) => {
                      const on = detailMcps.includes(m.name);
                      return (
                        <ChipToggle
                          key={m.id}
                          on={on}
                          disabled={!skillsFresh}
                          onClick={() => toggleSkillMcp(selectedSkill.name, m.name, !on)}
                        >
                          {m.name}
                        </ChipToggle>
                      );
                    })}
                  </div>
                )}
              </Block>

              <Block title={t("Visibility (granted per agent)")}>
                {!agentsQuery.data && readPending(agentsQuery)}
                {agentsQuery.data && agents.length === 0 && (
                  <span className="text-[13px] text-muted-foreground">{t("(no agents)")}</span>
                )}
                {agents.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {agents.map((a) => {
                      const on = selectedVisible.includes(a.id);
                      return (
                        <ChipToggle
                          key={a.key}
                          on={on}
                          disabled={!canToggleVisibility(selectedSkill.name, on)}
                          onClick={() => toggleVisibility(selectedSkill.name, a.id, a.name)}
                        >
                          {a.name}
                        </ChipToggle>
                      );
                    })}
                  </div>
                )}
              </Block>

              <Block
                title={usageCalls.length > 0 ? t("Last {count} calls", { count: usageCalls.length }) : t("Call stats")}
              >
                {usageLoading ? (
                  <p className="text-[13px] text-muted-foreground">{t("Loading call details…")}</p>
                ) : usageCalls.length > 0 ? (
                  <div className="max-h-64 overflow-y-auto rounded-xl ring-1 ring-border">
                    {usageCalls.map((c, i) => (
                      <div
                        key={`${c.ts}-${i}`}
                        className="flex items-center gap-2.5 border-b px-3 py-2 text-[13px] last:border-b-0"
                      >
                        <span className="text-muted-foreground tabular-nums">
                          {formatShortDateTime(c.ts, { seconds: false, empty: t("Never called") })}
                        </span>
                        <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-[12px]">
                          {c.agent_key || "—"}
                        </span>
                        <span className="ml-auto text-muted-foreground">
                          {c.task_id > 0 ? t("Task #{id}", { id: c.task_id }) : c.session_id ? t("Chat session") : "—"}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : usageQuery.isError ? (
                  <ReadErrorNotice error={usageQuery.error} onRetry={() => void usageQuery.refetch()} />
                ) : (
                  <p className="text-[13px] text-muted-foreground">{t("No call records yet.")}</p>
                )}
              </Block>
            </div>
          )}

          {selected && selected.path !== null && (
            <div className="flex h-full min-h-[60vh] flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
                <FileTextIcon className="size-4 text-primary" />
                <button
                  type="button"
                  className="font-mono font-semibold text-foreground hover:underline"
                  onClick={() => dispatch({ type: "selected", selected: { skill: selected.skill, path: null } })}
                >
                  {selected.skill}
                </button>
                <span>/</span>
                <span className="min-w-0 truncate font-mono">{selected.path}</span>
                <Button
                  className={cn(SMALL_BUTTON_CLASS, "ml-auto")}
                  onClick={saveFile}
                  disabled={!dirty || fileLoading || fileSave.isPending}
                >
                  <SaveIcon className="size-3.5" />
                  {fileSave.isPending ? t("Saving…") : t("Save")}
                </Button>
              </div>
              {fileLoading ? (
                readPending(fileQuery)
              ) : (
                <Textarea
                  aria-label={selected.path}
                  className="min-h-[50vh] flex-1 resize-none rounded-xl border-0 bg-sidebar p-3.5 font-mono text-[12.5px] text-[#E3E8F1] leading-relaxed caret-primary focus-visible:ring-2 focus-visible:ring-primary/60 dark:bg-sidebar"
                  value={fileContent}
                  onChange={(e) => dispatch({ type: "fileEdited", content: e.target.value })}
                />
              )}
            </div>
          )}
        </Card>
      </div>

      {/* ── delete confirmation ── */}
      <AlertDialog
        open={!!pendingDelete}
        onOpenChange={(o) => {
          if (!o) dispatch({ type: "pendingDeleteChanged", pendingDelete: null });
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingDelete?.kind === "skill" && t('Delete skill "{name}"?', { name: pendingDelete.skill })}
              {pendingDelete?.kind === "dir" && t('Delete folder "{path}"?', { path: pendingDelete.path })}
              {pendingDelete?.kind === "file" && t('Delete file "{path}"?', { path: pendingDelete.path })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDelete?.kind === "skill"
                ? t(
                    "This deletes all of the skill's files, MCP links and visibility config. This action cannot be undone.",
                  )
                : pendingDelete?.kind === "dir"
                  ? t("This also deletes all files under the folder. This action cannot be undone.")
                  : t("This action cannot be undone.")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletion.isPending}>{t("Cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={deletion.isPending || !skillsRead.seen}
              onClick={(e) => {
                e.preventDefault();
                runPendingDelete();
              }}
            >
              {deletion.isPending ? t("Deleting…") : t("Delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── create skill drawer ── */}
      <Sheet open={newOpen} onOpenChange={(open) => dispatch({ type: "newSkillOpenChanged", open })}>
        <SheetContent className="w-full! max-w-none! gap-0 bg-background p-0 sm:w-[780px]! sm:max-w-[780px]!">
          <SheetHeader className="flex-row items-center gap-3 border-b bg-card px-5 py-4 pr-12">
            <span
              aria-hidden
              className="grid size-10 flex-none place-items-center rounded-xl bg-sidebar text-primary dark:ring-1 dark:ring-white/10"
            >
              <PlusIcon className="size-[18px]" />
            </span>
            <div className="min-w-0">
              <SheetTitle className="text-[19px]">{t("Create skill")}</SheetTitle>
              <SheetDescription className="text-[13px]">
                {t("Skill library · agentskills.io spec · visibility granted per agent.")}
              </SheetDescription>
            </div>
          </SheetHeader>
          <Tabs defaultValue="basic" className="flex min-h-0 flex-1 flex-col gap-0">
            <div className="shrink-0 overflow-x-auto border-b bg-card px-3">
              <TabsList variant="line" className={cn(LINE_TABS_LIST_CLASS, "min-w-max border-b-0")}>
                <TabsTrigger value="basic" className={LINE_TAB_CLASS}>
                  {t("Basics")}
                </TabsTrigger>
                <TabsTrigger value="mcp" className={LINE_TAB_CLASS}>
                  {t("Linked MCP")}
                  <TabCount value={newMcps.length > 0 ? newMcps.length : null} />
                </TabsTrigger>
                <TabsTrigger value="visibility" className={LINE_TAB_CLASS}>
                  {t("Visibility")}
                  <TabCount value={newVisibility.length > 0 ? newVisibility.length : null} />
                </TabsTrigger>
              </TabsList>
            </div>

            {/* basics */}
            <TabsContent value="basic" className="mt-0 flex min-h-0 flex-1 flex-col overflow-y-auto px-5">
              <FormSection title={t("Skill")}>
                <div className="grid gap-2">
                  <Label htmlFor="sk-name" className={FIELD_LABEL_CLASS}>
                    {t("Name")} <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="sk-name"
                    className={cn(FIELD_INPUT_CLASS, "font-mono")}
                    placeholder="sqli-deepdive"
                    value={newName}
                    onChange={(e) => dispatch({ type: "newSkillFieldChanged", patch: { name: e.target.value } })}
                  />
                  <p className="text-[12.5px] text-muted-foreground">
                    {t("Lowercase letters / digits / hyphens, 1–64 characters")}
                  </p>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="sk-desc" className={FIELD_LABEL_CLASS}>
                    {t("Description")} <span className="text-destructive">*</span>
                  </Label>
                  <Textarea
                    id="sk-desc"
                    rows={3}
                    className="resize-none rounded-[10px] bg-card dark:bg-card"
                    placeholder={t("What this skill does and when to use it.")}
                    value={newDesc}
                    onChange={(e) => dispatch({ type: "newSkillFieldChanged", patch: { desc: e.target.value } })}
                  />
                </div>
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <div className="grid gap-2">
                    <Label htmlFor="sk-license" className={FIELD_LABEL_CLASS}>
                      license
                    </Label>
                    <Input
                      id="sk-license"
                      className={FIELD_INPUT_CLASS}
                      placeholder={t("MIT / Proprietary")}
                      value={newLicense}
                      onChange={(e) => dispatch({ type: "newSkillFieldChanged", patch: { license: e.target.value } })}
                    />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="sk-compatibility" className={FIELD_LABEL_CLASS}>
                      compatibility
                    </Label>
                    <Input
                      id="sk-compatibility"
                      className={FIELD_INPUT_CLASS}
                      placeholder={t("Requires sqlmap, python3")}
                      value={newCompat}
                      onChange={(e) => dispatch({ type: "newSkillFieldChanged", patch: { compat: e.target.value } })}
                    />
                  </div>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="sk-inst" className={FIELD_LABEL_CLASS}>
                    {t("Body")}
                    <span className="font-normal text-[12px] text-muted-foreground">
                      {t("(skeleton generated automatically when empty)")}
                    </span>
                  </Label>
                  <Textarea
                    id="sk-inst"
                    className="min-h-48 resize-y rounded-[10px] bg-card font-mono text-[13px] leading-relaxed dark:bg-card"
                    placeholder={t(
                      "## How to run\n\n1. Probe for errors first\n2. Distinguish blind injection types\n\nScripts go in the scripts/ directory.",
                    )}
                    value={newInst}
                    onChange={(e) => dispatch({ type: "newSkillFieldChanged", patch: { inst: e.target.value } })}
                  />
                </div>
              </FormSection>
            </TabsContent>

            {/* linked MCP */}
            <TabsContent value="mcp" className="mt-0 min-h-0 flex-1 overflow-y-auto px-5">
              <FormSection
                title={t("Linked MCP")}
                hint={t("The selected MCP's tools are disclosed and unlocked only when the skill loads.")}
              >
                {!mcpQuery.data ? (
                  readPending(mcpQuery)
                ) : mcpOptions.length === 0 ? (
                  <p className="text-[13px] text-muted-foreground">
                    {t('No MCP servers yet; add one on the "MCP" page.')}
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {mcpOptions.map((m) => {
                      const on = newMcps.includes(m.name);
                      return (
                        <ChipToggle
                          key={m.id}
                          on={on}
                          onClick={() => dispatch({ type: "newSkillMcpToggled", name: m.name, on: !on })}
                        >
                          {m.name}
                        </ChipToggle>
                      );
                    })}
                  </div>
                )}
              </FormSection>
            </TabsContent>

            {/* visibility */}
            <TabsContent value="visibility" className="mt-0 min-h-0 flex-1 overflow-y-auto px-5">
              <FormSection
                title={t("Visibility")}
                hint={t("The selected agents will see this skill once it is created.")}
              >
                {!agentsQuery.data ? (
                  readPending(agentsQuery)
                ) : agents.length === 0 ? (
                  <p className="text-[13px] text-muted-foreground">{t("(no agents)")}</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {agents.map((a) => {
                      const on = newVisibility.includes(a.id);
                      return (
                        <ChipToggle
                          key={a.key}
                          on={on}
                          onClick={() => dispatch({ type: "newSkillAgentToggled", id: a.id, on: !on })}
                        >
                          {a.name}
                        </ChipToggle>
                      );
                    })}
                  </div>
                )}
              </FormSection>
            </TabsContent>
          </Tabs>

          <div className="flex shrink-0 items-center justify-end gap-2 border-t bg-card px-5 py-3.5">
            <Button
              variant="outline"
              className={HEADER_BUTTON_CLASS}
              onClick={() => dispatch({ type: "newSkillOpenChanged", open: false })}
            >
              {t("Cancel")}
            </Button>
            <Button
              className={cn(HEADER_BUTTON_CLASS, PRIMARY_SHADOW_CLASS)}
              onClick={createNewSkill}
              disabled={skillCreate.isPending}
            >
              {skillCreate.isPending ? t("Creating…") : t("Create")}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
