"use client";

import { useEffect, useRef } from "react";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { ChevronLeft } from "lucide-react";
import { useShallow } from "zustand/react/shallow";

import { MantisMark } from "@/components/brand/wordmark";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { APP_CONFIG } from "@/config/app-config";
import { useCurrentUser } from "@/hooks/use-current-user";
import { t } from "@/i18n";
import { cn } from "@/lib/utils";
import { sidebarItems } from "@/navigation/sidebar/sidebar-items";
import { usePreferencesStore } from "@/stores/preferences/preferences-provider";

import { CompanySwitcher } from "./company-switcher";
import { NavMain } from "./nav-main";
import { NavUser } from "./nav-user";

// On a phone the sidebar is a drawer over the page: close it once the route changes, so tapping a
// menu item (or a search result) shows the page it opened instead of leaving the drawer on top.
function useCloseMobileSidebarOnNavigate() {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();
  const shownPath = useRef(pathname);
  useEffect(() => {
    if (shownPath.current === pathname) return;
    shownPath.current = pathname;
    setOpenMobile(false);
  }, [pathname, setOpenMobile]);
}

// The round button on the sidebar's right edge that folds it to icons and back (desktop only).
function SidebarEdgeToggle() {
  const { state, toggleSidebar, isMobile } = useSidebar();
  if (isMobile) return null;
  const collapsed = state === "collapsed";
  return (
    <button
      type="button"
      onClick={toggleSidebar}
      aria-label={collapsed ? t("Expand sidebar") : t("Minimize sidebar")}
      title={collapsed ? t("Expand sidebar") : t("Minimize sidebar")}
      className="absolute top-[92px] -right-3.5 z-20 grid size-7 place-items-center rounded-full bg-card text-foreground shadow-[0_0_0_1px_var(--border),0_6px_14px_-6px_rgb(17_22_33/0.5)] transition-[transform,background-color,color] duration-200 hover:scale-110 hover:bg-primary hover:text-primary-foreground"
    >
      <ChevronLeft className={cn("size-[15px] transition-transform duration-300", collapsed && "rotate-180")} />
    </button>
  );
}

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  useCloseMobileSidebarOnNavigate();
  const currentUser = useCurrentUser();
  const { sidebarVariant, sidebarCollapsible, isSynced } = usePreferencesStore(
    useShallow((s) => ({
      sidebarVariant: s.sidebarVariant,
      sidebarCollapsible: s.sidebarCollapsible,
      isSynced: s.isSynced,
    })),
  );

  const variant = isSynced ? sidebarVariant : props.variant;
  const collapsible = isSynced ? sidebarCollapsible : props.collapsible;

  return (
    <Sidebar {...props} variant={variant} collapsible={collapsible}>
      <SidebarEdgeToggle />
      <SidebarHeader className="pt-5 group-data-[collapsible=icon]:pt-4">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              className="h-auto justify-center py-1.5 hover:bg-transparent active:bg-transparent group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:p-0!"
            >
              <Link prefetch={false} href="/function/tasks" aria-label={APP_CONFIG.name}>
                <span className="inline-flex items-center gap-2.5 text-white">
                  <MantisMark className="size-11 group-data-[collapsible=icon]:size-8" />
                  <span className="font-extrabold text-[1.875rem] leading-none tracking-[-0.04em] group-data-[collapsible=icon]:hidden">
                    mantis
                  </span>
                </span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <CompanySwitcher />
      </SidebarHeader>
      <SidebarContent>
        <NavMain items={sidebarItems} />
        {/* <NavDocuments items={data.documents} /> */}
        {/* <NavSecondary items={data.navSecondary} className="mt-auto" /> */}
      </SidebarContent>
      <SidebarFooter>
        <NavUser user={currentUser} />
      </SidebarFooter>
    </Sidebar>
  );
}
