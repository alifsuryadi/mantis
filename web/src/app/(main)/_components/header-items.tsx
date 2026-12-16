"use client";

import Link from "next/link";

import { Bell } from "lucide-react";

import { usePendingApprovals } from "@/hooks/use-pending-approvals";
import { t } from "@/i18n";
import { cn } from "@/lib/utils";
import { useCurrentNav } from "@/navigation/sidebar/use-current-nav";

// "Group / Page" for the route the sidebar marks as current. Pages outside the sidebar show nothing.
export function PageBreadcrumb() {
  const nav = useCurrentNav();
  if (!nav) return null;
  return (
    <nav aria-label={t("Breadcrumb")} className="flex min-w-0 items-center gap-1.5 text-muted-foreground text-sm">
      {nav.group ? (
        <>
          <span className="hidden sm:inline">{nav.group}</span>
          <span aria-hidden className="hidden opacity-50 sm:inline">
            /
          </span>
        </>
      ) : null}
      <span aria-current="page" className="truncate font-semibold text-foreground">
        {nav.title}
      </span>
    </nav>
  );
}

// Opens Approval Records; the orange dot carries the number of requests waiting for a decision.
export function ApprovalsBell() {
  const count = usePendingApprovals();
  const label = count > 0 ? t("Pending approvals: {count}", { count }) : t("Approval Records");
  return (
    <Link
      href="/system/intercept/approvals"
      prefetch={false}
      aria-label={label}
      title={label}
      className="relative grid size-10 place-items-center rounded-[11px] text-muted-foreground transition-colors hover:bg-card hover:text-foreground hover:shadow-sm"
    >
      <Bell className={cn("size-[18px]", count > 0 && "text-foreground")} />
      {count > 0 ? (
        <span className="absolute top-1.5 right-1 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 font-bold text-[10px] text-primary-foreground leading-none">
          {count > 99 ? "99+" : count}
        </span>
      ) : null}
    </Link>
  );
}
