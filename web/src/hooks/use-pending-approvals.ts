"use client";

import { useSyncExternalStore } from "react";

import { api } from "@/lib/api";
import { setVisibleInterval } from "@/lib/polling";

// One poller of /api/intercept/pending shared by everything that shows the count
// (the sidebar badge and the header bell): it starts with the first subscriber and stops with the last.
let count = 0;
let stopPolling: (() => void) | null = null;
const listeners = new Set<() => void>();

async function poll() {
  try {
    const next = (await api.interceptPending()).length;
    if (next !== count) {
      count = next;
      for (const listener of listeners) listener();
    }
  } catch {
    // Keep the last count; the next tick retries.
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!stopPolling) {
    void poll();
    stopPolling = setVisibleInterval(poll, 5000);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && stopPolling) {
      stopPolling();
      stopPolling = null;
    }
  };
}

export function usePendingApprovals() {
  return useSyncExternalStore(
    subscribe,
    () => count,
    () => 0,
  );
}
