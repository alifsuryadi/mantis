"use client";

import * as React from "react";

import { CrosshairIcon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

import {
  FIELD_BUTTON_CLASS,
  FIELD_INPUT_CLASS,
  FIELD_ROW_CLASS,
  FieldLabel,
  Hint,
  SettingsSection,
} from "./_components/section";

export function SSRFVerificationCard() {
  const [url, setURL] = React.useState("");
  const [saved, setSaved] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const load = React.useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const config = await api.ssrfVerification();
      setURL(config.url);
      setSaved(config.url);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);
  React.useEffect(() => {
    void load();
  }, [load]);
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const config = await api.setSSRFVerification(url);
      setURL(config.url);
      setSaved(config.url);
      toast.success(t("Saved"));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <SettingsSection
      sectionKey="ssrf"
      icon={CrosshairIcon}
      data-testid="ssrf-verification-settings"
      title={t("SSRF verification")}
      description={
        <p>
          {t(
            "Use the exact HTTP(S) verification URL required by your SRC program. This global setting applies to new agent runs, including tasks for other programs. Clear it to restore default behavior.",
          )}
        </p>
      }
    >
      <div className="grid gap-1.5">
        <FieldLabel htmlFor="ssrf-verification-url">{t("Verification URL")}</FieldLabel>
        <div className={FIELD_ROW_CLASS}>
          <Input
            id="ssrf-verification-url"
            type="url"
            className={cn(FIELD_INPUT_CLASS, "font-mono")}
            value={url}
            maxLength={2048}
            placeholder="https://verify.example/ssrf"
            disabled={busy || saved === null}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setURL(e.target.value)}
          />
          {saved === null ? (
            <Button variant="outline" className={FIELD_BUTTON_CLASS} onClick={load} disabled={busy}>
              {t("Reload")}
            </Button>
          ) : (
            <Button variant="outline" className={FIELD_BUTTON_CLASS} onClick={() => setURL("")} disabled={busy || !url}>
              {t("Clear")}
            </Button>
          )}
          <Button className={FIELD_BUTTON_CLASS} onClick={save} disabled={busy || saved === null || url === saved}>
            {t("Save")}
          </Button>
        </div>
        <Hint>
          {t(
            "The complete URL is shared with agents; do not include credentials. Saving does not contact the URL or verify SSRF. This guides agents, not network access controls.",
          )}
        </Hint>
        <Hint>
          {t(
            "LLM recording may retain this URL in request history. Clearing this setting does not delete past recordings.",
          )}
        </Hint>
      </div>
      {error && (
        <p role="alert" className="break-words text-destructive text-sm">
          {error}
        </p>
      )}
    </SettingsSection>
  );
}
