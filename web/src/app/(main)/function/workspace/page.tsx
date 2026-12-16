"use client";

import * as React from "react";

import {
  AlertCircleIcon,
  DownloadIcon,
  EyeIcon,
  FileIcon,
  FolderIcon,
  FolderOpenIcon,
  FolderPlusIcon,
  Loader2Icon,
  PencilIcon,
  RefreshCwIcon,
  SaveIcon,
  Trash2Icon,
  UploadIcon,
} from "lucide-react";
import { toast } from "sonner";

import { CONSOLE_TABLE_CLASS, LINE_TAB_CLASS, LINE_TABS_LIST_CLASS, TABLE_SCROLL_CLASS } from "@/components/console-ui";
import { PageTitle } from "@/components/page-title";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useQueryState } from "@/hooks/use-query-state";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { formatBytes, formatShortDateTime } from "@/lib/format";
import type { WorkspaceEntry, WorkspaceFile } from "@/lib/types";
import { cn } from "@/lib/utils";

import {
  downloadFile,
  WorkspaceImagePreview,
  WorkspaceNoPreview,
  WorkspaceTailPreview,
  WorkspaceTextPreview,
} from "./_components/file-preview";
import { workspaceImageType, workspacePreviewKind } from "./_state/file-preview";
import {
  initialWorkspacePageState,
  type WorkspaceEditorMode,
  workspacePageReducer,
} from "./_state/workspace-page.reducer";

/**
 * What the file sheet shows: an image, the text preview and editor, the end of
 * a file over the server's read limit, or a download prompt.
 */
function sheetView(file: WorkspaceFile): "image" | "text" | "tail" | "none" {
  if (workspaceImageType(file.path)) return "image";
  if (file.too_large) return "tail";
  if (file.binary) return "none";
  return "text";
}

export default function WorkspacePage() {
  const [path, navigateTo] = useQueryState("path", "");
  const [state, dispatch] = React.useReducer(workspacePageReducer, path, (initialPath) => ({
    ...initialWorkspacePageState,
    path: initialPath,
  }));
  // Hide old rows immediately when browser navigation changes the URL.
  const directory = state.path === path ? state.directory : null;
  const entries = directory?.status === "ready" ? directory.entries : [];
  const loading = !directory || directory.status === "loading";
  const refresh = () => dispatch({ type: "refreshDirectory", path });
  const { editor: edit, mkdir } = state;
  const uploadRef = React.useRef<HTMLInputElement>(null);
  const pendingRead = React.useRef<AbortController | null>(null);

  React.useEffect(() => {
    dispatch({ type: "pathChanged", path });
    return () => pendingRead.current?.abort();
  }, [path]);

  React.useEffect(() => {
    if (directory?.status !== "loading") return;
    const controller = new AbortController();
    const { signal } = controller;
    api
      .workspaceList(path, signal)
      .then(({ entries }) => {
        if (!signal.aborted) dispatch({ type: "directoryLoaded", request: directory, entries });
      })
      .catch((err) => {
        if (!signal.aborted) dispatch({ type: "directoryFailed", request: directory, error: (err as Error).message });
      });
    return () => controller.abort();
  }, [directory, path]);

  const hasPendingChanges = Boolean(edit?.dirty || edit?.saving);
  React.useEffect(() => {
    if (!hasPendingChanges) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasPendingChanges]);

  const crumbs = React.useMemo(() => {
    const parts = path ? path.split("/") : [];
    const acc: { name: string; path: string }[] = [{ name: t("Workspace"), path: "" }];
    let cur = "";
    for (const part of parts) {
      cur = cur ? `${cur}/${part}` : part;
      acc.push({ name: part, path: cur });
    }
    return acc;
  }, [path]);

  const openFile = (e: WorkspaceEntry) => {
    pendingRead.current?.abort();
    // An image skips /workspace/read, which would read up to 2 MiB only to report it as binary.
    if (workspaceImageType(e.path)) {
      dispatch({ type: "fileOpened", file: { path: e.path, size: e.size, binary: true } });
      return;
    }
    const controller = new AbortController();
    pendingRead.current = controller;
    api
      .workspaceRead(e.path, controller.signal)
      .then((file) => {
        if (!controller.signal.aborted) dispatch({ type: "fileOpened", file });
      })
      .catch((err) => {
        if (!controller.signal.aborted)
          toast.error(t("Failed to open file: {error}", { error: (err as Error).message }));
      });
  };

  const closeEditor = () => {
    if (edit?.saving) {
      toast.info(t("Saving…"));
      return;
    }
    if (hasPendingChanges && !window.confirm(t("Discard unsaved changes?"))) return;
    dispatch({ type: "editorClosed" });
  };

  const saveFile = () => {
    if (!edit?.dirty || edit.saving) return;
    const snapshot = { content: edit.content };
    dispatch({ type: "saveStarted", snapshot });
    api
      .workspaceWrite(edit.file.path, snapshot.content)
      .then(() => {
        dispatch({ type: "saveSucceeded", snapshot });
        refresh();
      })
      .catch((err) => {
        toast.error(t("Save failed: {error}", { error: (err as Error).message }));
        dispatch({ type: "saveFailed", snapshot });
      });
  };

  const del = (e: WorkspaceEntry) => {
    const question = e.dir
      ? t('Confirm deleting directory "{name}"? (including everything inside)', { name: e.name })
      : t('Confirm deleting file "{name}"?', { name: e.name });
    if (!window.confirm(question)) return;
    api
      .workspaceDelete(e.path)
      .then(() => {
        toast.success(t("Deleted"));
        refresh();
      })
      .catch((err) => toast.error(t("Delete failed: {error}", { error: (err as Error).message })));
  };

  const doUpload = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    api
      .workspaceUpload(path, Array.from(files))
      .then((r) => {
        toast.success(t("Uploaded {count} files", { count: r.uploaded }));
        refresh();
      })
      .catch((err) => toast.error(t("Upload failed: {error}", { error: (err as Error).message })))
      .finally(() => {
        if (uploadRef.current) uploadRef.current.value = "";
      });
  };

  const doMkdir = () => {
    const name = mkdir.name.trim();
    if (!name) return;
    const target = path ? `${path}/${name}` : name;
    api
      .workspaceMkdir(target)
      .then(() => {
        toast.success(t("Directory created"));
        dispatch({ type: "directoryCreated", mkdir });
        refresh();
      })
      .catch((err) => toast.error(t("Create failed: {error}", { error: (err as Error).message })));
  };

  const view = edit && sheetView(edit.file);
  const syncStatus = edit?.dirty ? t("Unsaved changes") : t("In sync");
  const editName = edit ? (edit.file.path.split("/").pop() ?? edit.file.path) : "";
  const editDir = edit ? `/${edit.file.path.split("/").slice(0, -1).join("/")}` : "/";

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 md:gap-5">
      {/* Header */}
      <div className="min-w-0">
        <PageTitle>{t("Workspace")}</PageTitle>
        <p className="mt-2 max-w-3xl text-[14.5px] text-muted-foreground">{t("Files shared by people and agents.")}</p>
      </div>

      {/* On md+ the card is at most the screen height and the list scrolls inside it; below md the list
          scrolls up to 70% of the screen. */}
      <Card className="flex flex-col gap-0 overflow-hidden py-0 md:max-h-[calc(100vh-15rem)]">
        {/* Toolbar: breadcrumb, count, actions */}
        <div className="flex shrink-0 flex-wrap items-center gap-x-2.5 gap-y-2 border-b px-4 py-3">
          <nav aria-label={t("Workspace")} className="flex min-w-0 flex-wrap items-center gap-1 text-sm">
            {crumbs.map((c, i) => (
              <React.Fragment key={c.path}>
                {i > 0 && (
                  <span aria-hidden="true" className="text-muted-foreground">
                    /
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => navigateTo(c.path)}
                  aria-current={i === crumbs.length - 1 ? "location" : undefined}
                  className={cn(
                    "inline-flex min-h-9 max-w-[180px] items-center gap-1.5 rounded-lg px-2 font-semibold transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                    i === crumbs.length - 1 ? "text-foreground" : "text-muted-foreground",
                  )}
                >
                  {i === 0 && <FolderOpenIcon className="size-4 shrink-0 text-primary" aria-hidden="true" />}
                  <span className="truncate">{c.name}</span>
                </button>
              </React.Fragment>
            ))}
          </nav>
          {directory?.status === "ready" && (
            <span className="text-[13px] text-muted-foreground tabular-nums">
              {t("{count} items", { count: entries.length })}
            </span>
          )}
          <div className="ml-auto flex items-center gap-2">
            <Button
              variant="outline"
              className="h-9 rounded-[10px] px-3 font-semibold text-[13px]"
              onClick={() => dispatch({ type: "mkdirOpenChanged", open: true })}
            >
              <FolderPlusIcon /> {t("New folder")}
            </Button>
            <Button
              variant="outline"
              className="h-9 rounded-[10px] px-3 font-semibold text-[13px]"
              onClick={() => uploadRef.current?.click()}
            >
              <UploadIcon /> {t("Upload")}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="size-9 rounded-[10px] text-muted-foreground"
              onClick={refresh}
              title={t("Refresh")}
              aria-label={t("Refresh")}
            >
              <RefreshCwIcon className={cn("size-4", loading && "animate-spin")} />
            </Button>
            <input ref={uploadRef} type="file" multiple className="hidden" onChange={(e) => doUpload(e.target.files)} />
          </div>
        </div>

        {directory?.status === "failed" ? (
          <div className="grid place-items-center gap-2 px-4 py-12 text-center">
            <AlertCircleIcon className="size-7 text-red-500" aria-hidden="true" />
            <p role="alert" className="max-w-md text-sm">
              {t("Failed to read directory: {error}", { error: directory.error })}
            </p>
            <Button className="mt-1 h-9 rounded-[10px] px-3 text-[13px]" variant="outline" onClick={refresh}>
              {t("Retry")}
            </Button>
          </div>
        ) : entries.length === 0 ? (
          loading ? (
            <div className="py-14 text-center">
              <Loader2Icon className="mx-auto size-5 animate-spin text-muted-foreground" aria-label={t("Loading…")} />
            </div>
          ) : (
            <div className="grid place-items-center gap-1.5 px-4 py-12 text-center">
              <FolderOpenIcon className="mb-1 size-8 text-primary/70" aria-hidden="true" />
              <b className="font-bold text-[14px]">{t("This folder is empty")}</b>
              <span className="text-[13px] text-muted-foreground">{t("Upload files or create a folder.")}</span>
            </div>
          )
        ) : (
          <div className={cn(TABLE_SCROLL_CLASS, "max-md:max-h-[70vh]")}>
            <Table className={cn(CONSOLE_TABLE_CLASS, "min-w-[34rem] table-fixed")}>
              <TableHeader className="sticky top-0 z-10">
                <TableRow>
                  <TableHead>{t("Name")}</TableHead>
                  <TableHead className="w-28">{t("Size")}</TableHead>
                  <TableHead className="w-44">{t("Modified")}</TableHead>
                  <TableHead className="w-24">
                    <span className="sr-only">{t("Actions")}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.map((e) => (
                  <TableRow
                    key={e.path}
                    className={cn("cursor-pointer", edit?.file.path === e.path && "bg-primary/8!")}
                    onClick={() => (e.dir ? navigateTo(e.path) : openFile(e))}
                  >
                    <TableCell className="max-w-0">
                      {/* The click bubbles to the row; the button gives keyboard users the same action. */}
                      <button
                        type="button"
                        className="flex max-w-full items-center gap-2.5 rounded-md text-left font-semibold text-[13px] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                        title={e.name}
                      >
                        {e.dir ? (
                          <FolderIcon className="size-[17px] shrink-0 text-primary" aria-hidden="true" />
                        ) : (
                          <FileIcon className="size-[17px] shrink-0 text-primary" aria-hidden="true" />
                        )}
                        <span className="truncate">{e.name}</span>
                      </button>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-[13px] tabular-nums">
                      {e.dir ? <span className="text-muted-foreground">—</span> : formatBytes(e.size)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-[13px] text-muted-foreground tabular-nums">
                      {formatShortDateTime(e.mtime, { year: true, seconds: false })}
                    </TableCell>
                    <TableCell className="py-2!" onClick={(ev) => ev.stopPropagation()}>
                      <div className="flex items-center justify-end gap-0.5">
                        {!e.dir && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-9 rounded-[10px] text-muted-foreground hover:text-foreground"
                            title={t("Download")}
                            aria-label={t("Download")}
                            onClick={() => downloadFile(e.path)}
                          >
                            <DownloadIcon className="size-4" />
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-9 rounded-[10px] text-muted-foreground hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400"
                          title={t("Delete")}
                          aria-label={t("Delete")}
                          onClick={() => del(e)}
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
      </Card>

      {/* File view / edit */}
      <Sheet open={edit !== null} onOpenChange={(open) => !open && closeEditor()}>
        <SheetContent className="w-full! max-w-none! gap-0 p-0 sm:w-[46rem]! sm:max-w-[46rem]!">
          {edit && (
            <>
              <SheetHeader className="border-b px-5 py-4">
                <div className="flex min-w-0 items-center gap-3 pr-8">
                  <SheetIconTile icon={FileIcon} />
                  <div className="min-w-0">
                    <SheetTitle className="truncate font-bold text-[16px]" title={edit.file.path}>
                      {editName}
                    </SheetTitle>
                    <SheetDescription className="truncate text-[12.5px] tabular-nums">
                      {formatBytes(edit.file.size)} · <span className="font-mono">{editDir}</span>
                    </SheetDescription>
                  </div>
                </div>
              </SheetHeader>

              {view === "image" && (
                <WorkspaceImagePreview
                  key={edit.file.path}
                  path={edit.file.path}
                  size={edit.file.size}
                  type={workspaceImageType(edit.file.path) ?? ""}
                />
              )}
              {view === "tail" && (
                <WorkspaceTailPreview key={edit.file.path} path={edit.file.path} size={edit.file.size} />
              )}
              {view === "none" && (
                <WorkspaceNoPreview
                  path={edit.file.path}
                  message={t("Binary file; online preview/editing is not supported.")}
                />
              )}
              {view === "text" && (
                <>
                  <Tabs
                    value={edit.mode}
                    onValueChange={(mode) => dispatch({ type: "editorModeChanged", mode: mode as WorkspaceEditorMode })}
                    className="min-h-0 flex-1 gap-0"
                  >
                    <div className="px-3">
                      <TabsList variant="line" className={LINE_TABS_LIST_CLASS}>
                        <TabsTrigger value="preview" className={LINE_TAB_CLASS}>
                          <EyeIcon /> {t("Preview")}
                        </TabsTrigger>
                        <TabsTrigger value="edit" className={LINE_TAB_CLASS}>
                          <PencilIcon /> {t("Edit")}
                        </TabsTrigger>
                      </TabsList>
                    </div>
                    <TabsContent value="preview" className="flex min-h-0 flex-col">
                      <WorkspaceTextPreview content={edit.content} kind={workspacePreviewKind(edit.file.path)} />
                    </TabsContent>
                    <TabsContent value="edit" className="min-h-0 p-3">
                      <Textarea
                        value={edit.content}
                        onChange={(ev) => dispatch({ type: "editorContentChanged", content: ev.target.value })}
                        spellCheck={false}
                        aria-label={t("Edit")}
                        className="h-full min-h-[50vh] resize-none rounded-[10px] font-mono text-[12.5px] leading-relaxed"
                      />
                    </TabsContent>
                  </Tabs>
                  <SheetFooter className="flex-row flex-wrap items-center justify-between gap-2 border-t px-5 py-3">
                    <span
                      role="status"
                      className={cn(
                        "inline-flex items-center gap-1.5 text-[12.5px]",
                        edit.dirty || edit.saving ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground",
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "size-1.5 rounded-full",
                          edit.dirty || edit.saving ? "bg-amber-500" : "bg-emerald-500",
                        )}
                      />
                      {edit.saving ? t("Saving…") : syncStatus}
                    </span>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        className="h-9 rounded-[10px] px-3 font-semibold text-[13px]"
                        onClick={() => downloadFile(edit.file.path)}
                      >
                        <DownloadIcon /> {t("Download")}
                      </Button>
                      <Button
                        className="h-9 rounded-[10px] px-3.5 font-bold text-[13px] shadow-[0_10px_22px_-12px_rgb(244_114_30/0.9)]"
                        onClick={saveFile}
                        disabled={!edit.dirty || edit.saving !== null}
                      >
                        <SaveIcon /> {edit.saving ? t("Saving…") : t("Save")}
                      </Button>
                    </div>
                  </SheetFooter>
                </>
              )}
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* New folder */}
      <Sheet open={mkdir.open} onOpenChange={(open) => dispatch({ type: "mkdirOpenChanged", open })}>
        <SheetContent className="w-full! max-w-none! gap-0 p-0 sm:w-[30rem]! sm:max-w-[30rem]!">
          <SheetHeader className="border-b px-5 py-4">
            <div className="flex min-w-0 items-center gap-3 pr-8">
              <SheetIconTile icon={FolderIcon} />
              <div className="min-w-0">
                <SheetTitle className="font-bold text-[16px]">{t("New folder")}</SheetTitle>
                <SheetDescription className="truncate font-mono text-[12.5px]">/{path}</SheetDescription>
              </div>
            </div>
          </SheetHeader>
          <div className="flex-1 overflow-y-auto px-5 py-5">
            <div className="grid gap-1.5">
              <Label htmlFor="ws-mkdir-name" className="font-semibold text-[13px]">
                {t("Folder name")}
              </Label>
              <Input
                id="ws-mkdir-name"
                autoFocus
                className="h-10 rounded-[10px] text-[13px]"
                value={mkdir.name}
                onChange={(e) => dispatch({ type: "mkdirNameChanged", name: e.target.value })}
                onKeyDown={(e) => e.key === "Enter" && doMkdir()}
                placeholder={t("Folder name")}
              />
            </div>
          </div>
          <SheetFooter className="flex-row justify-end gap-2 border-t px-5 py-3">
            <Button
              variant="outline"
              className="h-9 rounded-[10px] px-3 font-semibold text-[13px]"
              onClick={() => dispatch({ type: "mkdirOpenChanged", open: false })}
            >
              {t("Cancel")}
            </Button>
            <Button
              className="h-9 rounded-[10px] px-3.5 font-bold text-[13px] shadow-[0_10px_22px_-12px_rgb(244_114_30/0.9)]"
              onClick={doMkdir}
              disabled={!mkdir.name.trim()}
            >
              {t("Create")}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}

// The navy tile with an orange icon at the start of a drawer header.
function SheetIconTile({ icon: Icon }: { icon: React.ComponentType<{ className?: string }> }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-10 flex-none place-items-center rounded-[11px] bg-sidebar text-primary dark:ring-1 dark:ring-white/10"
    >
      <Icon className="size-[18px]" />
    </span>
  );
}
