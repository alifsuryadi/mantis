import type { ReactNode } from "react";

import { Wordmark } from "@/components/brand/wordmark";
import { ThemeToggle } from "@/components/theme-toggle";
import { APP_CONFIG } from "@/config/app-config";

// A fixed scope map: one scope in the middle, hosts around it, endpoints on the rim, and a few
// endpoints lit as findings. Deterministic, so server and client render the same picture.
const CENTER = { x: 240, y: 240 };
const HOSTS = Array.from({ length: 7 }, (_, i) => {
  const a = (i / 7) * Math.PI * 2 - Math.PI / 2 + 0.35;
  const r = 104 + (i % 3) * 14;
  return { x: CENTER.x + Math.cos(a) * r, y: CENTER.y + Math.sin(a) * r, a };
});
const ENDPOINTS = HOSTS.flatMap((h, i) =>
  Array.from({ length: 2 + (i % 2) }, (_, j) => {
    const a = h.a + (j - 0.5 - (i % 2) * 0.5) * 0.32;
    const r = 186 + ((i + j) % 3) * 12;
    return { x: CENTER.x + Math.cos(a) * r, y: CENTER.y + Math.sin(a) * r, host: i, finding: (i * 3 + j) % 7 === 2 };
  }),
);

function ScopeMap() {
  const round = (n: number) => Math.round(n * 10) / 10;
  return (
    <svg viewBox="0 0 480 480" className="h-auto w-full max-w-[440px]" aria-hidden="true">
      <circle cx={CENTER.x} cy={CENTER.y} r="120" className="fill-none stroke-foreground/[0.06]" />
      <circle cx={CENTER.x} cy={CENTER.y} r="196" className="fill-none stroke-foreground/[0.05]" />
      <g className="stroke-foreground/20" strokeWidth="1">
        {HOSTS.map((h) => (
          <line key={`c${h.x}`} x1={CENTER.x} y1={CENTER.y} x2={round(h.x)} y2={round(h.y)} />
        ))}
        {ENDPOINTS.map((e) => (
          <line
            key={`l${e.x}`}
            x1={round(HOSTS[e.host].x)}
            y1={round(HOSTS[e.host].y)}
            x2={round(e.x)}
            y2={round(e.y)}
            className={e.finding ? "stroke-signal/60" : undefined}
          />
        ))}
      </g>
      {ENDPOINTS.map((e, i) => (
        <g key={`e${e.x}`} className="auth-node" style={{ animationDelay: `${400 + i * 45}ms` }}>
          {e.finding && <circle cx={round(e.x)} cy={round(e.y)} r="13" className="fill-signal/15" />}
          <circle
            cx={round(e.x)}
            cy={round(e.y)}
            r={e.finding ? 5 : 3.5}
            className={e.finding ? "fill-signal" : "fill-foreground/45"}
          />
        </g>
      ))}
      {HOSTS.map((h, i) => (
        <circle
          key={`h${h.x}`}
          cx={round(h.x)}
          cy={round(h.y)}
          r="6.5"
          className="auth-node fill-background stroke-foreground/70"
          strokeWidth="1.5"
          style={{ animationDelay: `${120 + i * 50}ms` }}
        />
      ))}
      <circle cx={CENTER.x} cy={CENTER.y} r="9" className="fill-foreground" />
      <circle cx={CENTER.x} cy={CENTER.y} r="16" className="fill-none stroke-foreground/30" />
    </svg>
  );
}

// Shared frame of the sign-in and first-run pages: the night panel with the scope map on the left
// (always dark, in both modes), the form on the right.
export function AuthShell({ children }: { readonly children: ReactNode }) {
  return (
    <div className="flex min-h-dvh bg-background">
      <aside className="dark relative hidden border-r border-border w-[44%] max-w-[640px] flex-col justify-between overflow-hidden bg-background p-10 text-foreground lg:flex">
        <Wordmark />
        <div className="flex justify-center">
          <ScopeMap />
        </div>
        <div className="space-y-5">
          <p className="max-w-[24ch] font-display text-[2rem] leading-[1.15] tracking-[-0.015em]">
            {APP_CONFIG.meta.description}
          </p>
          <p className="text-muted-foreground text-xs">{APP_CONFIG.copyright}</p>
        </div>
      </aside>

      <main className="relative flex flex-1 flex-col">
        <div className="flex items-center justify-between p-4 lg:justify-end">
          <Wordmark className="lg:hidden" />
          <ThemeToggle />
        </div>
        <div className="flex flex-1 items-center justify-center px-6 pb-16 sm:px-10">
          <div className="w-full max-w-sm">{children}</div>
        </div>
        <p className="px-6 pb-6 text-center text-muted-foreground text-xs lg:hidden">{APP_CONFIG.copyright}</p>
      </main>
    </div>
  );
}

// Title block shared by both auth pages, in the display serif.
export function AuthHeading({ title, children }: { readonly title: string; readonly children?: ReactNode }) {
  return (
    <div className="mb-8 space-y-3">
      <h1 className="font-display text-[2.25rem] font-medium leading-[1.1] tracking-[-0.02em]">{title}</h1>
      {children && <p className="text-muted-foreground leading-relaxed">{children}</p>}
    </div>
  );
}
