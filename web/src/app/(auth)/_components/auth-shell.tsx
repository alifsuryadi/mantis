import type { ReactNode } from "react";

import { AboutLink } from "@/components/about-dialog";
import { MantisMark, VisioNetLogo } from "@/components/brand/wordmark";
import { ThemeToggle } from "@/components/theme-toggle";
import { APP_CONFIG } from "@/config/app-config";
import { t } from "@/i18n";

// Shared frame of the sign-in and first-run pages, after the VisioNet Mantis mockup (v3.4): the
// circuit-board photograph under a navy wash, the VisioNet logotype on top, the Mantis mark and
// name on the left, and the form in a frosted card on the right. The backdrop is navy in both
// modes; only the card follows light or night.
export function AuthShell({ children }: { readonly children: ReactNode }) {
  return (
    <div className="relative isolate min-h-dvh overflow-hidden bg-[#161f31] text-[#e9d9ca]">
      <div
        aria-hidden="true"
        className="-z-20 fixed inset-[-4%] bg-center bg-cover"
        style={{ backgroundImage: "url(/brand/login-bg.jpg)" }}
      />
      <div
        aria-hidden="true"
        className="-z-10 fixed inset-0"
        style={{
          background:
            "radial-gradient(60% 70% at 14% 48%, rgb(22 31 49 / 0.9), rgb(22 31 49 / 0.35) 62%, transparent 78%), linear-gradient(180deg, rgb(22 31 49 / 0.55), transparent 22%, transparent 80%, rgb(22 31 49 / 0.7))",
        }}
      />

      <div className="grid min-h-dvh grid-cols-1 gap-x-[clamp(24px,6vw,96px)] gap-y-6 px-[clamp(20px,6vw,96px)] py-[clamp(20px,4vw,48px)] lg:grid-cols-[minmax(0,1.15fr)_minmax(0,430px)] lg:grid-rows-[auto_1fr_auto]">
        <header className="col-span-full flex items-center justify-between">
          <VisioNetLogo className="w-[150px] text-[#e9d9ca]" />
          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-2 font-semibold text-[13px] sm:inline-flex">
              <i className="auth-ping size-2 rounded-full bg-[#f4721e]" />
              {t("Security testing platform")}
            </span>
            <ThemeToggle className="text-[#e9d9ca] hover:bg-white/10 hover:text-white" />
          </div>
        </header>

        <section className="self-center py-2 lg:col-start-1 lg:row-start-2 lg:py-8">
          <div className="flex items-center">
            <MantisMark className="size-[clamp(64px,11vw,148px)] drop-shadow-[0_14px_22px_rgb(0_0_0/0.45)]" />
            <span className="auth-sheen pr-1 pb-[0.1em] font-extrabold text-[clamp(56px,10vw,132px)] leading-none tracking-[-0.04em]">
              mantis
            </span>
            <span className="mb-[clamp(28px,4.3vw,58px)] ml-[clamp(-18px,-1.5vw,-10px)] grid size-[30px] place-items-center self-end rounded-[9px] bg-[#f4721e] font-extrabold text-[12px] text-white">
              AI
            </span>
          </div>
          <p className="mt-[18px] max-w-[440px] text-[#c5cddc] text-[15px] sm:text-[17px]">
            {t("Autonomous security testing that asks before it acts.")}
            <br />
            {t("Plan, run and review every engagement from one console.")}
          </p>
        </section>

        <main className="auth-card auth-rise w-full max-w-[460px] self-center justify-self-center rounded-[24px] bg-[rgb(249_244_238/0.86)] px-6 py-7 text-foreground shadow-[0_34px_70px_-34px_rgb(42_56_82/0.6),inset_0_0_0_1px_rgb(233_217_202/0.95)] backdrop-blur-xl backdrop-saturate-[1.2] sm:px-8 sm:pt-[34px] sm:pb-[30px] lg:col-start-2 lg:row-start-2 lg:max-w-none dark:bg-[rgb(26_33_48/0.86)] dark:shadow-[0_34px_70px_-34px_rgb(0_0_0/0.7),inset_0_0_0_1px_rgb(255_255_255/0.08)]">
          {children}
        </main>

        <footer className="col-span-full flex flex-wrap justify-between gap-3 self-end text-[#8b93a3] text-[12.5px]">
          <span>{APP_CONFIG.copyright}</span>
          <span className="flex items-center gap-3">
            <AboutLink className="underline-offset-2 hover:text-foreground hover:underline" />
            <span>v{APP_CONFIG.version}</span>
          </span>
        </footer>
      </div>
    </div>
  );
}

// Card header shared by both auth pages: the mark, the title and one line under it.
export function AuthHeading({ title, children }: { readonly title: string; readonly children?: ReactNode }) {
  return (
    <div className="mb-6 flex items-center gap-3">
      <MantisMark className="size-11" />
      <div className="space-y-0.5">
        <h1 className="font-extrabold text-2xl leading-[1.15] tracking-[-0.02em]">{title}</h1>
        {children && <p className="text-muted-foreground text-sm leading-snug">{children}</p>}
      </div>
    </div>
  );
}

// The sign-in button of the mockup: full-width orange, taller than the default large size.
export const AUTH_SUBMIT_CLASS =
  "mt-2 h-[52px] w-full rounded-[13px] font-bold text-base shadow-[0_12px_26px_-12px_rgb(244_114_30/0.9)]";
