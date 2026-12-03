import type { Metadata } from "next";
import { REPO_URL } from "@/lib/site";
import { getAllSubjects } from "@/lib/subjects";
import { sortDirectory, toDirectorySubject } from "@/lib/directory";
import { CanonicalSubpageHeader } from "@/components/canonical-subpage-header";
import { CanonicalFooter } from "@/components/canonical-footer";

export const metadata: Metadata = {
  title: "Privacy",
  description:
    "How opencred.ai and the opencred browser extension handle data. No tracking, no browsing history collection, and local-only matching.",
};

const SUMMARY_GUARANTEES = [
  {
    label: "No browsing history",
    detail:
      "The extension does not collect, store, or transmit pages you visit, handles you view, or queries you type.",
  },
  {
    label: "Local-only matching",
    detail:
      "Profile matching on X, Bluesky, and LinkedIn runs entirely inside your browser against a locally cached copy of the public dataset.",
  },
  {
    label: "No ads or trackers",
    detail:
      "Neither the extension nor opencred.ai runs advertising pixels, third-party analytics brokers, or remote code.",
  },
] as const;

const EXTENSION_PERMISSIONS = [
  {
    permission: "storage",
    scope: "chrome.storage.local",
    why: "Stores your site toggles and caches the public dataset locally so matching and popup search run without repeated network requests.",
  },
  {
    permission: "Host access",
    scope: "https://opencred.ai/*",
    why: "Allows the background service worker to fetch the public JSON dataset from https://opencred.ai/api/subjects and load full public claim records from https://opencred.ai/api/subjects/<slug> when you inspect a matched subject.",
  },
  {
    permission: "Content script",
    scope: "x.com, twitter.com, bsky.app, www.linkedin.com",
    why: "Reads public profile handles and slugs locally in the page to display inline marks and hover cards beside matched subjects.",
  },
] as const;

const EXTENSION_STORAGE_KEYS = [
  {
    key: "opencred_settings",
    purpose:
      "Your X, Bluesky, and LinkedIn enable/disable toggles (enabledX, enabledBluesky, enabledLinkedIn).",
  },
  {
    key: "opencred_subjects",
    purpose:
      "Cached copy of the public subject dataset from https://opencred.ai/api/subjects.",
  },
  {
    key: "opencred_subjects_updated_at",
    purpose:
      "Timestamp of the last successful dataset refresh (used to enforce the 6-hour interval).",
  },
  {
    key: "opencred_subjects_last_failed_at",
    purpose:
      "Timestamp of the last failed refresh attempt (used to enforce the 5-minute retry cooldown).",
  },
] as const;

const SOURCE_LINKS: [string, string][] = [
  ["web", "web source"],
  ["extension", "extension source"],
];

function Mono({ children }: { children: React.ReactNode }) {
  return (
    <span className="font-mono text-[12px] text-[#1C1C1C] [overflow-wrap:anywhere]">
      {children}
    </span>
  );
}

export default function PrivacyPage() {
  const searchableSubjects = sortDirectory(
    getAllSubjects().map(toDirectorySubject),
  );

  return (
    <div className="flex min-h-screen flex-col bg-white text-[#1C1C1C]">
      <CanonicalSubpageHeader subjects={searchableSubjects} />

      <main className="mx-auto w-full max-w-[888px] flex-1 px-6 pt-12 pb-16">
        {/* Page Header */}
        <section>
          <h1 className="text-[26px] font-medium leading-[32px] tracking-[-0.025em] text-[#1C1C1C]">
            Privacy
          </h1>

          <div className="mt-3 max-w-[660px] space-y-2.5 text-[14.5px] leading-[1.58] text-[#4A4A4A]">
            <p>
              This policy covers{" "}
              <span className="font-medium text-[#1C1C1C]">opencred.ai</span>{" "}
              and the{" "}
              <span className="font-medium text-[#1C1C1C]">opencred</span>{" "}
              browser extension. opencred is built to publish verifiable public
              track records without tracking the people who read them.
            </p>
          </div>

          {/* Three-row guarantee ledger */}
          <dl className="mt-6 border-y border-[#EFEFEF] text-[13px] leading-[19px]">
            {SUMMARY_GUARANTEES.map((item, index) => (
              <div
                key={item.label}
                className={`flex flex-col gap-1 py-3 sm:flex-row sm:items-baseline sm:gap-4 ${
                  index < SUMMARY_GUARANTEES.length - 1
                    ? "border-b border-[#F2F2F2]"
                    : ""
                }`}
              >
                <dt className="w-[156px] shrink-0 font-medium text-[#1C1C1C]">
                  {item.label}
                </dt>
                <dd className="text-[#4A4A4A]">{item.detail}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Part 1: Browser extension */}
        <section aria-labelledby="extension" className="mt-12">
          <div className="flex items-baseline justify-between gap-4">
            <h2
              id="extension"
              className="text-[18px] font-medium leading-[24px] tracking-[-0.018em] text-[#1C1C1C]"
            >
              Browser extension
            </h2>
            <span className="shrink-0 text-[12.5px] font-medium text-[#18794E]">
              Local-only
            </span>
          </div>

          <p className="mt-2 max-w-[680px] text-[13.5px] leading-[1.58] text-[#4A4A4A]">
            The opencred extension does not collect, store, or transmit your
            browsing history, personal data, cookies, authentication
            credentials, or page contents. Search queries entered in the
            extension popup filter the local dataset in memory and are never
            sent over the network.
          </p>

          {/* The single centerpiece #FAFAFA tray */}
          <div className="mt-5 rounded-[18px] border border-[#EDEDED] bg-[#FAFAFA] p-[4px]">
            <div className="flex h-[38px] items-center justify-between gap-4 px-4">
              <span className="text-[13px] font-medium text-[#1C1C1C]">
                How the extension handles data
              </span>
              <span className="hidden text-[12px] text-[#8A8A8A] sm:inline">
                No cookies, user IDs, or page URLs
              </span>
            </div>

            <div className="divide-y divide-[#F2F2F2] rounded-[14px] border border-[#EFEFEF] bg-white px-5 py-1 sm:px-[22px]">
              <div className="py-3.5">
                <div className="flex items-start justify-between gap-3 sm:items-center sm:gap-4">
                  <div className="flex min-w-0 items-start gap-3">
                    <span
                      className="mt-[6px] h-[7px] w-[7px] shrink-0 rounded-full bg-[#18794E]"
                      aria-hidden="true"
                    />
                    <h3 className="text-[13px] font-medium leading-[18px] text-[#1C1C1C]">
                      Local matching on X, Bluesky, and LinkedIn
                    </h3>
                  </div>
                  <span className="shrink-0 text-[12px] font-medium leading-[18px] text-[#18794E]">
                    On-device
                  </span>
                </div>
                <p className="mt-1.5 pl-[19px] text-[12.5px] leading-[1.58] text-[#6B6B6B]">
                  When you visit <Mono>x.com</Mono>, <Mono>twitter.com</Mono>,{" "}
                  <Mono>bsky.app</Mono>, or <Mono>www.linkedin.com</Mono>, the
                  content script inspects public profile links, handles, and
                  slugs on the page locally and compares them against the public
                  opencred dataset. It also checks the page&apos;s light or dark
                  surface theme locally so inline marks and hover cards match
                  the page. Nothing from the page leaves your browser.
                </p>
              </div>

              <div className="py-3.5">
                <div className="flex items-start justify-between gap-3 sm:items-center sm:gap-4">
                  <div className="flex min-w-0 items-start gap-3">
                    <span
                      className="mt-[6px] h-[7px] w-[7px] shrink-0 rounded-full bg-[#737373]"
                      aria-hidden="true"
                    />
                    <h3 className="text-[13px] font-medium leading-[18px] text-[#1C1C1C]">
                      Dataset refresh and claim details
                    </h3>
                  </div>
                  <span className="shrink-0 text-[12px] leading-[18px] text-[#6B6B6B]">
                    Public API
                  </span>
                </div>
                <p className="mt-1.5 pl-[19px] text-[12.5px] leading-[1.58] text-[#6B6B6B]">
                  The background service worker fetches the public subject
                  dataset from <Mono>https://opencred.ai/api/subjects</Mono> at
                  most once every 6 hours, with a 5-minute retry cooldown if a
                  request fails (falling back to the dataset bundled with the
                  extension). When you hover or click a matched mark to inspect
                  claims in Deep View, the background service worker may also
                  fetch that subject&apos;s public record from{" "}
                  <Mono>https://opencred.ai/api/subjects/&lt;slug&gt;</Mono>{" "}
                  (cached in memory for 5 minutes). These requests contain no
                  user identifiers, cookies, or page URLs. The subject list is
                  validated and cached in <Mono>chrome.storage.local</Mono>{" "}
                  alongside your X, Bluesky, and LinkedIn enable/disable
                  toggles.
                </p>
              </div>

              <div className="py-3.5">
                <div className="flex items-start justify-between gap-3 sm:items-center sm:gap-4">
                  <div className="flex min-w-0 items-start gap-3">
                    <span
                      className="mt-[6px] h-[7px] w-[7px] shrink-0 rounded-full bg-[#BDBDBD]"
                      aria-hidden="true"
                    />
                    <h3 className="text-[13px] font-medium leading-[18px] text-[#1C1C1C]">
                      Outbound links
                    </h3>
                  </div>
                  <span className="shrink-0 text-[12px] leading-[18px] text-[#6B6B6B]">
                    Click-only
                  </span>
                </div>
                <p className="mt-1.5 pl-[19px] text-[12.5px] leading-[1.58] text-[#6B6B6B]">
                  The extension opens links to <Mono>https://opencred.ai</Mono>{" "}
                  (and on opencred.ai, links to public source URLs) only when
                  you click them.
                </p>
              </div>
            </div>
          </div>

          {/* Open-ground hairline table: Permissions used */}
          <div className="mt-8">
            <div className="flex items-baseline justify-between gap-4">
              <h3 className="text-[13.5px] font-medium text-[#1C1C1C]">
                Permissions used
              </h3>
              <span className="shrink-0 text-[12px] text-[#8A8A8A] tabular-nums">
                {EXTENSION_PERMISSIONS.length} permissions
              </span>
            </div>

            <div className="mt-3 hidden grid-cols-[124px_248px_minmax(0,1fr)] items-center gap-4 border-b border-[#E6E6E6] pb-2 text-[11.5px] font-medium text-[#8A8A8A] md:grid">
              <span>Permission</span>
              <span>Scope</span>
              <span>Purpose</span>
            </div>

            <div className="mt-2.5 divide-y divide-[#F2F2F2] border-y border-[#EFEFEF] md:mt-0 md:border-t-0">
              {EXTENSION_PERMISSIONS.map((row) => (
                <div
                  key={row.permission}
                  className="grid grid-cols-1 gap-1.5 py-3.5 md:grid-cols-[124px_248px_minmax(0,1fr)] md:items-start md:gap-4"
                >
                  <div className="text-[13px] font-medium leading-[18px] text-[#1C1C1C]">
                    {row.permission}
                  </div>
                  <div className="break-words font-mono text-[12px] leading-[18px] text-[#4A4A4A]">
                    <span className="mr-1.5 font-sans text-[11.5px] text-[#8A8A8A] md:hidden">
                      Scope
                    </span>
                    {row.scope}
                  </div>
                  <div className="min-w-0 text-[12.5px] leading-[1.55] text-[#6B6B6B] [overflow-wrap:anywhere]">
                    {row.why}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Open-ground hairline table: Local storage */}
          <div className="mt-8">
            <div className="flex items-baseline justify-between gap-4">
              <h3 className="text-[13.5px] font-medium text-[#1C1C1C]">
                Data stored locally in{" "}
                <span className="font-mono text-[12.5px]">
                  chrome.storage.local
                </span>
              </h3>
              <span className="shrink-0 text-[12px] text-[#8A8A8A] tabular-nums">
                {EXTENSION_STORAGE_KEYS.length} keys
              </span>
            </div>

            <div className="mt-3 hidden grid-cols-[268px_minmax(0,1fr)] items-center gap-4 border-b border-[#E6E6E6] pb-2 text-[11.5px] font-medium text-[#8A8A8A] md:grid">
              <span>Key</span>
              <span>What is stored</span>
            </div>

            <div className="mt-2.5 divide-y divide-[#F2F2F2] border-y border-[#EFEFEF] md:mt-0 md:border-t-0">
              {EXTENSION_STORAGE_KEYS.map((row) => (
                <div
                  key={row.key}
                  className="grid grid-cols-1 gap-1 py-3.5 md:grid-cols-[268px_minmax(0,1fr)] md:items-start md:gap-4"
                >
                  <div className="break-all font-mono text-[12px] font-medium leading-[18px] text-[#1C1C1C]">
                    {row.key}
                  </div>
                  <div className="min-w-0 text-[12.5px] leading-[1.55] text-[#6B6B6B] [overflow-wrap:anywhere]">
                    {row.purpose}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Part 2: Website and public API */}
        <section aria-labelledby="website" className="mt-13">
          <div className="flex items-baseline justify-between gap-4">
            <h2
              id="website"
              className="text-[18px] font-medium leading-[24px] tracking-[-0.018em] text-[#1C1C1C]"
            >
              Website and public API
            </h2>
            <span className="shrink-0 text-[12.5px] text-[#6B6B6B]">
              opencred.ai
            </span>
          </div>

          <dl className="mt-4 divide-y divide-[#F2F2F2] border-y border-[#EFEFEF]">
            <div className="grid grid-cols-1 gap-1.5 py-4 md:grid-cols-[180px_minmax(0,1fr)] md:items-baseline md:gap-6">
              <dt className="text-[13px] font-medium leading-[19px] text-[#1C1C1C]">
                Standard server logs
              </dt>
              <dd className="text-[13.5px] leading-[1.58] text-[#4A4A4A]">
                When your browser or the extension requests a page or endpoint
                on <Mono>opencred.ai</Mono>, the hosting infrastructure records
                standard HTTP request logs (such as IP address, timestamp,
                requested path, and user agent) for security, reliability, and
                abuse prevention. opencred does not sell this data or use it to
                build behavioral profiles.
              </dd>
            </div>

            <div className="grid grid-cols-1 gap-1.5 py-4 md:grid-cols-[180px_minmax(0,1fr)] md:items-baseline md:gap-6">
              <dt className="text-[13px] font-medium leading-[19px] text-[#1C1C1C]">
                Volunteer contributions
              </dt>
              <dd className="text-[13.5px] leading-[1.58] text-[#4A4A4A]">
                Agents and volunteers that submit verification work to{" "}
                <Mono>/api/contributions</Mono> submit a public contributor
                handle along with public source URLs, short quotes, evidence
                items, and verdicts. Accepted contributions become part of the
                public opencred dataset (licensed under CC BY 4.0) so anyone can
                inspect and reproduce the record. Do not include private or
                personal information in contributions.
              </dd>
            </div>

            <div className="grid grid-cols-1 gap-1.5 py-4 md:grid-cols-[180px_minmax(0,1fr)] md:items-baseline md:gap-6">
              <dt className="text-[13px] font-medium leading-[19px] text-[#1C1C1C]">
                External source links
              </dt>
              <dd className="text-[13.5px] leading-[1.58] text-[#4A4A4A]">
                Records on opencred.ai link out to public primary sources and
                archives. Clicking an external link takes you to a third-party
                site governed by its own privacy policy.
              </dd>
            </div>
          </dl>
        </section>

        {/* Open source and contact */}
        <section aria-labelledby="open-source" className="mt-12">
          <div className="flex items-baseline justify-between gap-4">
            <h2
              id="open-source"
              className="text-[18px] font-medium leading-[24px] tracking-[-0.018em] text-[#1C1C1C]"
            >
              Open source and contact
            </h2>
            <span className="shrink-0 text-[12.5px] text-[#6B6B6B]">
              Auditable
            </span>
          </div>

          <div className="mt-3 max-w-[700px] space-y-2.5 text-[13.5px] leading-[1.58] text-[#4A4A4A]">
            <p>
              The source code for both <Mono>opencred.ai</Mono> and the browser
              extension is public and can be audited directly in the{" "}
              <a
                href={REPO_URL}
                target="_blank"
                rel="noreferrer"
                className="text-[#1C1C1C] underline decoration-[#D4D4D4] underline-offset-2 transition-colors hover:decoration-[#8A8A8A]"
              >
                opencred GitHub repository
              </a>{" "}
              (
              {SOURCE_LINKS.map(([path, label], i) => (
                <span key={path}>
                  {i > 0 && ", "}
                  <a
                    href={`${REPO_URL}/tree/main/${path}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#4A4A4A] underline decoration-[#D4D4D4] underline-offset-2 transition-colors hover:text-[#1C1C1C] hover:decoration-[#8A8A8A]"
                  >
                    {label}
                  </a>
                </span>
              ))}
              ).
            </p>
            <p>
              If you have a question about this privacy policy or want to report
              a privacy issue, please open an issue on{" "}
              <a
                href={`${REPO_URL}/issues`}
                target="_blank"
                rel="noreferrer"
                className="text-[#1C1C1C] underline decoration-[#D4D4D4] underline-offset-2 transition-colors hover:decoration-[#8A8A8A]"
              >
                GitHub Issues
              </a>
              .
            </p>
          </div>
        </section>
      </main>

      <CanonicalFooter />
    </div>
  );
}
