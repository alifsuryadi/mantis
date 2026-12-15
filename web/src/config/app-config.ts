import { t } from "@/i18n";

import packageJson from "../../package.json";

const currentYear = new Date().getFullYear();

export const APP_CONFIG = {
  name: "Mantis",
  version: packageJson.version,
  copyright: `© ${currentYear} VisioNet. Mantis is a VisioNet product, based on ARTEX (AGPL-3.0).`,
  meta: {
    title: t("Mantis — Autonomous Penetration Testing Console"),
    description: t("Console for the LLM-driven autonomous penetration testing system"),
  },
};
