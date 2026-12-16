import { t } from "@/i18n";

import packageJson from "../../package.json";

const currentYear = new Date().getFullYear();

export const APP_CONFIG = {
  name: "Mantis",
  version: packageJson.version,
  copyright: `© ${currentYear} VisioNet. Mantis is a VisioNet product.`,
  // Shown in the About dialog, which carries the AGPL-3.0 notices (see components/about-dialog.tsx).
  sourceUrl: "https://github.com/alifsuryadi/telisik",
  upstreamName: "ARTEX",
  upstreamUrl: "https://github.com/BaaRai/ARTEX",
  meta: {
    title: t("Mantis — Autonomous Penetration Testing Console"),
    description: t("Console for the LLM-driven autonomous penetration testing system"),
  },
};
