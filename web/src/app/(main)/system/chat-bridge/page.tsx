"use client";

import * as React from "react";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CircleAlertIcon,
  CircleCheckIcon,
  ClipboardListIcon,
  LoaderCircleIcon,
  type LucideIcon,
  MessageSquareIcon,
  PlugZapIcon,
  RadioIcon,
  SaveIcon,
  ShieldCheckIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { toast } from "sonner";

import { PageTitle } from "@/components/page-title";
import { ReadErrorNotice } from "@/components/read-error-notice";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { POLL, writeQueryData } from "@/lib/query/client";
import { queryKeys } from "@/lib/query/keys";
import { useReadState } from "@/lib/query/use-fresh-read";
import type { ChatBridge, ChatBridgeStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

import { chatBridgePageReducer, initialChatBridgePageState } from "./_state/chat-bridge-page.reducer";

// v1 ships one transport. The page is written against the kind so a second chat app only needs
// its own fields here; the backend is already transport-agnostic.
const KIND = "telegram";
// How often the live status ("bot online") is refreshed while the page is open.
const STATUS_POLL_MS = 5000;

function parseIDs(raw: string): string[] {
  return raw
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

// Look of the status block per bridge state: tinted box, icon and the state's name.
const STATUS_LOOK: Record<
  ChatBridgeStatus["state"],
  { box: string; icon: string; Icon: LucideIcon; label: () => string }
> = {
  online: {
    box: "bg-emerald-500/10 ring-emerald-500/25",
    icon: "text-emerald-600 dark:text-emerald-400",
    Icon: CircleCheckIcon,
    label: () => t("Online"),
  },
  connecting: {
    box: "bg-amber-500/10 ring-amber-500/25",
    icon: "text-amber-600 dark:text-amber-400",
    Icon: LoaderCircleIcon,
    label: () => t("Connecting"),
  },
  error: {
    box: "bg-red-500/10 ring-red-500/25",
    icon: "text-red-600 dark:text-red-400",
    Icon: CircleAlertIcon,
    label: () => t("Error"),
  },
  off: { box: "bg-muted ring-border", icon: "text-muted-foreground", Icon: RadioIcon, label: () => t("Off") },
};

// One block of the settings panel: a title, an optional lead line and its fields.
function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="border-t py-5 first:border-t-0">
      <h3 className="font-bold text-[15px]">{title}</h3>
      {description && <p className="mt-0.5 text-[13px] text-muted-foreground">{description}</p>}
      <div className="mt-3.5 grid gap-4">{children}</div>
    </section>
  );
}

// A field: label above the control, help text below.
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
    <div className="grid gap-1.5">
      <Label htmlFor={id} className="font-semibold text-[13px]">
        {label}
      </Label>
      {children}
      {help && <p className="text-[12.5px] text-muted-foreground">{help}</p>}
    </div>
  );
}

// A switch in a bordered row, with its label and help text on the left.
function ToggleRow({
  id,
  label,
  help,
  checked,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  help?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3.5 rounded-xl bg-card px-3.5 py-3 ring-1 ring-border ring-inset">
      {/* Only the label toggles the switch; the help text below it is plain text. */}
      <div className="min-w-0">
        <Label htmlFor={id} className="block cursor-pointer font-semibold text-sm">
          {label}
        </Label>
        {help && <small className="mt-0.5 block text-[12.5px] text-muted-foreground">{help}</small>}
      </div>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  );
}

// A tinted line of guidance; amber for a warning about the current input.
function Note({
  icon: Icon,
  tone = "info",
  children,
}: {
  icon: LucideIcon;
  tone?: "info" | "warn";
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex items-start gap-2.5 rounded-xl px-3.5 py-3 text-[13.5px] ring-1 ring-inset",
        tone === "warn" ? "bg-amber-500/10 ring-amber-500/30" : "bg-blue-500/8 ring-blue-500/20",
      )}
    >
      <Icon
        aria-hidden
        className={cn(
          "mt-0.5 size-4 flex-none",
          tone === "warn" ? "text-amber-600 dark:text-amber-400" : "text-blue-600 dark:text-blue-300",
        )}
      />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export default function ChatBridgePage() {
  const [state, dispatch] = React.useReducer(chatBridgePageReducer, initialChatBridgePageState);
  const { form, loaded } = state;

  const queryClient = useQueryClient();
  const bridges = useQuery({
    queryKey: queryKeys.chatBridges(),
    queryFn: api.chatBridges,
    refetchInterval: STATUS_POLL_MS,
    ...POLL,
  });
  const bridge = bridges.data?.find((x) => x.kind === KIND);
  // A missed refresh is retried on the next tick; the status card keeps its last value.
  const bridgesSeen = useReadState(queryKeys.chatBridges(), { quietAfterSeen: true }).seen;

  // Only the status is refreshed; the form keeps what the operator is typing.
  React.useEffect(() => {
    if (!loaded && bridgesSeen && bridges.data) {
      dispatch({ type: "formReset", bridge: bridges.data.find((x) => x.kind === KIND) });
    }
  }, [loaded, bridgesSeen, bridges.data]);

  const storedToken = typeof bridge?.config.bot_token === "string" ? bridge.config.bot_token : "";

  const save = useMutation({
    mutationFn: () => {
      const config: Record<string, unknown> = { base_url: form.baseURL.trim() };
      // An empty token field keeps the stored token: the masked value tells the server "unchanged".
      config.bot_token = form.token.trim() || storedToken;
      return api.chatBridgeSave(KIND, {
        enabled: form.enabled,
        config,
        allowed_chats: parseIDs(form.chats),
        allowed_users: parseIDs(form.users),
        share_text: form.shareText,
      });
    },
    onSuccess: (saved) => {
      void writeQueryData<ChatBridge[]>(queryClient, queryKeys.chatBridges(), (list = []) =>
        list.some((x) => x.kind === KIND) ? list.map((x) => (x.kind === KIND ? saved : x)) : [...list, saved],
      );
      dispatch({ type: "formReset", bridge: saved });
      toast.success(t("Saved"));
    },
    onError: (e) => toast.error(t("Save failed: {error}", { error: e.message })),
  });

  const test = useMutation({
    mutationFn: () => api.chatBridgeTest(KIND),
    onSuccess: (r) =>
      toast.success(t("Connected to @{bot} in {ms} ms", { bot: r.bot.username, ms: String(r.latency_ms) })),
    onError: (e) => toast.error(t("Connection test failed: {error}", { error: e.message })),
  });
  const saving = save.isPending;
  const testing = test.isPending;

  const statusKnown = bridges.data !== undefined;
  const status: ChatBridgeStatus = bridge?.status ?? { state: "off" };
  const chats = parseIDs(form.chats);
  const chatCount = chats.length;
  // Telegram group and supergroup IDs are negative; private chats are the user's own positive ID.
  const groupAllowed = chats.some((id) => id.startsWith("-"));
  const userCount = parseIDs(form.users).length;

  const look = STATUS_LOOK[status.state] ?? STATUS_LOOK.off;
  const inputClass = "h-10 rounded-[10px]";

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 md:gap-5">
      <div className="min-w-0">
        <PageTitle>{t("Chat bot")}</PageTitle>
        <p className="mt-2 max-w-3xl text-[14.5px] text-muted-foreground">{t("Talk to Mantis from Telegram.")}</p>
      </div>

      <Card className="gap-0 px-4 py-2 sm:px-[22px]">
        <Section title={t("Status")}>
          {statusKnown ? (
            <div className={cn("flex items-start gap-3 rounded-[14px] p-3.5 ring-1 ring-inset", look.box)}>
              <look.Icon
                aria-hidden
                className={cn(
                  "mt-0.5 size-[22px] flex-none",
                  look.icon,
                  status.state === "connecting" && "animate-spin",
                )}
              />
              <div className="grid min-w-0 gap-0.5 text-[13px]">
                <b className="text-sm">
                  {t("Status")} · {look.label()}
                </b>
                {status.bot && (
                  <span>
                    {t("Bot")}: <span className="font-mono">@{status.bot.username}</span>
                  </span>
                )}
                {status.state === "off" && (
                  <span className="text-muted-foreground">{t("The bot is off. Enter a token and switch it on.")}</span>
                )}
                {status.last_poll_at && (
                  <span className="text-muted-foreground">
                    {t("Last poll: {time}", { time: new Date(status.last_poll_at).toLocaleString() })}
                  </span>
                )}
                {status.state === "error" && status.last_error && (
                  <span className="break-words text-red-700 dark:text-red-300">{status.last_error}</span>
                )}
              </div>
            </div>
          ) : null}
          {!statusKnown && bridges.isError && (
            <ReadErrorNotice error={bridges.error} onRetry={() => void bridges.refetch()} />
          )}
          {!statusKnown && !bridges.isError && <p className="text-muted-foreground text-sm">{t("Loading…")}</p>}
        </Section>

        <Section
          title="Telegram"
          description={t(
            "Only the chats you allow can use the bot. Every other chat gets one refusal and is then ignored.",
          )}
        >
          <ToggleRow
            id="cb-enabled"
            label={t("Enabled")}
            checked={form.enabled}
            disabled={!loaded}
            onChange={(v) => dispatch({ type: "formChanged", patch: { enabled: v } })}
          />

          <Field
            id="cb-token"
            label={t("Bot token")}
            help={t(
              "Create a bot with @BotFather and paste its token. Give Mantis its own bot: a token used by another poller or a webhook cannot be shared.",
            )}
          >
            <Input
              id="cb-token"
              type="password"
              autoComplete="off"
              className={inputClass}
              placeholder={
                storedToken
                  ? t("Stored ({hint}); leave empty to keep it", {
                      hint: storedToken.replace(/^__masked__:?/, "") || "…",
                    })
                  : "123456789:AA…"
              }
              value={form.token}
              onChange={(e) => dispatch({ type: "formChanged", patch: { token: e.target.value } })}
            />
          </Field>

          <Field
            id="cb-chats"
            label={t("Allowed chat IDs")}
            help={t(
              "One per line. To find a chat ID, message the bot from that chat: its refusal names the chat ID. In a group, only the allowed users below can use the bot.",
            )}
          >
            <Textarea
              id="cb-chats"
              rows={4}
              className="rounded-[10px] font-mono"
              placeholder={"123456789\n-1001234567890"}
              value={form.chats}
              onChange={(e) => dispatch({ type: "formChanged", patch: { chats: e.target.value } })}
            />
          </Field>
          {form.enabled && chatCount === 0 && (
            <Note icon={TriangleAlertIcon} tone="warn">
              {t(
                "No chat is allowed yet: the bot refuses every chat and replies with its chat ID. Add your chat ID here to start using it.",
              )}
            </Note>
          )}

          <Field
            id="cb-users"
            label={t("Allowed user IDs (groups)")}
            help={t(
              "One per line. Needed only for groups: these users can give the bot commands in every allowed group. Every member of an allowed group still sees what the bot sends there. A member who is refused gets their user ID in the refusal.",
            )}
          >
            <Textarea
              id="cb-users"
              rows={3}
              className="rounded-[10px] font-mono"
              placeholder={"123456789"}
              value={form.users}
              onChange={(e) => dispatch({ type: "formChanged", patch: { users: e.target.value } })}
            />
          </Field>
          {form.enabled && groupAllowed && userCount === 0 && (
            <Note icon={TriangleAlertIcon} tone="warn">
              {t("A group is allowed but no user is: the bot refuses every member of that group.")}
            </Note>
          )}

          <ToggleRow
            id="cb-share"
            label={t("Send text excerpts")}
            help={t(
              "Off: answers of the main agent are announced with a link, and unnamed tasks are listed as (unnamed). On: the bot also sends filtered excerpts of what agents and operators wrote. The filter masks common credential shapes but cannot catch every one.",
            )}
            checked={form.shareText}
            disabled={!loaded}
            onChange={(v) => dispatch({ type: "formChanged", patch: { shareText: v } })}
          />

          <Field
            id="cb-base"
            label={t("API URL (optional)")}
            help={t("Only for a self-hosted Bot API server or a relay. Changing it requires entering the token again.")}
          >
            <Input
              id="cb-base"
              className={cn(inputClass, "font-mono")}
              placeholder="https://api.telegram.org"
              value={form.baseURL}
              onChange={(e) => dispatch({ type: "formChanged", patch: { baseURL: e.target.value } })}
            />
          </Field>

          <div>
            <Button
              variant="outline"
              className="h-9 rounded-[10px] px-3.5 font-bold text-[13px]"
              onClick={() => test.mutate()}
              disabled={!bridge?.configured || testing}
            >
              <PlugZapIcon />
              {testing ? t("Testing…") : t("Test connection")}
            </Button>
          </div>
        </Section>

        <Section title={t("How it works")}>
          <Note icon={MessageSquareIcon}>
            {t(
              "Commands: /tasks, /task <id>, /pause, /resume, /findings. Any other message goes to the main agent of the chat's selected task, in the same conversation as the web chat, and the chat is told when it answers.",
            )}
          </Note>
          <Note icon={ClipboardListIcon}>
            {t(
              "Approval requests of a chat's selected task are sent there with Allow and Block buttons. Each button works once, only in that chat, and expires after 30 minutes.",
            )}
          </Note>
          <Note icon={ShieldCheckIcon}>
            {t(
              "The bot uses long polling, so Mantis opens no inbound port. Messages it sends contain summaries and links, never evidence bodies or credentials.",
            )}{" "}
            {t("Links use the Link-back URL from the notification settings.")}
          </Note>
        </Section>

        <div className="-mx-4 flex flex-wrap items-center justify-end gap-2.5 border-t px-4 pt-3.5 pb-2 sm:-mx-[22px] sm:px-[22px]">
          <Button
            className="h-9 rounded-[10px] px-3.5 font-bold text-[13px] shadow-[0_10px_22px_-12px_rgb(244_114_30/0.9)]"
            onClick={() => save.mutate()}
            disabled={!loaded || saving}
          >
            <SaveIcon />
            {saving ? t("Saving…") : t("Save")}
          </Button>
        </div>
      </Card>
    </div>
  );
}
