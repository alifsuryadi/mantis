"use client";

import type { ReactNode } from "react";

import type { LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { useCurrentNav } from "@/navigation/sidebar/use-current-nav";

// A page's h1 with the navy tile of its sidebar icon in front, as in the Mantis console design.
// The icon comes from the sidebar entry of the current route; pass `icon` only for pages that have none.
export function PageTitle({
  children,
  icon,
  className,
}: {
  children: ReactNode;
  icon?: LucideIcon;
  className?: string;
}) {
  const nav = useCurrentNav();
  const Icon = icon ?? nav?.icon;
  return (
    <h1
      className={cn(
        "flex items-center gap-3 font-extrabold text-[clamp(1.625rem,3.2vw,2.125rem)] leading-[1.08] tracking-[-0.03em]",
        className,
      )}
    >
      {Icon ? (
        <span
          aria-hidden
          className="grid size-11 flex-none place-items-center rounded-[13px] bg-sidebar text-primary shadow-[0_12px_24px_-14px_rgb(42_56_82/0.8)] dark:ring-1 dark:ring-white/10"
        >
          <Icon className="size-5" />
        </span>
      ) : null}
      <span className="min-w-0">{children}</span>
    </h1>
  );
}
