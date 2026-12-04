import { REPO_URL } from "./site";

/**
 * Every link the site's pages share, in one place: the site's own pages, and the addresses on other
 * sites that more than one component points at.
 */

/**
 * Where "Add to Chrome" goes. The Chrome Web Store listing does not exist yet, so this is the
 * extension's source folder in the repository. Change this one line when the listing is live.
 */
export const EXTENSION_INSTALL_URL = `${REPO_URL}/tree/main/extension`;

/** The issue form a correction request opens (.github/ISSUE_TEMPLATE/record-correction.yml). */
export const CORRECTION_ISSUE_URL = `${REPO_URL}/issues/new?template=record-correction.yml`;
export const ISSUES_URL = `${REPO_URL}/issues`;

export const CODE_LICENCE_URL = `${REPO_URL}/blob/main/LICENSE`;
export const DATA_LICENCE_URL = "https://creativecommons.org/licenses/by/4.0/";
export const AGENT_README_URL = `${REPO_URL}/blob/main/agent/README.md`;
export const DECISIONS_DOC_URL = `${REPO_URL}/blob/main/docs/decisions.md`;

/** Etak Labs and its reliability dataset, which the imported records come from (data/etak/manifest.json). */
export const ETAK_LABS_URL = "https://etaklabs.com";
export const ETAK_DATASET_URL = "https://huggingface.co/datasets/alexcsaky/reliability-dataset";

/** The site's own information pages, in the order the footers list them. The sitemap includes each one. */
export const SITE_PAGES = [
  { href: "/about", label: "About" },
  { href: "/measurement", label: "Measurement" },
  { href: "/corrections", label: "Corrections" },
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
] as const;
