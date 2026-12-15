import { cn } from "@/lib/utils";

// The Telisik mark: a reticle closing in on one point, the way an assessment narrows a scope down to a finding.
export function TelisikMark({ className }: { readonly className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={cn("size-6 shrink-0", className)}>
      <circle cx="12" cy="12" r="8.25" stroke="currentColor" strokeWidth="1.5" opacity="0.55" />
      <path d="M12 1.5v4M12 18.5v4M1.5 12h4M18.5 12h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="12" cy="12" r="2.6" className="fill-signal" />
    </svg>
  );
}

// Mark plus the name set in the display serif. `compact` keeps only the mark (collapsed sidebar).
export function Wordmark({ className, compact = false }: { readonly className?: string; readonly compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <TelisikMark />
      {!compact && <span className="font-display text-[1.35rem] italic leading-none tracking-[-0.01em]">telisik</span>}
    </span>
  );
}
