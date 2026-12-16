"use client";

import { Moon, Sun } from "lucide-react";

import { Button } from "@/components/ui/button";
import { t } from "@/i18n";
import { persistPreference } from "@/lib/preferences/preferences-storage";
import { cn } from "@/lib/utils";
import { usePreferencesStore } from "@/stores/preferences/preferences-provider";

// One-click switch between light and night. "System" stays available in the preferences panel.
export function ThemeToggle({ className }: { readonly className?: string }) {
  const resolved = usePreferencesStore((s) => s.resolvedThemeMode);
  const setThemeMode = usePreferencesStore((s) => s.setThemeMode);
  const next = resolved === "dark" ? "light" : "dark";
  const label = `${t("Theme Mode")}: ${next === "dark" ? t("Dark") : t("Light")}`;

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={cn("text-muted-foreground hover:text-foreground", className)}
      aria-label={label}
      title={label}
      onClick={() => {
        setThemeMode(next);
        void persistPreference("theme_mode", next);
      }}
    >
      {resolved === "dark" ? <Sun /> : <Moon />}
    </Button>
  );
}
