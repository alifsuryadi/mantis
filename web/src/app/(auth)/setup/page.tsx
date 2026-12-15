"use client";

import { useEffect, useReducer } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { auth } from "@/lib/auth";

import { AUTH_SUBMIT_CLASS, AuthHeading, AuthShell } from "../_components/auth-shell";
import { initialSetupPageState, setupPageReducer } from "./_state/setup-page.reducer";

export default function SetupPage() {
  const router = useRouter();
  const [state, dispatch] = useReducer(setupPageReducer, initialSetupPageState);
  const { password, confirm, setupToken } = state.form;
  // when the initialization state cannot be fetched, do not default to "not initialized" — that would show the setup form to an
  // instance that already has a password, and following it would overwrite the original. Close the entrance instead.
  const { checking, unavailable, submitting: loading, error } = state.status;

  useEffect(() => {
    api
      .authStatus()
      .then(({ initialized }) => {
        if (initialized) router.replace("/login");
      })
      .catch((err) => {
        dispatch({
          type: "statusCheckFailed",
          error: err instanceof Error ? err.message : t("Unable to connect to the backend service"),
        });
      })
      .finally(() => dispatch({ type: "statusChecked" }));
  }, [router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (password !== confirm) {
      dispatch({ type: "validationFailed", error: t("The two passwords do not match") });
      return;
    }
    if (password.length < 12) {
      dispatch({ type: "validationFailed", error: t("Password must be at least 12 characters") });
      return;
    }
    dispatch({ type: "submitStarted" });
    try {
      const { token } = await api.initPassword(password, setupToken.trim());
      auth.setToken(token);
      router.replace("/function/tasks");
    } catch (err) {
      dispatch({ type: "submitFailed", error: err instanceof Error ? err.message : t("Initialization failed") });
    } finally {
      dispatch({ type: "submitFinished" });
    }
  }

  if (checking) return null;

  return (
    <AuthShell>
      <AuthHeading title={unavailable ? t("Cannot confirm initialization state") : t("Set initial password")}>
        {unavailable
          ? t(
              "The backend or database is temporarily unavailable. To avoid overwriting a password already set on this instance, setup is temporarily closed — restore the service and try again.",
            )
          : t(
              "First time using Mantis? Enter the setup token from the server log, then set a login password for the account (at least 12 characters)",
            )}
      </AuthHeading>
      {unavailable ? (
        <div className="flex flex-col gap-4">
          {error && <p className="text-center text-sm text-destructive">{error}</p>}
          <Button type="button" size="lg" className={AUTH_SUBMIT_CLASS} onClick={() => window.location.reload()}>
            {t("Retry")}
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="setup-token">{t("Setup token")}</Label>
            <Input
              id="setup-token"
              value={setupToken}
              onChange={(e) => dispatch({ type: "formFieldChanged", patch: { setupToken: e.target.value } })}
              placeholder={t("Printed in the server log at startup")}
              autoFocus
              autoComplete="off"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">{t("New password")}</Label>
            <Input
              id="password"
              type="password"
              value={password}
              onChange={(e) => dispatch({ type: "formFieldChanged", patch: { password: e.target.value } })}
              placeholder={t("At least 12 characters")}
              autoComplete="new-password"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="confirm">{t("Confirm password")}</Label>
            <Input
              id="confirm"
              type="password"
              value={confirm}
              onChange={(e) => dispatch({ type: "formFieldChanged", patch: { confirm: e.target.value } })}
              placeholder={t("Enter the password again")}
              autoComplete="new-password"
            />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button
            type="submit"
            size="lg"
            className={AUTH_SUBMIT_CLASS}
            disabled={loading || !setupToken.trim() || !password || !confirm}
          >
            {loading ? t("Saving...") : t("Set password and sign in")}
          </Button>
          <p className="rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            {t(
              "Traffic capture is off by default. Enable it in System settings after setup if you need provable HTTP findings — captured traffic is required for findings to prove goals.",
            )}
          </p>
        </form>
      )}
    </AuthShell>
  );
}
