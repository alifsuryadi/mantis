"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { GaugeIcon, RefreshCwIcon } from "lucide-react";
import { toast } from "sonner";

import { CONSOLE_TABLE_CLASS } from "@/components/console-ui";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { refreshQueries } from "@/lib/query/client";
import { queryKeys } from "@/lib/query/keys";
import type { NoiseProfileName, NoiseStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

import { FieldLabel, Hint, SettingsSection } from "./_components/section";

// Mirrors egress.Profiles in egress/egress.go; the jitter of one send is
// min(Jitter/RPS, 250 ms).
const profiles: { value: NoiseProfileName; label: string; limits: string }[] = [
  { value: "off", label: t("Off"), limits: t("Off: requests and their timing are unchanged, and nothing is counted.") },
  {
    value: "quiet",
    label: t("Quiet"),
    limits: t(
      "2 req/s per host (burst 4), 1 in flight per host, 8 overall, jitter up to 250 ms, identical GETs of a task cached 60 s, up to 3 retries on 429/503.",
    ),
  },
  {
    value: "balanced",
    label: t("Balanced"),
    limits: t(
      "5 req/s per host (burst 10), 2 in flight per host, 16 overall, jitter up to 40 ms, identical GETs of a task cached 30 s, up to 3 retries on 429/503.",
    ),
  },
  {
    value: "aggressive",
    label: t("Aggressive"),
    limits: t(
      "20 req/s per host (burst 40), 4 in flight per host, 32 overall, jitter up to 5 ms, identical GETs of a task cached 10 s, up to 2 retries on 429/503.",
    ),
  },
];

function validNoiseStatus(status: NoiseStatus) {
  if (!status || !profiles.some((profile) => profile.value === status.profile) || !Array.isArray(status.hosts)) {
    throw new Error(t("Invalid noise status response."));
  }
  return status;
}

// NoiseProfileCard (a section of the settings panel) sets the target noise profile and shows the per-host
// counters of the current minute.
export function NoiseProfileCard() {
  const queryClient = useQueryClient();
  const noise = useQuery({ queryKey: queryKeys.noiseStatus(), queryFn: api.noiseStatus, select: validNoiseStatus });

  const save = useMutation({
    mutationFn: (value: NoiseProfileName) => api.setSettings({ noise_profile: value }),
    onSuccess: (_, value) => {
      void refreshQueries(queryClient, { queryKey: queryKeys.settings(), refetchType: "none" });
      toast.success(
        t("Noise profile set to {profile}", { profile: profiles.find((p) => p.value === value)?.label ?? value }),
      );
      return noise.refetch();
    },
    onError: (e) => toast.error(t("Save failed: {error}", { error: e.message })),
  });
  const saving = save.isPending;

  const status = noise.data ?? null;
  const loading = noise.isFetching;
  const ready = !loading && noise.isSuccess;
  const failed = !loading && noise.isError;
  const current = profiles.find((p) => p.value === status?.profile);
  return (
    <SettingsSection
      sectionKey="noise"
      icon={GaugeIcon}
      title={t("Target noise")}
      description={
        <p>
          {t(
            "Paces the requests Mantis itself sends to targets (WebFetch, http custom tools, the enrich probe) and sets the low-and-slow guidance in agent prompts. With traffic capture on, Bash commands that use the proxy (curl, wget, python-requests…) are paced too, by rate and jitter only: the in-flight, cache and retry limits apply to Mantis's own requests. Raw scanners such as nmap, and commands that bypass the proxy, are not paced; this is best effort, not a security boundary. This setting takes precedence over ARTEX_NOISE_PROFILE and applies to the next request.",
          )}
        </p>
      }
    >
      <div className="grid gap-1.5">
        <FieldLabel htmlFor="noise-profile">{t("Profile")}</FieldLabel>
        <Select
          value={status?.profile ?? ""}
          disabled={!ready || saving}
          onValueChange={(v) => save.mutate(v as NoiseProfileName)}
        >
          <SelectTrigger id="noise-profile" className="h-10! w-full rounded-[10px] sm:w-64">
            <SelectValue placeholder={loading ? t("Loading…") : t("Noise status unavailable")} />
          </SelectTrigger>
          <SelectContent>
            {profiles.map((p) => (
              <SelectItem key={p.value} value={p.value}>
                {p.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {current && <Hint>{current.limits}</Hint>}
      </div>
      {failed && (
        <p className="text-[12.5px] text-destructive" role="alert">
          {t("Failed to load the noise counters: {error}", { error: noise.error.message })}
        </p>
      )}
      {status && !ready && (
        <p className="text-[12.5px] text-muted-foreground" role="status">
          {t("Showing the last successfully loaded noise profile and counters.")}
        </p>
      )}
      <div className="grid gap-2">
        <div className="flex items-center justify-between gap-4">
          <span className="font-semibold text-[13px]">
            {status && !ready ? t("Last available host counters") : t("Hosts, current minute")}
          </span>
          <Button
            variant="outline"
            size="sm"
            className="h-8 rounded-[9px] text-[12.5px]"
            onClick={() => void noise.refetch()}
            disabled={loading || saving}
          >
            <RefreshCwIcon data-icon="inline-start" className={loading ? "animate-spin" : undefined} />
            {t("Refresh")}
          </Button>
        </div>
        {status?.hosts.length ? (
          <div className="overflow-x-auto rounded-xl ring-1 ring-border ring-inset">
            <Table aria-label={t("Noise counters per host")} className={cn(CONSOLE_TABLE_CLASS, "min-w-[34rem]")}>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("Host")}</TableHead>
                  <TableHead className="text-right">RPM</TableHead>
                  <TableHead className="text-right">{t("Peak RPM")}</TableHead>
                  <TableHead className="text-right">{t("In flight (peak)")}</TableHead>
                  <TableHead className="text-right">{t("Duplicates")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {status.hosts.map((h) => (
                  <TableRow key={h.host}>
                    <TableCell className="max-w-48 truncate font-mono text-[12.5px]" title={h.host}>
                      {h.host}
                    </TableCell>
                    <TableCell className="text-right text-[13px] tabular-nums">{h.rpm}</TableCell>
                    <TableCell className="text-right text-[13px] tabular-nums">{h.peak_rpm}</TableCell>
                    <TableCell className="text-right text-[13px] tabular-nums">
                      {h.inflight} ({h.peak_inflight})
                    </TableCell>
                    <TableCell className="text-right text-[13px] tabular-nums">{h.duplicates_avoided}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : ready && status ? (
          <p className="text-muted-foreground text-sm">
            {status.profile === "off" ? t("Off counts no request.") : t("No paced request yet.")}
          </p>
        ) : null}
      </div>
    </SettingsSection>
  );
}
