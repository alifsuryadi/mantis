"use client";

import * as React from "react";

import {
  ArrowLeftIcon,
  ArrowRightIcon,
  BotIcon,
  GlobeIcon,
  HandIcon,
  Loader2Icon,
  PlayIcon,
  PlusIcon,
  RotateCwIcon,
  ShieldAlertIcon,
  UndoIcon,
  XIcon,
} from "lucide-react";

import { PageTitle } from "@/components/page-title";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { t } from "@/i18n";
import { api, openSSE } from "@/lib/api";
import { MOCK } from "@/lib/mock/enabled";
import type { SharedBrowserAction, SharedBrowserInput, SharedBrowserStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

import { initSharedBrowserPageState, sharedBrowserPageReducer } from "./_state/shared-browser-page.reducer";

// The shared browser: the same Chromium the agents drive through the browser MCP.
// The page shows its viewed tab live (CDP screencast frames over SSE). Take over to
// solve a CAPTCHA, enter an OTP or sign in; the agent's browser tools wait while
// you hold control, and continue in the same tab with the same cookies after
// Hand back. See server/sharedbrowser.go.

const EMPTY: SharedBrowserStatus = {
  enabled: true,
  running: false,
  tabs: [],
  viewed: "",
  operator: false,
  agent: "",
  width: 1280,
  height: 800,
};

// CDP modifier bits: Alt=1, Ctrl=2, Meta=4, Shift=8.
function modifiers(e: { altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }): number {
  return (e.altKey ? 1 : 0) | (e.ctrlKey ? 2 : 0) | (e.metaKey ? 4 : 0) | (e.shiftKey ? 8 : 0);
}

// The character a key types, for keyDown events: printable keys and Enter.
function keyText(key: string): string | undefined {
  if (key.length === 1) return key;
  if (key === "Enter") return "\r";
  return undefined;
}

const BUTTONS: Record<number, "left" | "middle" | "right"> = { 0: "left", 1: "middle", 2: "right" };

// The square icon buttons and the labelled buttons of the browser's navigation bar.
const NAV_BUTTON_CLASS = "size-9 rounded-[10px] text-muted-foreground hover:bg-card hover:text-foreground";
const TEXT_BUTTON_CLASS = "h-9 rounded-[10px] px-3 font-semibold text-[13px]";

function tabLabel(tab: { title: string; url: string }): string {
  const title = tab.title.trim();
  if (title) return title.length > 60 ? `${title.slice(0, 60)}…` : title;
  return tab.url || t("New tab");
}

export default function SharedBrowserPage() {
  const [state, dispatch] = React.useReducer(sharedBrowserPageReducer, EMPTY, initSharedBrowserPageState);
  const { status, frame, connected } = state;
  const { value: address, editing: editingAddress } = state.address;
  const { pending: busy, error } = state.requests.control;

  const viewRef = React.useRef<HTMLDivElement>(null);
  const imgRef = React.useRef<HTMLImageElement>(null);
  const queue = React.useRef<SharedBrowserInput[]>([]);
  const flushTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressed = React.useRef(false);
  const lastMove = React.useRef(0);
  const operatorRef = React.useRef(false);
  operatorRef.current = status.operator;

  const viewedTab = status.tabs.find((tab) => tab.id === status.viewed);

  // Keep the address bar on the viewed tab's URL unless the operator is typing.
  React.useEffect(() => {
    if (!editingAddress) dispatch({ type: "addressChanged", patch: { value: viewedTab?.url ?? "" } });
  }, [viewedTab?.url, editingAddress]);

  // Live view: status and frame events.
  React.useEffect(() => {
    if (MOCK) return;
    let es: ReturnType<typeof openSSE> | null = null;
    let closed = false;
    const open = () => {
      es = openSSE("/api/browser/stream");
      es.onopen = () => dispatch({ type: "connectionChanged", connected: true });
      es.onerror = () => dispatch({ type: "connectionChanged", connected: false }); // The stream reconnects by itself.
      es.onmessage = (e) => {
        try {
          const ev = JSON.parse(e.data) as
            | { type: "status"; status: SharedBrowserStatus }
            | { type: "frame"; data: string };
          if (ev.type === "status")
            dispatch({ type: "statusChanged", status: { ...ev.status, tabs: ev.status.tabs ?? [] } });
          else if (ev.type === "frame") dispatch({ type: "frameReceived", frame: ev.data });
        } catch {
          /* ignore a malformed event */
        }
      };
    };
    // The stream answers 409 when the shared browser is turned off: read the status first.
    api
      .browserStatus()
      .then((s) => {
        if (closed) return;
        dispatch({ type: "statusChanged", status: s });
        if (s.enabled) open();
      })
      .catch((e: unknown) =>
        dispatch({ type: "request/failed", key: "control", error: e instanceof Error ? e.message : String(e) }),
      );
    return () => {
      closed = true;
      es?.close();
    };
  }, []);

  const run = React.useCallback(async (fn: () => Promise<SharedBrowserStatus | undefined>) => {
    dispatch({ type: "request/started", key: "control" });
    try {
      const s = await fn();
      if (s) dispatch({ type: "statusChanged", status: { ...s, tabs: s.tabs ?? [] } });
    } catch (e) {
      dispatch({ type: "request/failed", key: "control", error: e instanceof Error ? e.message : String(e) });
    } finally {
      dispatch({ type: "request/finished", key: "control" });
    }
  }, []);

  const control = React.useCallback(
    (action: SharedBrowserAction, target?: string) => run(() => api.browserControl(action, target)),
    [run],
  );

  // Input is batched: one request per ~30ms instead of one per event.
  const flush = React.useCallback(() => {
    flushTimer.current = null;
    const events = queue.current;
    queue.current = [];
    if (!events.length) return;
    api
      .browserInput(events)
      .catch((e: unknown) =>
        dispatch({ type: "request/failed", key: "control", error: e instanceof Error ? e.message : String(e) }),
      );
  }, []);
  const send = React.useCallback(
    (ev: SharedBrowserInput) => {
      queue.current.push(ev);
      if (!flushTimer.current) flushTimer.current = setTimeout(flush, 30);
    },
    [flush],
  );

  // Pointer position as fractions of the frame; the server maps them to page pixels.
  const point = (e: { clientX: number; clientY: number }) => {
    const r = imgRef.current?.getBoundingClientRect();
    if (!r || r.width === 0 || r.height === 0) return { x: 0, y: 0 };
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };

  const onMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    viewRef.current?.focus();
    pressed.current = true;
    send({
      kind: "mouse",
      type: "mousePressed",
      ...point(e),
      button: BUTTONS[e.button] ?? "left",
      clickCount: e.detail || 1,
      modifiers: modifiers(e),
    });
  };
  const onMouseUp = (e: React.MouseEvent) => {
    e.preventDefault();
    pressed.current = false;
    send({
      kind: "mouse",
      type: "mouseReleased",
      ...point(e),
      button: BUTTONS[e.button] ?? "left",
      clickCount: e.detail || 1,
      modifiers: modifiers(e),
    });
  };
  const onMouseMove = (e: React.MouseEvent) => {
    // Hover only matters once you hold control (sliders, press-and-hold checks).
    if (!operatorRef.current && !pressed.current) return;
    const now = performance.now();
    if (now - lastMove.current < 40 && !pressed.current) return;
    lastMove.current = now;
    send({
      kind: "mouse",
      type: "mouseMoved",
      ...point(e),
      button: pressed.current ? "left" : "none",
      modifiers: modifiers(e),
    });
  };
  const onWheel = (e: React.WheelEvent) => {
    send({ kind: "wheel", ...point(e), deltaX: e.deltaX, deltaY: e.deltaY, modifiers: modifiers(e) });
  };
  const onKey = (type: "keyDown" | "keyUp") => (e: React.KeyboardEvent) => {
    // Keep browser shortcuts for the page except copy/paste, which the clipboard needs.
    const mod = e.ctrlKey || e.metaKey;
    if (mod && (e.key === "v" || e.key === "c")) return;
    e.preventDefault();
    send({
      kind: "key",
      type,
      key: e.key,
      code: e.code,
      keyCode: e.keyCode,
      modifiers: modifiers(e),
      text: keyText(e.key),
    });
  };
  const onPaste = (e: React.ClipboardEvent) => {
    const text = e.clipboardData.getData("text");
    if (text) {
      e.preventDefault();
      send({ kind: "text", text });
    }
  };

  const submitAddress = (e: React.FormEvent) => {
    e.preventDefault();
    dispatch({ type: "addressChanged", patch: { editing: false } });
    if (address.trim()) void control("goto", address.trim());
  };

  let holder: "operator" | "agent" | "idle" = "idle";
  if (status.operator) holder = "operator";
  else if (status.agent) holder = "agent";

  // What the view shows before the first frame arrives.
  let placeholder: React.ReactNode;
  if (MOCK) {
    placeholder = <p className="max-w-md text-sm">{t("The live browser view needs the Mantis backend.")}</p>;
  } else if (status.running) {
    placeholder = (
      <p className="flex items-center gap-2 text-sm">
        <Loader2Icon className="size-4 animate-spin" />
        {t("Waiting for the first frame…")}
      </p>
    );
  } else {
    placeholder = (
      <>
        <div className="flex flex-col items-center gap-1.5">
          <b className="font-bold text-[16px] text-foreground">{t("The shared browser is not running")}</b>
          <p className="max-w-md text-sm">
            {t(
              "The shared browser starts when an agent first uses a browser tool. Start it now to sign in to the target before a task runs.",
            )}
          </p>
        </div>
        {status.error && <p className="text-red-600 text-sm dark:text-red-400">{status.error}</p>}
        <Button
          className="h-10 rounded-[11px] px-4 font-bold text-[13.5px] shadow-[0_10px_22px_-12px_rgb(244_114_30/0.9)]"
          disabled={busy}
          onClick={() => void run(() => api.browserStart())}
        >
          {busy ? <Loader2Icon className="animate-spin" /> : <PlayIcon />}
          {t("Start browser")}
        </Button>
      </>
    );
  }

  return (
    <div className="flex flex-1 flex-col gap-4 md:gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3.5">
        <div className="min-w-0">
          <PageTitle>{t("Shared browser")}</PageTitle>
          <p className="mt-2 max-w-3xl text-[14.5px] text-muted-foreground">
            {t(
              "The browser your agents drive. Take over to solve a CAPTCHA, enter a code or sign in, then hand it back; the agent continues in the same tab.",
            )}
          </p>
        </div>
        {status.running && !connected && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/12 px-2.5 py-[3px] font-semibold text-[12px] text-amber-700 dark:text-amber-300">
            <Loader2Icon className="size-3 animate-spin" />
            {t("Reconnecting…")}
          </span>
        )}
      </div>

      {!status.enabled && (
        <Card className="items-center gap-3 px-6 py-12 text-center text-muted-foreground text-sm">
          <GlobeIcon className="size-9 opacity-40" />
          <p className="max-w-lg">
            {t(
              "The shared browser is turned off on this server (-shared-browser=false). Each agent run uses a private headless browser instead.",
            )}
          </p>
        </Card>
      )}

      {status.enabled && (
        <Card className="gap-0 overflow-hidden py-0">
          {/* Navigation bar */}
          <div className="flex flex-wrap items-center gap-2 border-b bg-muted/45 px-3 py-2.5">
            <div className="flex items-center gap-0.5">
              <Button
                size="icon"
                variant="ghost"
                className={NAV_BUTTON_CLASS}
                title={t("Back")}
                aria-label={t("Back")}
                disabled={!status.running || busy}
                onClick={() => void control("back")}
              >
                <ArrowLeftIcon />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className={NAV_BUTTON_CLASS}
                title={t("Forward")}
                aria-label={t("Forward")}
                disabled={!status.running || busy}
                onClick={() => void control("forward")}
              >
                <ArrowRightIcon />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className={NAV_BUTTON_CLASS}
                title={t("Reload")}
                aria-label={t("Reload")}
                disabled={!status.running || busy}
                onClick={() => void control("reload")}
              >
                <RotateCwIcon />
              </Button>
            </div>
            <form className="min-w-56 flex-1" onSubmit={submitAddress}>
              <InputGroup className="h-10 rounded-[11px] bg-card">
                <InputGroupAddon>
                  <GlobeIcon aria-hidden="true" />
                </InputGroupAddon>
                <InputGroupInput
                  className="font-mono text-[13px]"
                  value={address}
                  placeholder={t("Address")}
                  aria-label={t("Address")}
                  disabled={!status.running}
                  onFocus={() => dispatch({ type: "addressChanged", patch: { editing: true } })}
                  onBlur={() => dispatch({ type: "addressChanged", patch: { editing: false } })}
                  onChange={(e) => dispatch({ type: "addressChanged", patch: { value: e.target.value } })}
                />
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    type="submit"
                    variant="default"
                    className="h-7 rounded-[8px] px-3 font-bold text-[12.5px]"
                    disabled={!status.running || busy || !address.trim()}
                  >
                    {t("Go")}
                  </InputGroupButton>
                </InputGroupAddon>
              </InputGroup>
            </form>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                className={TEXT_BUTTON_CLASS}
                disabled={!status.running || busy}
                onClick={() => void control("new_tab", "")}
              >
                <PlusIcon />
                {t("New tab")}
              </Button>
              <Button
                variant="outline"
                className={TEXT_BUTTON_CLASS}
                disabled={!status.running || busy || !status.viewed}
                onClick={() => void control("close_tab")}
              >
                <XIcon />
                {t("Close tab")}
              </Button>
            </div>
          </div>

          {/* Tabs of the shared browser */}
          {status.tabs.length > 0 && (
            <nav aria-label={t("Browser tabs")} className="flex gap-1 overflow-x-auto overflow-y-hidden border-b px-3">
              {status.tabs.map((tab) => {
                const active = tab.id === status.viewed;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={active}
                    title={tab.url || tabLabel(tab)}
                    disabled={busy}
                    onClick={() => !active && void control("select_tab", tab.id)}
                    className={cn(
                      "relative flex h-10 max-w-[240px] flex-none items-center gap-2 px-3 font-semibold text-[13px] transition-colors",
                      "after:absolute after:inset-x-2 after:-bottom-px after:h-[3px] after:rounded-full",
                      active
                        ? "text-foreground after:bg-primary [&_svg]:text-primary"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <GlobeIcon className="size-3.5 flex-none" />
                    <span className="truncate">{tabLabel(tab)}</span>
                  </button>
                );
              })}
            </nav>
          )}

          <div className="flex flex-col gap-3 p-3 sm:p-4">
            {status.captcha && (
              <div className="flex flex-wrap items-center gap-2.5 rounded-[12px] bg-amber-500/12 px-3.5 py-2.5 text-[13px] text-amber-900 dark:text-amber-200">
                <ShieldAlertIcon className="size-4 flex-none text-amber-600 dark:text-amber-400" />
                <span className="min-w-0 flex-1">
                  {t("Human check on this page: {kind}. The agent's page actions wait until you deal with it.", {
                    kind: status.captcha.kind,
                  })}
                </span>
              </div>
            )}

            {/* Who holds the browser */}
            {status.running && (
              <div
                className={cn(
                  "flex flex-wrap items-center gap-2.5 rounded-[12px] px-3.5 py-2.5 text-[13px]",
                  holder === "operator" ? "bg-primary/10 dark:bg-primary/15" : "bg-muted",
                )}
              >
                {holder === "operator" ? (
                  <HandIcon className="size-4 flex-none text-primary" />
                ) : (
                  <BotIcon className="size-4 flex-none text-muted-foreground" />
                )}
                <div className="min-w-0 flex-1">
                  <b className="font-semibold">
                    {holder === "operator" && t("You have control")}
                    {holder === "agent" && t("Agent driving: {agent}", { agent: status.agent })}
                    {holder === "idle" && t("Idle")}
                  </b>
                  <span className="text-muted-foreground">
                    {" · "}
                    {status.operator
                      ? t("Click and type in the view. Agent browser tools are paused until you press Hand back.")
                      : t("Clicking or typing in the view takes control from the agent.")}
                  </span>
                </div>
                {status.operator ? (
                  <Button className={TEXT_BUTTON_CLASS} disabled={busy} onClick={() => void control("release")}>
                    <UndoIcon />
                    {t("Hand back")}
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    className={cn(TEXT_BUTTON_CLASS, "bg-card")}
                    disabled={busy}
                    onClick={() => void control("take")}
                  >
                    <HandIcon />
                    {t("Take over")}
                  </Button>
                )}
              </div>
            )}

            {error && <p className="text-red-600 text-sm dark:text-red-400">{error}</p>}

            <div
              ref={viewRef}
              // biome-ignore lint/a11y/noNoninteractiveTabindex: the live view receives keyboard input for the remote page.
              tabIndex={0}
              role="application"
              aria-label={t("Shared browser view")}
              className={cn(
                "relative overflow-hidden rounded-[12px] border bg-card outline-none",
                status.operator ? "ring-2 ring-primary/70" : "focus:ring-2 focus:ring-ring",
              )}
              onKeyDown={onKey("keyDown")}
              onKeyUp={onKey("keyUp")}
              onPaste={onPaste}
              onContextMenu={(e) => e.preventDefault()}
            >
              {status.running && frame ? (
                // biome-ignore lint/performance/noImgElement: a live JPEG stream, not a static asset.
                <img
                  ref={imgRef}
                  alt={t("Live view of the shared browser")}
                  src={`data:image/jpeg;base64,${frame}`}
                  draggable={false}
                  className="block h-auto w-full select-none"
                  style={{ aspectRatio: `${status.width} / ${status.height}` }}
                  onMouseDown={onMouseDown}
                  onMouseUp={onMouseUp}
                  onMouseMove={onMouseMove}
                  onWheel={onWheel}
                />
              ) : (
                <div className="flex min-h-[340px] w-full flex-col items-center justify-center gap-4 p-8 text-center text-muted-foreground">
                  <span className="grid size-14 place-items-center rounded-2xl bg-muted text-primary">
                    <GlobeIcon className="size-7" />
                  </span>
                  {placeholder}
                </div>
              )}
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
