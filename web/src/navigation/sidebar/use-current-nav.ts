"use client";

import { usePathname } from "next/navigation";

import type { LucideIcon } from "lucide-react";

import { sidebarItems } from "./sidebar-items";

export interface CurrentNav {
  group?: string;
  title: string;
  icon?: LucideIcon;
}

type Entry = CurrentNav & { url: string };

const entries: Entry[] = sidebarItems.flatMap((group) =>
  group.items.flatMap((item) =>
    item.subItems
      ? item.subItems.map((sub) => ({
          group: group.label,
          title: sub.title,
          url: sub.url,
          icon: sub.icon ?? item.icon,
        }))
      : [{ group: group.label, title: item.title, url: item.url, icon: item.icon }],
  ),
);

function normalize(pathname: string) {
  let p = pathname;
  try {
    p = decodeURIComponent(pathname);
  } catch {
    // Keep the raw path when it is not valid percent-encoding.
  }
  // Static export enables trailingSlash, so "/function/tasks/" must match "/function/tasks".
  return p.replace(/\/+$/, "") || "/";
}

// The sidebar entry the current page belongs to: the longest nav url that is the path or a parent of it,
// so "/system/intercept/assets" resolves to Asset Interception, not Interception Rules.
export function findNav(pathname: string): CurrentNav | null {
  const path = normalize(pathname);
  let best: Entry | null = null;
  for (const entry of entries) {
    if ((path === entry.url || path.startsWith(`${entry.url}/`)) && (!best || entry.url.length > best.url.length)) {
      best = entry;
    }
  }
  return best ? { group: best.group, title: best.title, icon: best.icon } : null;
}

export function useCurrentNav() {
  return findNav(usePathname());
}
