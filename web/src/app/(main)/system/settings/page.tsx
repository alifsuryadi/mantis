"use client";

import * as React from "react";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ActivityIcon,
  BotIcon,
  CrosshairIcon,
  EraserIcon,
  FlaskConicalIcon,
  GaugeIcon,
  GlobeIcon,
  KeyboardIcon,
  LinkIcon,
  type LucideIcon,
  PlugZapIcon,
  RadarIcon,
  RefreshCwIcon,
  SearchIcon,
  ShieldCheckIcon,
  TerminalIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { toast } from "sonner";

import { PageTitle } from "@/components/page-title";
import { ReadErrorNotice } from "@/components/read-error-notice";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { CHAT_SEND_MODE_OPTIONS, type ChatSendMode, setChatSendMode, useChatSendMode } from "@/lib/chat-send-mode";
import { writeQueryData } from "@/lib/query/client";
import { queryKeys } from "@/lib/query/keys";
import { useReadState } from "@/lib/query/use-fresh-read";
import type { Settings } from "@/lib/types";
import { cn } from "@/lib/utils";

import {
  FIELD_BUTTON_CLASS,
  FIELD_INPUT_CLASS,
  FIELD_ROW_CLASS,
  FieldLabel,
  Hint,
  SettingsSection,
  sectionAnchor,
  ToggleRow,
} from "./_components/section";
import { initialSystemSettingsPageState, systemSettingsPageReducer } from "./_state/system-settings-page.reducer";
import { NoiseProfileCard } from "./noise-profile-card";
import { SSRFVerificationCard } from "./ssrf-verification-card";

// Renders a translated string, turning <b>…</b> and <code>…</code> spans into elements, so a sentence with emphasis stays one key.
function rich(s: string): React.ReactNode[] {
  return s.split(/(<b>.*?<\/b>|<code>.*?<\/code>)/).map((part, i) => {
    const b = /^<b>(.*)<\/b>$/.exec(part);
    if (b) return <b key={i}>{b[1]}</b>;
    const c = /^<code>(.*)<\/code>$/.exec(part);
    if (c) return <code key={i}>{c[1]}</code>;
    return part;
  });
}

export default function SystemSettingsPage() {
  const [state, dispatch] = React.useReducer(systemSettingsPageReducer, initialSystemSettingsPageState);
  const {
    switches,
    webSearch: webSearchState,
    apiKeys,
    globalProxy: globalProxyInput,
    runtime,
    trafficRetention,
  } = state;
  const { trafficCapture, agentTrafficBinding, injectPlanner, injectWorker, noaCompaction } = switches;
  const { enabled: webSearch, backend, proxy: proxyInput } = webSearchState;
  const { set: braveKeySet, input: braveKeyInput } = apiKeys.brave;
  const { set: tavilyKeySet, input: tavilyKeyInput } = apiKeys.tavily;
  const { set: keenableKeySet, input: keenableKeyInput } = apiKeys.keenable;
  const { pythonInterpreter: pyInterp, workers } = runtime;
  const panelRef = React.useRef<HTMLDivElement>(null);
  // Pure frontend preference: bypasses /api/settings, reads and writes localStorage directly.
  const sendMode = useChatSendMode();

  const queryClient = useQueryClient();
  const settingsQuery = useQuery({ queryKey: queryKeys.settings(), queryFn: api.settings });
  const loaded = useReadState(queryKeys.settings()).seen;
  const reseed = React.useRef(true);
  React.useEffect(() => {
    const s = settingsQuery.data;
    if (!loaded || !s || !reseed.current) return;
    reseed.current = false;
    dispatch({ type: "settingsLoaded", settings: s });
  }, [loaded, settingsQuery.data]);

  const apply = (s: Settings) => {
    reseed.current = false;
    dispatch({ type: "settingsLoaded", settings: s });
    void writeQueryData(queryClient, queryKeys.settings(), s);
  };
  const saveFailed = (e: Error) => toast.error(t("Save failed: {error}", { error: e.message }));

  const workersSave = useMutation({
    mutationFn: (n: number) => api.setSettings({ workers: n }),
    onSuccess: (s) => {
      apply(s);
      toast.success(t("Saved the concurrent worker agent count (applies to tasks started afterwards)"));
    },
    onError: saveFailed,
  });
  const saveWorkers = () => {
    const n = Number(workers);
    if (!Number.isInteger(n) || n <= 0) {
      toast.error(t("Concurrency must be an integer greater than 0"));
      return;
    }
    workersSave.mutate(n);
  };

  const pythonSave = useMutation({
    mutationFn: () => api.setSettings({ python_interpreter: pyInterp.trim() }),
    onSuccess: (s) => {
      apply(s);
      toast.success(t("Saved Python interpreter config"));
    },
    onError: saveFailed,
  });
  const retentionSave = useMutation({
    mutationFn: (days: number) => api.setSettings({ traffic_retention_days: days }),
    onSuccess: (s, days) => {
      apply(s);
      dispatch({ type: "retentionSaved", days: s.traffic_retention_days ?? 0 });
      toast.success(
        days === 0
          ? t("Traffic retention disabled; recorded traffic is kept forever")
          : t("Traffic older than {days} days will be deleted", { days }),
      );
    },
    onError: saveFailed,
  });
  const savingRetention = retentionSave.isPending;
  const saveRetention = () => {
    const raw = trafficRetention.trim();
    const days = Number(raw);
    if (!raw || !Number.isInteger(days) || days < 0) {
      toast.error(t("Retention must be a whole number of days (0 keeps traffic forever)"));
      return;
    }
    retentionSave.mutate(days);
  };

  const prune = useMutation({
    mutationFn: api.trafficPrune,
    onSuccess: (r) =>
      toast.success(t("Deleted {count} traffic records older than the retention window", { count: r.deleted })),
    onError: (e) => toast.error(t("Prune failed: {error}", { error: e.message })),
  });
  const pruning = prune.isPending;

  const pythonDetect = useMutation({
    mutationFn: api.detectPython,
    onSuccess: (r) => dispatch({ type: "runtimeChanged", patch: { pythonInterpreter: r.python_interpreter } }),
  });

  const trafficSave = useMutation({
    mutationFn: (v: boolean) => api.setSettings({ traffic_capture: v }),
    onSuccess: apply,
    onError: (_, v) => dispatch({ type: "switchChanged", key: "trafficCapture", value: !v }), // revert on failure
  });
  const toggleTraffic = (v: boolean) => {
    dispatch({ type: "switchChanged", key: "trafficCapture", value: v }); // optimistic
    trafficSave.mutate(v);
  };

  const toggleInjectPlanner = (v: boolean) => {
    dispatch({ type: "switchChanged", key: "injectPlanner", value: v }); // optimistic
    api
      .setSettings({ constraints_inject_planner: v })
      .then(apply)
      .catch(() => dispatch({ type: "switchChanged", key: "injectPlanner", value: !v })); // revert on failure
  };

  const bindingSave = useMutation({
    mutationFn: (v: boolean) => api.setSettings({ agent_traffic_binding: v }),
    onSuccess: (s, v) => {
      apply(s);
      toast.success(v ? t("Enabled automatic agent traffic binding") : t("Disabled automatic agent traffic binding"));
    },
    onError: (e, v) => {
      dispatch({ type: "switchChanged", key: "agentTrafficBinding", value: !v });
      saveFailed(e);
    },
  });
  const toggleAgentTrafficBinding = (v: boolean) => {
    dispatch({ type: "switchChanged", key: "agentTrafficBinding", value: v });
    bindingSave.mutate(v);
  };

  const toggleInjectWorker = (v: boolean) => {
    dispatch({ type: "switchChanged", key: "injectWorker", value: v }); // optimistic
    api
      .setSettings({ constraints_inject_worker: v })
      .then(apply)
      .catch(() => dispatch({ type: "switchChanged", key: "injectWorker", value: !v })); // revert on failure
  };

  const toggleNoaCompaction = (v: boolean) => {
    dispatch({ type: "switchChanged", key: "noaCompaction", value: v }); // optimistic
    api
      .setSettings({ noa_compaction: v })
      .then((s) => {
        apply(s);
        toast.success(
          v
            ? t("Enabled noa context compaction (applies to runs started afterwards)")
            : t("Disabled noa context compaction (built-in compaction restored)"),
        );
      })
      .catch((e) => {
        dispatch({ type: "switchChanged", key: "noaCompaction", value: !v }); // revert on failure
        saveFailed(e as Error);
      });
  };

  // Persist a web-search patch (enable and/or backend). Optimistic with refetch.
  const webSearchSave = useMutation({
    mutationFn: api.setSettings,
    onSuccess: (s) => {
      apply(s);
      toast.success(t("Saved web search config"));
    },
    onError: async (e) => {
      saveFailed(e);
      await queryClient.cancelQueries({ queryKey: queryKeys.settings(), exact: true });
      const s = await queryClient
        .fetchQuery({ queryKey: queryKeys.settings(), queryFn: api.settings, staleTime: 0 })
        .catch(() => null);
      if (s) {
        dispatch({
          type: "webSearchChanged",
          patch: { enabled: !!s.web_search_enabled, backend: s.web_search_backend || "ddgs" },
        });
      }
    },
  });

  const braveKeySave = useMutation({
    mutationFn: () => api.setSettings({ brave_search_api_key: braveKeyInput }),
    onSuccess: (s) => {
      apply(s);
      dispatch({ type: "apiKeySaved", provider: "brave", settings: s });
      toast.success(t("Saved Brave API Key"));
    },
    onError: saveFailed,
  });

  const tavilyKeySave = useMutation({
    mutationFn: () => api.setSettings({ tavily_search_api_key: tavilyKeyInput }),
    onSuccess: (s) => {
      apply(s);
      dispatch({ type: "apiKeySaved", provider: "tavily", settings: s });
      toast.success(t("Saved Tavily API Key"));
    },
    onError: saveFailed,
  });

  const keenableKeySave = useMutation({
    mutationFn: () => api.setSettings({ keenable_search_api_key: keenableKeyInput }),
    onSuccess: (s) => {
      apply(s);
      dispatch({ type: "apiKeySaved", provider: "keenable", settings: s });
      toast.success(t("Saved Keenable API Key"));
    },
    onError: saveFailed,
  });

  const proxySave = useMutation({
    mutationFn: () => api.setSettings({ web_search_proxy: proxyInput.trim() }),
    onSuccess: (s) => {
      apply(s);
      toast.success(s.web_search_proxy ? t("Saved egress proxy") : t("Cleared egress proxy (direct connection)"));
    },
    onError: saveFailed,
  });

  const globalProxySave = useMutation({
    mutationFn: () => api.setSettings({ global_proxy: globalProxyInput.trim() }),
    onSuccess: (s) => {
      apply(s);
      toast.success(s.global_proxy ? t("Saved global proxy") : t("Cleared global proxy (direct connection)"));
    },
    onError: saveFailed,
  });

  // Test the proxy currently in the field (the masked placeholder means the saved one). Saves nothing.
  const globalProxyTest = useMutation({
    mutationFn: () => api.testGlobalProxy(globalProxyInput.trim()),
    onSuccess: (r) => {
      if (!r.ok) toast.error(t("Proxy test failed: {error}", { error: r.error || t("unknown error") }));
      else if (r.ip)
        toast.success(
          t("Proxy test succeeded · {latency} ms · egress IP {ip}", { latency: r.latency_ms ?? 0, ip: r.ip }),
        );
      else toast.success(t("Proxy test succeeded · {latency} ms", { latency: r.latency_ms ?? 0 }));
    },
    onError: (e) => toast.error(t("Proxy test failed: {error}", { error: e.message })),
  });

  // Run a real "test" search ("test") against the CURRENT form values (backend +
  // proxy + entered key), falling back to saved values server-side. Toasts result.
  const searchTest = useMutation({
    mutationFn: () =>
      api.testWebSearch({
        web_search_backend: backend,
        web_search_proxy: proxyInput.trim(),
        brave_search_api_key: braveKeyInput,
        tavily_search_api_key: tavilyKeyInput,
        keenable_search_api_key: keenableKeyInput,
      }),
    onSuccess: (r) => {
      if (r.ok)
        toast.success(
          t("Search test succeeded · {backend} returned {count} results", {
            backend: r.backend ?? "",
            count: r.count ?? 0,
          }),
        );
      else toast.error(t("Search test failed: {error}", { error: r.error || t("unknown error") }));
    },
    onError: (e) => toast.error(t("Search test failed: {error}", { error: e.message })),
  });

  const saving =
    pythonSave.isPending ||
    pythonDetect.isPending ||
    trafficSave.isPending ||
    bindingSave.isPending ||
    webSearchSave.isPending;
  const savingKey = braveKeySave.isPending;
  const savingTavilyKey = tavilyKeySave.isPending;
  const savingKeenableKey = keenableKeySave.isPending;
  const savingProxy = proxySave.isPending;
  const savingGlobalProxy = globalProxySave.isPending;
  const savingWorkers = workersSave.isPending;
  const testing = searchTest.isPending;
  const testingGlobalProxy = globalProxyTest.isPending;

  // brave-free selected but no key stored and none being entered → tool stays off.
  const braveNeedsKey = webSearch && backend === "brave-free" && !braveKeySet;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 md:gap-5">
      <div className="min-w-0">
        <PageTitle>{t("System settings")}</PageTitle>
        <p className="mt-2 max-w-3xl text-[14.5px] text-muted-foreground">{t("Global runtime switches.")}</p>
      </div>
      {!loaded && settingsQuery.isError && (
        <ReadErrorNotice error={settingsQuery.error} onRetry={() => void settingsQuery.refetch()} />
      )}

      {/* Section nav on the left (a scrolling strip on smaller screens), every setting in one panel on the right.
          Each section keeps its own save button: the settings save separately, as before. */}
      <div className="grid items-start gap-4 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-5">
        <SectionNav panelRef={panelRef} />

        {/* From lg up the panel scrolls inside itself so the nav beside it stays in view. */}
        <Card
          ref={panelRef}
          className="min-w-0 gap-0 px-4 py-1 sm:px-[22px] lg:h-[calc(100vh-13.5rem)] lg:min-h-[28rem] lg:overflow-y-auto lg:scrollbar-thin lg:scrollbar-track-transparent"
        >
          <SettingsSection
            sectionKey="capture"
            icon={ActivityIcon}
            title={t("Traffic capture")}
            description={
              <>
                <p>
                  {t(
                    "When enabled, every agent's HTTP traffic is stored in full through the recording proxy, and agents are injected with the traffic_search / traffic_get tools and proxy configuration (the prompt includes proxy notes).",
                  )}
                </p>
                <p>
                  {rich(
                    t(
                      "When off (default) no traffic is recorded: the agent does <b>not</b> receive proxy configuration or traffic tools, and the prompt contains <b>no</b> proxy-related content. Agents are rebuilt immediately after switching.",
                    ),
                  )}
                </p>
              </>
            }
          >
            <ToggleRow
              id="traffic-capture"
              label={
                trafficCapture
                  ? t("On · recording traffic and injecting proxy")
                  : t("Off · no recording, no proxy injection")
              }
              checked={trafficCapture}
              disabled={!loaded || saving}
              onChange={toggleTraffic}
            />
            {loaded && !trafficCapture && (
              <Hint tone="warn">
                {t(
                  "Traffic capture is off: findings stay recorded, but captured HTTP traffic is required for provable findings.",
                )}
              </Hint>
            )}
          </SettingsSection>

          <SettingsSection
            sectionKey="retention"
            icon={EraserIcon}
            title={t("Traffic retention")}
            description={
              <p>
                {t(
                  "Delete recorded HTTP traffic older than the retention window to bound disk growth. Findings keep their bound evidence copies. 0 keeps traffic forever.",
                )}
              </p>
            }
          >
            <div className="grid gap-1.5">
              <FieldLabel htmlFor="traffic-retention">{t("Retention (days)")}</FieldLabel>
              <div className={FIELD_ROW_CLASS}>
                <Input
                  id="traffic-retention"
                  type="number"
                  min={0}
                  className={cn(FIELD_INPUT_CLASS, "sm:w-40")}
                  value={trafficRetention}
                  disabled={!loaded || savingRetention || pruning}
                  onChange={(e) => dispatch({ type: "retentionChanged", value: e.target.value })}
                />
                <Button
                  className={FIELD_BUTTON_CLASS}
                  disabled={!loaded || savingRetention || pruning}
                  onClick={saveRetention}
                >
                  {savingRetention ? t("Saving…") : t("Save")}
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <Button
                variant="outline"
                className={FIELD_BUTTON_CLASS}
                disabled={!loaded || savingRetention || pruning}
                onClick={() => prune.mutate()}
              >
                <EraserIcon />
                {pruning ? t("Pruning…") : t("Prune now")}
              </Button>
              <span className="text-[12.5px] text-muted-foreground">
                {t("Prune now uses the saved retention window.")}
              </span>
            </div>
          </SettingsSection>

          <NoiseProfileCard />
          <DNSLogCard />
          <SSRFVerificationCard />

          <SettingsSection
            sectionKey="binding"
            icon={LinkIcon}
            title={t("Agent traffic binding")}
            description={
              <div id="agent-traffic-binding-description" className="grid gap-1.5">
                <p>
                  {rich(
                    t(
                      "Off by default. When enabled, the report agent triggered on vulnerability creation reviews existing HTTP requests/responses and links the matching traffic before writing the report. <b>Reading packets and the extra tool calls increase token consumption.</b>",
                    ),
                  )}
                </p>
                <p>
                  {t(
                    "Reporting still works for TCP, uncaptured traffic, or when no traffic matches. This switch does not affect traffic capture, manual binding, or viewing saved evidence. It takes effect for the next round of agents; once disabled, new automatic bindings are rejected immediately.",
                  )}
                </p>
              </div>
            }
          >
            <ToggleRow
              id="agent-traffic-binding"
              describedBy="agent-traffic-binding-description"
              label={t("Automatic agent traffic binding")}
              help={
                agentTrafficBinding ? t("On · increases token consumption") : t("Off · manual binding still available")
              }
              checked={agentTrafficBinding}
              disabled={!loaded || saving}
              onChange={toggleAgentTrafficBinding}
            />
          </SettingsSection>

          <SettingsSection
            sectionKey="proxy"
            icon={GlobeIcon}
            title={t("Global proxy")}
            description={
              <>
                <p>
                  {rich(
                    t(
                      "All agents' <b>target traffic</b> egresses through this proxy (hide the source IP / use a jump host). Supports <b>http / https / socks5</b>, optionally with <code>user:pass</code> authentication. Empty = direct connection.",
                    ),
                  )}
                </p>
                <p>
                  {rich(
                    t(
                      "With <b>traffic capture</b> on, it acts as the recording proxy's <b>upstream</b> (traffic is still stored in full, then egresses through this proxy); with capture off, it is injected directly into the agent's bash / WebFetch egress. Independent of the web search proxy and the LLM proxy.",
                    ),
                  )}
                </p>
                <p>
                  {rich(
                    t(
                      "<b>Note</b>: with <b>capture off</b>, socks5 relies on each CLI tool honoring <code>ALL_PROXY</code> (curl works; some tools may ignore it). If you mainly use socks5, enable traffic capture — on that path the MITM does the dialing itself, invisible to tools and reliably effective.",
                    ),
                  )}
                </p>
              </>
            }
          >
            <div className="grid gap-1.5">
              <FieldLabel htmlFor="global-proxy">{t("Proxy address")}</FieldLabel>
              <div className={FIELD_ROW_CLASS}>
                <Input
                  id="global-proxy"
                  autoComplete="off"
                  className={cn(FIELD_INPUT_CLASS, "font-mono")}
                  placeholder={t("socks5://user:pass@host:1080 or http://host:port (empty = direct)")}
                  value={globalProxyInput}
                  disabled={!loaded || savingGlobalProxy}
                  onChange={(e) => dispatch({ type: "globalProxyChanged", value: e.target.value })}
                />
                <Button
                  type="button"
                  variant="outline"
                  className={FIELD_BUTTON_CLASS}
                  onClick={() => globalProxyTest.mutate()}
                  disabled={!loaded || testingGlobalProxy || !globalProxyInput.trim()}
                >
                  <PlugZapIcon />
                  {testingGlobalProxy ? t("Testing…") : t("Test connection")}
                </Button>
                <Button
                  type="button"
                  className={FIELD_BUTTON_CLASS}
                  onClick={() => globalProxySave.mutate()}
                  disabled={!loaded || savingGlobalProxy}
                >
                  {t("Save")}
                </Button>
              </div>
              <Hint>
                {globalProxyInput.trim()
                  ? t("Configured · all target traffic egresses through this proxy")
                  : t("Not configured · target traffic egresses directly")}
              </Hint>
            </div>
          </SettingsSection>

          <SettingsSection
            sectionKey="constraints"
            icon={ShieldCheckIcon}
            title={t("Operation constraints")}
            description={
              <>
                <p>
                  {rich(
                    t(
                      'When enabled, each task\'s <b>operation constraints</b> (the allow/deny entries maintained under "Operation constraints" in the task overview) are spliced into the corresponding agent\'s system prompt to bound the exploration scope (e.g. "only test the current port", "no brute forcing").',
                    ),
                  )}
                </p>
                <p>
                  {rich(
                    t(
                      "You can control injection into the <b>planner</b> and the <b>worker</b> separately; both are on by default. Switching takes effect immediately (read on the next turn) without rebuilding agents. When off, the agent no longer sees the constraints.",
                    ),
                  )}
                </p>
              </>
            }
          >
            <div className="grid gap-2.5 sm:grid-cols-2">
              <ToggleRow
                id="inject-planner"
                label={injectPlanner ? t("Inject into planner · On") : t("Inject into planner · Off")}
                checked={injectPlanner}
                disabled={!loaded}
                onChange={toggleInjectPlanner}
              />
              <ToggleRow
                id="inject-worker"
                label={injectWorker ? t("Inject into worker · On") : t("Inject into worker · Off")}
                checked={injectWorker}
                disabled={!loaded}
                onChange={toggleInjectWorker}
              />
            </div>
          </SettingsSection>

          <SettingsSection
            sectionKey="experimental"
            icon={FlaskConicalIcon}
            title={t("Experimental")}
            description={
              <p>
                {t(
                  "Mechanisms still being validated, off by default. They may change agent behavior or affect stability; enable only after understanding the impact.",
                )}
              </p>
            }
          >
            <ToggleRow
              id="noa-compaction"
              label={noaCompaction ? t("noa context compaction · On") : t("noa context compaction · Off")}
              help={rich(
                t(
                  "<b>noa context compaction</b>: the model actively compacts long conversation history (norma v0.4.0). When enabled, the four agent types integrated into the platform (<b>planner / worker / main agent / chat</b>) switch to noa-managed context in place of the built-in compaction, and the pre-compaction originals are archived under the task working directory for later review. Switching takes effect immediately (for runs started afterwards) without rebuilding agents; when disabled, the built-in compaction is restored immediately.",
                ),
              )}
              checked={noaCompaction}
              disabled={!loaded}
              onChange={toggleNoaCompaction}
            />
          </SettingsSection>

          <SettingsSection
            sectionKey="web-search"
            icon={SearchIcon}
            title={t("Web search")}
            description={
              <>
                <p>
                  {rich(
                    t(
                      "This is the web search <b>master switch + source config</b>. Only when it is enabled can <b>each agent's config</b> separately choose whether to enable <b>web_search</b> (returns only titles/links/snippets without fetching bodies; fetching is handled by WebFetch). Web search does <b>not</b> go through the recording proxy and is independent of traffic capture.",
                    ),
                  )}
                </p>
                <p>
                  {rich(
                    t(
                      "Sources: <b>DuckDuckGo (ddgs)</b> (no key needed), <b>Brave (free tier)</b> (requires a Brave API Key), <b>Tavily</b> (requires a Tavily API Key) or <b>DeepSeek</b> (reuses the current LLM config). When the master switch is off, the per-agent web search switches are unavailable.",
                    ),
                  )}
                </p>
              </>
            }
          >
            <ToggleRow
              id="web-search"
              label={t("Web search")}
              help={
                webSearch
                  ? t("Master switch on · can be enabled per agent config")
                  : t("Off · agents cannot enable web search")
              }
              checked={webSearch}
              disabled={!loaded || saving}
              onChange={(v) => {
                dispatch({ type: "webSearchChanged", patch: { enabled: v } }); // optimistic
                webSearchSave.mutate({ web_search_enabled: v });
              }}
            />

            {webSearch && (
              <div className="grid gap-1.5">
                <FieldLabel htmlFor="web-search-backend">{t("Search source")}</FieldLabel>
                <Select
                  value={backend}
                  disabled={!loaded || saving}
                  onValueChange={(v) => {
                    dispatch({ type: "webSearchChanged", patch: { backend: v } }); // optimistic
                    webSearchSave.mutate({ web_search_backend: v });
                  }}
                >
                  <SelectTrigger id="web-search-backend" className="h-10! w-full rounded-[10px] sm:w-80">
                    <SelectValue placeholder={t("Choose a source")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ddgs">{t("DuckDuckGo (ddgs · free, no key)")}</SelectItem>
                    <SelectItem value="brave-free">{t("Brave (free tier · requires key)")}</SelectItem>
                    <SelectItem value="tavily">{t("Tavily (requires key)")}</SelectItem>
                    <SelectItem value="keenable">{t("Keenable (keyless, optional key)")}</SelectItem>
                    <SelectItem value="deepseek">{t("DeepSeek (official)")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            {webSearch && backend === "deepseek" && (
              <div className="grid gap-2 rounded-xl bg-amber-500/8 px-3.5 py-3 ring-1 ring-amber-500/30 ring-inset">
                <p className="flex items-center gap-2 font-semibold text-sm">
                  <TriangleAlertIcon aria-hidden className="size-4 text-amber-600 dark:text-amber-400" />
                  {t("DeepSeek official web search")}
                </p>
                <p className="text-[12.5px] text-muted-foreground leading-relaxed">
                  {rich(
                    t(
                      "This source directly reuses the <b>currently active LLM config</b>. It therefore supports <b>official DeepSeek models only</b>, and that config <b>must use the anthropic protocol</b> — DeepSeek's OpenAI-protocol endpoint does not support server-side search. This source may stop working after switching LLM configs.",
                    ),
                  )}
                </p>
                <p className="text-[12.5px] text-muted-foreground leading-relaxed">
                  {rich(
                    t(
                      "Unlike other sources, the search runs <b>server-side on DeepSeek</b>: each search consumes an extra model call (incurring token costs), search requests <b>do not go through the egress proxy above</b> and are <b>not recorded as traffic</b>; results contain <b>titles and links only</b> (no snippets); use WebFetch when you need the page body.",
                    ),
                  )}
                </p>
                <p className="text-[12.5px] text-muted-foreground leading-relaxed">
                  {t(
                    'Verify these conditions yourself; the system does not block on them. Use the "Test search" button below to run a real search and check.',
                  )}
                </p>
              </div>
            )}

            {webSearch && backend === "brave-free" && (
              <div className="grid gap-1.5">
                <FieldLabel htmlFor="brave-key">
                  Brave Search API Key
                  {braveKeySet && <ConfiguredBadge />}
                </FieldLabel>
                <div className={FIELD_ROW_CLASS}>
                  <Input
                    id="brave-key"
                    type="password"
                    autoComplete="off"
                    className={FIELD_INPUT_CLASS}
                    placeholder={braveKeySet ? t("Configured (leave empty to keep)") : t("Enter Brave API Key")}
                    value={braveKeyInput}
                    disabled={!loaded || savingKey}
                    onChange={(e) => dispatch({ type: "apiKeyInputChanged", provider: "brave", input: e.target.value })}
                  />
                  <Button
                    type="button"
                    className={FIELD_BUTTON_CLASS}
                    onClick={() => braveKeySave.mutate()}
                    disabled={!loaded || savingKey || braveKeyInput.trim() === ""}
                  >
                    {t("Save")}
                  </Button>
                </div>
                {braveNeedsKey && (
                  <Hint tone="warn">
                    {t(
                      "Brave is selected but no key is configured — the search tool stays disabled until you save one.",
                    )}
                  </Hint>
                )}
                <Hint>
                  {t("The free tier allows about 2,000 queries/month. Get a key at https://brave.com/search/api/.")}
                </Hint>
              </div>
            )}

            {webSearch && backend === "tavily" && (
              <div className="grid gap-1.5">
                <FieldLabel htmlFor="tavily-key">
                  Tavily Search API Key
                  {tavilyKeySet && <ConfiguredBadge />}
                </FieldLabel>
                <div className={FIELD_ROW_CLASS}>
                  <Input
                    id="tavily-key"
                    type="password"
                    autoComplete="off"
                    className={FIELD_INPUT_CLASS}
                    placeholder={
                      tavilyKeySet ? t("Configured (leave empty to keep)") : t("Enter Tavily API Key (tvly-…)")
                    }
                    value={tavilyKeyInput}
                    disabled={!loaded || savingTavilyKey}
                    onChange={(e) =>
                      dispatch({ type: "apiKeyInputChanged", provider: "tavily", input: e.target.value })
                    }
                  />
                  <Button
                    type="button"
                    className={FIELD_BUTTON_CLASS}
                    onClick={() => tavilyKeySave.mutate()}
                    disabled={!loaded || savingTavilyKey || tavilyKeyInput.trim() === ""}
                  >
                    {t("Save")}
                  </Button>
                </div>
                {webSearch && backend === "tavily" && !tavilyKeySet && (
                  <Hint tone="warn">
                    {t(
                      "Tavily is selected but no key is configured — the search tool stays disabled until you save one.",
                    )}
                  </Hint>
                )}
                <Hint>{t("Register and get an API key at https://tavily.com.")}</Hint>
              </div>
            )}

            {webSearch && backend === "keenable" && (
              <div className="grid gap-1.5">
                <FieldLabel htmlFor="keenable-key">
                  {t("Keenable Search API Key (optional)")}
                  {keenableKeySet && <ConfiguredBadge />}
                </FieldLabel>
                <div className={FIELD_ROW_CLASS}>
                  <Input
                    id="keenable-key"
                    type="password"
                    autoComplete="off"
                    className={FIELD_INPUT_CLASS}
                    placeholder={
                      keenableKeySet
                        ? t("Configured (leave empty to keep)")
                        : t("Optional: leave empty for the keyless endpoint")
                    }
                    value={keenableKeyInput}
                    disabled={!loaded || savingKeenableKey}
                    onChange={(e) =>
                      dispatch({ type: "apiKeyInputChanged", provider: "keenable", input: e.target.value })
                    }
                  />
                  <Button
                    type="button"
                    className={FIELD_BUTTON_CLASS}
                    onClick={() => keenableKeySave.mutate()}
                    disabled={!loaded || savingKeenableKey || keenableKeyInput.trim() === ""}
                  >
                    {t("Save")}
                  </Button>
                </div>
                <Hint className="leading-relaxed">
                  {rich(
                    t(
                      "Queries leave this instance and go to api.keenable.ai. The request carries <b>X-Keenable-Title: Mantis</b> so the provider can identify the caller. With no key, the public endpoint is rate-limited per IP; a key raises the limit, but the backend works without one.",
                    ),
                  )}
                </Hint>
              </div>
            )}

            {webSearch && (
              <div className="grid gap-1.5">
                <FieldLabel htmlFor="ws-proxy">{t("Egress proxy (optional)")}</FieldLabel>
                <div className={FIELD_ROW_CLASS}>
                  <Input
                    id="ws-proxy"
                    autoComplete="off"
                    className={cn(FIELD_INPUT_CLASS, "font-mono")}
                    placeholder={t("http://host:port or socks5://host:port (empty = direct)")}
                    value={proxyInput}
                    disabled={!loaded || savingProxy}
                    onChange={(e) => dispatch({ type: "webSearchChanged", patch: { proxy: e.target.value } })}
                  />
                  <Button
                    type="button"
                    className={FIELD_BUTTON_CLASS}
                    onClick={() => proxySave.mutate()}
                    disabled={!loaded || savingProxy}
                  >
                    {t("Save")}
                  </Button>
                </div>
                <Hint>
                  {t(
                    "A dedicated egress proxy used only to reach search endpoints (VPN/SOCKS etc.). Unrelated to the traffic-recording MITM proxy; use it to reach endpoints when the network is blocked.",
                  )}
                </Hint>
              </div>
            )}

            {webSearch && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <Button
                  type="button"
                  variant="outline"
                  className={FIELD_BUTTON_CLASS}
                  onClick={() => searchTest.mutate()}
                  disabled={!loaded || testing}
                >
                  <SearchIcon />
                  {testing ? t("Testing…") : t("Test search")}
                </Button>
                <span className="text-[12.5px] text-muted-foreground">
                  {t('Run a real "test" search with the current config (source + proxy + key) to verify it works.')}
                </span>
              </div>
            )}
          </SettingsSection>

          <SettingsSection
            sectionKey="python"
            icon={TerminalIcon}
            title={t("Python interpreter")}
            description={
              <p>
                {rich(
                  t(
                    "Custom <b>script</b> tools run Python with it. Auto-detected at startup (python3 first); you can enter an absolute path to a venv / specific version here; leave empty to auto-detect at runtime.",
                  ),
                )}
              </p>
            }
          >
            <div className={FIELD_ROW_CLASS}>
              <Input
                aria-label={t("Python interpreter")}
                className={cn(FIELD_INPUT_CLASS, "font-mono")}
                placeholder={t("/usr/bin/python3 (empty = auto-detect)")}
                value={pyInterp}
                disabled={!loaded || saving}
                onChange={(e) => dispatch({ type: "runtimeChanged", patch: { pythonInterpreter: e.target.value } })}
              />
              <Button
                variant="outline"
                className={FIELD_BUTTON_CLASS}
                onClick={() => pythonDetect.mutate()}
                disabled={!loaded || saving}
              >
                <RefreshCwIcon />
                {t("Re-detect")}
              </Button>
              <Button className={FIELD_BUTTON_CLASS} onClick={() => pythonSave.mutate()} disabled={!loaded || saving}>
                {t("Save")}
              </Button>
            </div>
          </SettingsSection>

          <SettingsSection
            sectionKey="workers"
            icon={BotIcon}
            title={t("Worker concurrency")}
            description={
              <p>
                {rich(
                  t(
                    "The number of worker agents running concurrently per task (default 3). Higher values mean more parallel probing and higher consumption. Changes <b>apply to tasks started afterwards</b>; running tasks are unaffected.",
                  ),
                )}
              </p>
            }
          >
            <div className="flex items-center gap-2">
              <Input
                type="number"
                min={1}
                aria-label={t("Worker concurrency")}
                className={cn(FIELD_INPUT_CLASS, "w-32 font-mono")}
                placeholder="3"
                value={workers}
                disabled={!loaded || savingWorkers}
                onChange={(e) => dispatch({ type: "runtimeChanged", patch: { workers: e.target.value } })}
              />
              <Button className={FIELD_BUTTON_CLASS} onClick={saveWorkers} disabled={!loaded || savingWorkers}>
                {t("Save")}
              </Button>
            </div>
          </SettingsSection>

          <SettingsSection
            sectionKey="send-key"
            icon={KeyboardIcon}
            title={t("Chat send key")}
            description={
              <>
                <p>
                  {t(
                    "Shared by the main-agent chat inputs on the chat page and task details; takes effect immediately on selection, no saving needed.",
                  )}
                </p>
                <p>
                  {rich(
                    t(
                      "This preference <b>lives only in this browser</b>, does not sync with the account, and must be set again after switching browsers or clearing site data.",
                    ),
                  )}
                </p>
              </>
            }
          >
            <div className="grid gap-1.5">
              <FieldLabel htmlFor="chat-send-mode">{t("Send mode")}</FieldLabel>
              <Select value={sendMode} onValueChange={(v) => setChatSendMode(v as ChatSendMode)}>
                <SelectTrigger id="chat-send-mode" className="h-10! w-full rounded-[10px] sm:w-80">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CHAT_SEND_MODE_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </SettingsSection>
        </Card>
      </div>
    </div>
  );
}

// The sections of the panel, in page order, for the section nav.
const SECTIONS: { key: string; icon: LucideIcon; title: () => string }[] = [
  { key: "capture", icon: ActivityIcon, title: () => t("Traffic capture") },
  { key: "retention", icon: EraserIcon, title: () => t("Traffic retention") },
  { key: "noise", icon: GaugeIcon, title: () => t("Target noise") },
  { key: "dnslog", icon: RadarIcon, title: () => "DNSLog" },
  { key: "ssrf", icon: CrosshairIcon, title: () => t("SSRF verification") },
  { key: "binding", icon: LinkIcon, title: () => t("Agent traffic binding") },
  { key: "proxy", icon: GlobeIcon, title: () => t("Global proxy") },
  { key: "constraints", icon: ShieldCheckIcon, title: () => t("Operation constraints") },
  { key: "experimental", icon: FlaskConicalIcon, title: () => t("Experimental") },
  { key: "web-search", icon: SearchIcon, title: () => t("Web search") },
  { key: "python", icon: TerminalIcon, title: () => t("Python interpreter") },
  { key: "workers", icon: BotIcon, title: () => t("Worker concurrency") },
  { key: "send-key", icon: KeyboardIcon, title: () => t("Chat send key") },
];

// SectionNav jumps to a section of the panel and marks the one being read.
function SectionNav({ panelRef }: { panelRef: React.RefObject<HTMLDivElement | null> }) {
  const [active, setActive] = React.useState(SECTIONS[0].key);
  const stripRef = React.useRef<HTMLElement>(null);
  // After a click the clicked section stays marked while the page scrolls to it.
  const lockUntil = React.useRef(0);

  // Scroll spy: the active section is the last one whose top has passed the upper part of the screen.
  React.useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      if (Date.now() < lockUntil.current) return;
      const panel = panelRef.current;
      if (!panel) return;
      // From lg up the panel scrolls itself; below that the page scrolls.
      const inPanel = getComputedStyle(panel).overflowY !== "visible" && panel.scrollHeight > panel.clientHeight + 1;
      const limit = inPanel ? panel.getBoundingClientRect().top + 40 : 140;
      const atBottom = inPanel
        ? panel.scrollTop + panel.clientHeight >= panel.scrollHeight - 4
        : window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      const nodes = panel.querySelectorAll<HTMLElement>("[data-settings-section]");
      let current = SECTIONS[0].key;
      for (const node of nodes) {
        if (node.getBoundingClientRect().top <= limit) current = node.dataset.settingsSection ?? current;
      }
      // At the bottom the last sections can never reach the top: mark the last one.
      if (atBottom && nodes.length) current = nodes[nodes.length - 1].dataset.settingsSection ?? current;
      setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    const panel = panelRef.current;
    panel?.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      panel?.removeEventListener("scroll", onScroll);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [panelRef]);

  // On the scrolling strip (small screens), keep the active button in view.
  React.useEffect(() => {
    const strip = stripRef.current;
    const button = strip?.querySelector<HTMLElement>(`[data-section-key="${active}"]`);
    if (!strip || !button || strip.scrollWidth <= strip.clientWidth) return;
    strip.scrollTo({ left: button.offsetLeft - 8, behavior: "smooth" });
  }, [active]);

  return (
    <Card className="gap-0 p-0 lg:max-h-[calc(100vh-13.5rem)] lg:overflow-y-auto">
      <nav
        ref={stripRef}
        aria-label={t("Sections")}
        className="flex gap-1 overflow-x-auto p-2 scrollbar-thin scrollbar-track-transparent lg:grid lg:overflow-visible"
      >
        {SECTIONS.map((s) => (
          <button
            key={s.key}
            type="button"
            data-section-key={s.key}
            aria-current={active === s.key ? "true" : undefined}
            className={cn(
              "flex min-h-[42px] flex-none items-center gap-2.5 rounded-[10px] px-3 text-start font-semibold text-muted-foreground text-sm transition-colors hover:bg-muted hover:text-foreground",
              "aria-[current]:bg-sidebar aria-[current]:text-white aria-[current]:[&_svg]:text-primary dark:aria-[current]:ring-1 dark:aria-[current]:ring-white/10",
            )}
            onClick={() => {
              setActive(s.key);
              lockUntil.current = Date.now() + 1000;
              document.getElementById(sectionAnchor(s.key))?.scrollIntoView({
                behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
                block: "start",
              });
            }}
          >
            <s.icon aria-hidden className="size-[17px] flex-none" />
            <span className="whitespace-nowrap lg:whitespace-normal">{s.title()}</span>
          </button>
        ))}
      </nav>
    </Card>
  );
}

// ConfiguredBadge marks an API key that is stored on the server; the key itself is never shown.
function ConfiguredBadge() {
  return (
    <span className="ml-1 inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-px font-semibold text-[11.5px] text-emerald-700 dark:text-emerald-300">
      <span className="size-1.5 rounded-full bg-emerald-500" />
      {t("Configured")}
    </span>
  );
}

function DNSLogCard() {
  const [saved, setSaved] = React.useState<Awaited<ReturnType<typeof api.dnslogSettings>> | null>(null);
  const [form, setForm] = React.useState({ enabled: false, server: "", domain: "" });
  const [token, setToken] = React.useState<string | undefined>();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const apply = React.useCallback((value: Awaited<ReturnType<typeof api.dnslogSettings>>) => {
    setSaved(value);
    setForm({ enabled: value.enabled, server: value.server, domain: value.domain });
    setToken(undefined);
    setError("");
  }, []);
  const load = React.useCallback(() => {
    setBusy(true);
    api
      .dnslogSettings()
      .then(apply)
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  }, [apply]);
  React.useEffect(load, [load]);
  const dirty =
    !saved ||
    token !== undefined ||
    form.enabled !== saved.enabled ||
    form.server !== saved.server ||
    form.domain !== saved.domain;
  const save = async () => {
    setBusy(true);
    try {
      apply(await api.setDNSLogSettings({ ...form, token }));
      toast.success(t("Saved"));
    } catch (e) {
      toast.error(t("Operation failed: {error}", { error: (e as Error).message }));
    } finally {
      setBusy(false);
    }
  };
  const test = async () => {
    setBusy(true);
    try {
      await api.testDNSLog();
      toast.success(t("Success"));
    } catch (e) {
      toast.error(t("Operation failed: {error}", { error: (e as Error).message }));
    } finally {
      setBusy(false);
    }
  };
  return (
    <SettingsSection sectionKey="dnslog" icon={RadarIcon} data-testid="dnslog-settings" title="DNSLog (Interactsh)">
      {error && (
        <p role="alert" className="break-words text-destructive text-sm">
          {error}
        </p>
      )}
      {!saved && (
        <div>
          <Button variant="outline" className={FIELD_BUTTON_CLASS} disabled={busy} onClick={load}>
            {busy ? t("Loading…") : t("Reload")}
          </Button>
        </div>
      )}
      <ToggleRow
        id="dnslog-enabled"
        label={t("Enable")}
        checked={form.enabled}
        disabled={!saved || busy}
        onChange={(enabled) => setForm({ ...form, enabled })}
      />
      <div className="grid gap-x-3 gap-y-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <FieldLabel htmlFor="dnslog-server">{t("URL")}</FieldLabel>
          <Input
            id="dnslog-server"
            className={cn(FIELD_INPUT_CLASS, "font-mono")}
            value={form.server}
            placeholder="https://dnslog.example.com"
            disabled={!saved || busy}
            onChange={(e) => setForm({ ...form, server: e.target.value })}
          />
        </div>
        <div className="grid gap-1.5">
          <FieldLabel htmlFor="dnslog-domain">{t("Domain")}</FieldLabel>
          <Input
            id="dnslog-domain"
            className={cn(FIELD_INPUT_CLASS, "font-mono")}
            value={form.domain}
            placeholder="callbacks.example.com"
            disabled={!saved || busy}
            onChange={(e) => setForm({ ...form, domain: e.target.value })}
          />
        </div>
      </div>
      <div className="grid gap-1.5">
        <FieldLabel htmlFor="dnslog-token">{t("Token")}</FieldLabel>
        <div className="flex gap-2">
          <Input
            id="dnslog-token"
            type="password"
            autoComplete="new-password"
            className={FIELD_INPUT_CLASS}
            value={token ?? ""}
            placeholder={token === undefined && saved?.token_set ? t("Configured") : ""}
            disabled={!saved || busy}
            onChange={(e) => setToken(e.target.value)}
          />
          <Button
            variant="outline"
            className={FIELD_BUTTON_CLASS}
            disabled={!saved || busy}
            onClick={() => setToken("")}
          >
            {t("Clear")}
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button className={FIELD_BUTTON_CLASS} disabled={!saved || busy || !dirty} onClick={() => void save()}>
          {t("Save")}
        </Button>
        <Button
          variant="outline"
          className={FIELD_BUTTON_CLASS}
          disabled={!saved?.enabled || busy || dirty}
          onClick={() => void test()}
        >
          <PlugZapIcon />
          {t("Test connection")}
        </Button>
      </div>
    </SettingsSection>
  );
}
