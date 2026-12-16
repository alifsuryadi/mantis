import { cn } from "@/lib/utils";

// The Mantis mark: the mantis-in-a-shield mascot from the VisioNet mockup (public/brand/mantis-mark.png).
export function MantisMark({ className }: { readonly className?: string }) {
  return (
    // biome-ignore lint/performance/noImgElement: static export, a plain image keeps the bundled asset path.
    <img
      src="/brand/mantis-mark.png"
      alt=""
      aria-hidden="true"
      width={320}
      height={320}
      className={cn("size-8 shrink-0 object-contain", className)}
    />
  );
}

// Mark plus the lowercase name in heavy Plus Jakarta Sans. `compact` keeps only the mark (collapsed sidebar).
export function Wordmark({ className, compact = false }: { readonly className?: string; readonly compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <MantisMark />
      {!compact && <span className="font-extrabold text-[1.5rem] leading-none tracking-[-0.04em]">mantis</span>}
    </span>
  );
}

// The VisioNet logotype, drawn as a mask so it takes the current text color.
export function VisioNetLogo({ className }: { readonly className?: string }) {
  return (
    <span
      role="img"
      aria-label="VisioNet"
      className={cn("block aspect-[960/180] bg-current", className)}
      style={{
        WebkitMask: "url(/brand/visionet-logo.png) center / contain no-repeat",
        mask: "url(/brand/visionet-logo.png) center / contain no-repeat",
      }}
    />
  );
}
