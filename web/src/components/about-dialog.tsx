"use client";

import * as React from "react";

import { ExternalLinkIcon } from "lucide-react";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { APP_CONFIG } from "@/config/app-config";
import { t } from "@/i18n";

// The AGPL-3.0 asks an interactive program to show its legal notices: who wrote the work it is based on,
// that it comes with no warranty, the license, and where its source is. They live here instead of in
// every footer, so the console itself carries only the Mantis name.
const LINKS = [
  { label: t("Source code of this version"), href: APP_CONFIG.sourceUrl },
  { label: t("Upstream project"), href: APP_CONFIG.upstreamUrl },
  { label: t("GNU AGPL-3.0 license text"), href: "https://www.gnu.org/licenses/agpl-3.0.html" },
];

export function AboutDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("About {name}", { name: APP_CONFIG.name })}</DialogTitle>
          <DialogDescription>
            {t("{name} {version} is a VisioNet product.", { name: APP_CONFIG.name, version: `v${APP_CONFIG.version}` })}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-[13.5px] text-muted-foreground leading-relaxed">
          <p>
            {t(
              "{name} is based on {upstream}, an open-source project, and keeps the copyright notices of its authors and contributors. It is licensed under the GNU Affero General Public License v3.0 (AGPL-3.0).",
              { name: APP_CONFIG.name, upstream: APP_CONFIG.upstreamName },
            )}
          </p>
          <p>
            {t(
              "This program comes with ABSOLUTELY NO WARRANTY. You may redistribute and modify it under the terms of the AGPL-3.0.",
            )}
          </p>
          <ul className="space-y-1.5 pt-1">
            {LINKS.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 font-semibold text-primary underline-offset-2 hover:underline"
                >
                  {link.label}
                  <ExternalLinkIcon className="size-3.5" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// AboutLink is a text button that opens the About dialog, for footers.
export function AboutLink({ className }: { className?: string }) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        {t("About & licenses")}
      </button>
      <AboutDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
