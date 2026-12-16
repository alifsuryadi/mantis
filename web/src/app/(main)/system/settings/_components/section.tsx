import type * as React from "react";

import type { LucideIcon } from "lucide-react";

import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

// Building blocks of the System settings panel: titled sections split by a rule, switch rows and field styles.

// Inputs of the settings panel: a little taller and rounder than the default, as in the console forms.
export const FIELD_INPUT_CLASS = "h-10 rounded-[10px]";
// Buttons beside an input or under a section.
export const FIELD_BUTTON_CLASS = "h-10 shrink-0 rounded-[10px] px-3.5 font-bold text-[13px]";
// An input with its buttons: stacked on phones, one row from sm up.
export const FIELD_ROW_CLASS = "flex flex-col gap-2 sm:flex-row sm:items-center";

// The id of a section's anchor, for the section nav.
export const sectionAnchor = (key: string) => `settings-${key}`;

export function SettingsSection({
  sectionKey,
  icon: Icon,
  title,
  description,
  children,
  className,
  ...rest
}: {
  sectionKey: string;
  icon: LucideIcon;
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
} & Omit<React.ComponentProps<"section">, "title" | "children" | "id">) {
  return (
    <section
      id={sectionAnchor(sectionKey)}
      data-settings-section={sectionKey}
      className={cn("scroll-mt-24 border-t py-5 first:border-t-0 lg:scroll-mt-1", className)}
      {...rest}
    >
      <h3 className="flex items-center gap-2 font-bold text-[15px]">
        <Icon aria-hidden className="size-4 text-muted-foreground" />
        {title}
      </h3>
      {description && (
        <div className="mt-1 grid gap-1.5 text-[13px] text-muted-foreground leading-relaxed [&_b]:font-semibold [&_b]:text-foreground/80 [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:font-mono [&_code]:text-[12px]">
          {description}
        </div>
      )}
      <div className="mt-3.5 grid gap-4">{children}</div>
    </section>
  );
}

// A switch in a bordered row, with its label (and optional help) on the left.
export function ToggleRow({
  id,
  label,
  help,
  checked,
  disabled,
  onChange,
  describedBy,
}: {
  id: string;
  label: React.ReactNode;
  help?: React.ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
  describedBy?: string;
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
      <Switch id={id} aria-describedby={describedBy} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  );
}

// A label above a control.
export function FieldLabel({ htmlFor, children }: { htmlFor?: string; children: React.ReactNode }) {
  return (
    <Label htmlFor={htmlFor} className="font-semibold text-[13px]">
      {children}
    </Label>
  );
}

// A tinted line under a field: amber for a warning, muted otherwise.
export function Hint({ tone, children, className }: { tone?: "warn"; children: React.ReactNode; className?: string }) {
  return (
    <p
      className={cn(
        "text-[12.5px]",
        tone === "warn"
          ? "rounded-xl bg-amber-500/10 px-3.5 py-2.5 text-amber-700 ring-1 ring-amber-500/30 ring-inset dark:text-amber-300"
          : "text-muted-foreground",
        className,
      )}
    >
      {children}
    </p>
  );
}
