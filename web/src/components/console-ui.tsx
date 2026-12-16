import type * as React from "react";

import { cn } from "@/lib/utils";

// Shared pieces of the Mantis console design used by the list pages (Tasks, Findings, …).

// Line tabs: a full-width underline with an orange ink under the active tab. Put LINE_TABS_LIST_CLASS on
// TabsList variant="line" and LINE_TAB_CLASS on each TabsTrigger; an icon in the trigger turns orange when active.
export const LINE_TABS_LIST_CLASS = "h-auto! w-full justify-start gap-1 rounded-none border-b p-0";

export const LINE_TAB_CLASS =
  "h-11 flex-none gap-2 rounded-t-[10px] rounded-b-none px-3.5 font-semibold text-muted-foreground text-sm hover:bg-card/60 hover:text-foreground data-active:text-foreground data-active:[&_svg]:text-primary group-data-horizontal/tabs:after:bottom-[-1px] group-data-horizontal/tabs:after:h-[3px] after:rounded-full after:bg-primary";

// The count bubble inside a line tab; orange-tinted while its tab is active. Renders nothing until loaded.
export function TabCount({ value }: { value: number | null }) {
  if (value === null) return null;
  return (
    <span className="rounded-full bg-muted px-1.5 py-px font-normal text-[11.5px] text-muted-foreground tabular-nums in-data-active:bg-primary/15 in-data-active:text-primary">
      {value}
    </span>
  );
}

// Table look of the console lists: a soft header row, roomy cells and a muted hover. Goes on <Table>.
export const CONSOLE_TABLE_CLASS = cn(
  "text-sm",
  "**:data-[slot='table-head']:h-auto **:data-[slot='table-head']:bg-muted **:data-[slot='table-head']:px-[18px] **:data-[slot='table-head']:py-2.5 **:data-[slot='table-head']:font-semibold **:data-[slot='table-head']:text-[12.5px] **:data-[slot='table-head']:text-muted-foreground",
  "**:data-[slot='table-cell']:px-[18px] **:data-[slot='table-cell']:py-[13px]",
  "[&_tbody_tr]:border-border [&_tbody_tr:hover]:bg-muted/60",
);

// The scroll area around a console table. The table's own wrapper stops scrolling so that this area scrolls
// both ways and a sticky header sticks to it.
export const TABLE_SCROLL_CLASS =
  "min-h-0 flex-1 overflow-auto scrollbar-thin scrollbar-track-transparent [&>[data-slot=table-container]]:overflow-visible";

// HTTP method badge, tinted per method, light and dark.
const METHOD_COLOR: Record<string, string> = {
  GET: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
  POST: "bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300",
  PUT: "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
  PATCH: "bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300",
  DELETE: "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300",
  HEAD: "bg-purple-100 text-purple-700 dark:bg-purple-500/15 dark:text-purple-300",
  OPTIONS: "bg-slate-100 text-slate-600 dark:bg-slate-500/15 dark:text-slate-300",
};

export function MethodBadge({ method }: { method: string }) {
  const m = method.toUpperCase();
  return (
    <span
      className={cn(
        "inline-block shrink-0 rounded-md px-2 py-1 font-mono text-[11px] font-semibold leading-none",
        METHOD_COLOR[m] ?? "bg-muted text-muted-foreground",
      )}
    >
      {m || "—"}
    </span>
  );
}

// Text colours of the severities in the console design, light and dark.
export const SEVERITY_TEXT = {
  critical: "text-[#B8321A] dark:text-[#FF6E52]",
  high: "text-[#CF5A10] dark:text-[#FF9150]",
  medium: "text-[#96701E] dark:text-[#E5B862]",
  low: "text-[#66748C] dark:text-[#A2ADC2]",
} as const;

export type StatCardItem = {
  label: string;
  // null shows a dash, for a figure that has not loaded yet.
  value: React.ReactNode | null;
  // Text colour class for the figure (ignored on the highlighted first card).
  tone?: string;
};

// The row of key figures above a list. The first card is the highlighted navy one; on phones it spans
// both columns. `minWidth` is the smallest card width before the row wraps.
export function StatCards({
  label,
  items,
  minWidth = 170,
}: {
  label: string;
  items: StatCardItem[];
  minWidth?: number;
}) {
  return (
    <section
      aria-label={label}
      className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(var(--stat-min),1fr))] sm:gap-3.5"
      style={{ "--stat-min": `${minWidth}px` } as React.CSSProperties}
    >
      {items.map((card, index) => (
        <div
          key={card.label}
          className={cn(
            "rounded-xl px-4 py-3.5 shadow-sm ring-1 ring-border/70 transition-transform duration-300 hover:-translate-y-0.5 sm:px-[18px] sm:py-4",
            index === 0
              ? "col-span-2 bg-sidebar text-white ring-0 sm:col-span-1 dark:ring-1 dark:ring-white/10"
              : "bg-card",
          )}
        >
          <small
            className={cn(
              "block truncate font-semibold text-[13px]",
              index === 0 ? "text-[#BFC8D9]" : "text-muted-foreground",
            )}
          >
            {card.label}
          </small>
          <b
            className={cn(
              "mt-2 block font-extrabold text-3xl leading-none tracking-[-0.03em] tabular-nums",
              index !== 0 && card.tone,
            )}
          >
            {card.value ?? <span className="text-muted-foreground">–</span>}
          </b>
        </div>
      ))}
    </section>
  );
}
