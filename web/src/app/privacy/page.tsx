import type { Metadata } from "next";
import Link from "next/link";
import { REPO_URL } from "@/lib/site";
import { LegacyDarkShell } from "@/components/legacy-dark-shell";

export const metadata: Metadata = {
  title: "Privacy",
  description:
    "How opencred.ai and the opencred browser extension handle data. No tracking, no browsing history collection, and local-only matching.",
};

const EXTENSION_STORAGE_KEYS = [
  {
    key: "opencred_settings",
    purpose:
      "Your X, Bluesky, and LinkedIn enable/disable toggles (enabledX, enabledBluesky, enabledLinkedIn).",
  },
  {
    key: "opencred_subjects",
    purpose: "Cached copy of the public subject dataset from https://opencred.ai/api/subjects.",
  },
  {
    key: "opencred_subjects_updated_at",
    purpose: "Timestamp of the last successful dataset refresh (used to enforce the 6-hour interval).",
  },
  {
    key: "opencred_subjects_last_failed_at",
    purpose: "Timestamp of the last failed refresh attempt (used to enforce the 5-minute retry cooldown).",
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

export default function PrivacyPage() {
  return (
    <LegacyDarkShell>
    <main className="mx-auto max-w-[1000px] px-6 pt-10 pb-12 sm:px-10">
      <div>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-[13px] text-[#9BA1A6] transition-colors hover:text-[#F7F8F8]"
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path
              d="M10 3.75L5.75 8L10 12.25"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>Index</span>
        </Link>
      </div>

      <section className="mt-8 border-b border-white/[0.07] pb-9">
        <h1 className="text-[30px] font-medium leading-[1.12] tracking-[-0.03em] text-[#F7F8F8] sm:text-[34px]">
          Privacy
        </h1>
        <div className="mt-3 max-w-[720px] space-y-3 text-[15px] leading-[1.6] text-[#9BA1A6]">
          <p>
            This policy covers <span className="text-[#D4D6DC]">opencred.ai</span> and the{" "}
            <span className="text-[#D4D6DC]">opencred</span> browser extension. opencred is built to
            publish verifiable public track records without tracking the people who read them.
          </p>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="min-w-0 rounded-[10px] border border-white/[0.07] bg-[#0E0F12] px-4 py-4">
            <div className="text-[14px] font-medium text-[#F7F8F8]">No browsing history</div>
            <p className="mt-1.5 text-[13px] leading-[1.5] text-[#9BA1A6]">
              The extension does not collect, store, or transmit pages you visit, handles you view,
              or queries you type.
            </p>
          </div>
          <div className="min-w-0 rounded-[10px] border border-white/[0.07] bg-[#0E0F12] px-4 py-4">
            <div className="text-[14px] font-medium text-[#F7F8F8]">Local-only matching</div>
            <p className="mt-1.5 text-[13px] leading-[1.5] text-[#9BA1A6]">
              Profile matching on X, Bluesky, and LinkedIn runs entirely inside your browser against
              a locally cached copy of the public dataset.
            </p>
          </div>
          <div className="min-w-0 rounded-[10px] border border-white/[0.07] bg-[#0E0F12] px-4 py-4">
            <div className="text-[14px] font-medium text-[#F7F8F8]">No ads or trackers</div>
            <p className="mt-1.5 text-[13px] leading-[1.5] text-[#9BA1A6]">
              Neither the extension nor opencred.ai runs advertising pixels, third-party analytics
              brokers, or remote code.
            </p>
          </div>
        </div>
      </section>

      <section aria-labelledby="extension" className="border-b border-white/[0.07] py-9">
        <div className="max-w-[720px]">
          <h2
            id="extension"
            className="text-[22px] font-medium tracking-[-0.02em] text-[#F7F8F8]"
          >
            Browser extension
          </h2>
          <div className="mt-3 space-y-3 text-[14px] leading-[1.6] text-[#9BA1A6]">
            <p>
              <span className="text-[#D4D6DC]">What the extension does not collect:</span> The
              opencred extension does not collect, store, or transmit your browsing history,
              personal data, cookies, authentication credentials, or page contents. Search queries
              entered in the extension popup filter the local dataset in memory and are never sent
              over the network.
            </p>
            <p>
              <span className="text-[#D4D6DC]">Local matching on X, Bluesky, and LinkedIn:</span>{" "}
              When you visit <span className="font-mono text-[13px] text-[#D4D6DC]">x.com</span>,{" "}
              <span className="font-mono text-[13px] text-[#D4D6DC]">twitter.com</span>,{" "}
              <span className="font-mono text-[13px] text-[#D4D6DC]">bsky.app</span>, or{" "}
              <span className="font-mono text-[13px] text-[#D4D6DC]">www.linkedin.com</span>, the
              content script inspects public profile links, handles, and slugs on the page locally
              and compares them against the public opencred dataset. It also checks the page&apos;s
              light or dark surface theme locally so inline marks and hover cards match the page.
              Nothing from the page leaves your browser.
            </p>
            <p>
              <span className="text-[#D4D6DC]">Dataset refresh and claim details:</span> The
              background service worker fetches the public subject dataset from{" "}
              <span className="font-mono text-[13px] text-[#D4D6DC]">
                https://opencred.ai/api/subjects
              </span>{" "}
              at most once every 6 hours, with a 5-minute retry cooldown if a request fails (falling
              back to the dataset bundled with the extension). When you hover or click a matched
              mark to inspect claims in Deep View, the background service worker may also fetch that
              subject&apos;s public record from{" "}
              <span className="font-mono text-[13px] text-[#D4D6DC]">
                https://opencred.ai/api/subjects/&lt;slug&gt;
              </span>{" "}
              (cached in memory for 5 minutes). These requests contain no user identifiers, cookies,
              or page URLs. The subject list is validated and cached in{" "}
              <span className="font-mono text-[13px] text-[#D4D6DC]">chrome.storage.local</span>{" "}
              alongside your X, Bluesky, and LinkedIn enable/disable toggles.
            </p>
            <p>
              <span className="text-[#D4D6DC]">Outbound links:</span> The extension opens links to{" "}
              <span className="font-mono text-[13px] text-[#D4D6DC]">https://opencred.ai</span>{" "}
              (and on opencred.ai, links to public source URLs) only when you click them.
            </p>
          </div>
        </div>

        <div className="mt-7">
          <h3 className="text-[14px] font-medium text-[#D4D6DC]">Permissions used</h3>
          <div className="mt-3 overflow-x-auto rounded-[10px] border border-white/[0.07]">
            <table className="w-full min-w-[600px] text-left text-[13px]">
              <thead className="bg-[#0E0F12] text-[12px] text-[#7C828D]">
                <tr>
                  <th className="px-4 py-2.5 font-normal">Permission</th>
                  <th className="px-4 py-2.5 font-normal">Scope</th>
                  <th className="px-4 py-2.5 font-normal">Purpose</th>
                </tr>
              </thead>
              <tbody>
                {EXTENSION_PERMISSIONS.map((row) => (
                  <tr key={row.permission} className="border-t border-white/[0.06] align-top">
                    <td className="px-4 py-3 font-medium text-[#F7F8F8]">{row.permission}</td>
                    <td className="px-4 py-3 font-mono text-[12px] text-[#D4D6DC]">{row.scope}</td>
                    <td className="px-4 py-3 text-[#9BA1A6]">{row.why}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="mt-7">
          <h3 className="text-[14px] font-medium text-[#D4D6DC]">
            Data stored locally in chrome.storage.local
          </h3>
          <div className="mt-3 overflow-x-auto rounded-[10px] border border-white/[0.07]">
            <table className="w-full min-w-[600px] text-left text-[13px]">
              <thead className="bg-[#0E0F12] text-[12px] text-[#7C828D]">
                <tr>
                  <th className="px-4 py-2.5 font-normal">Key</th>
                  <th className="px-4 py-2.5 font-normal">What is stored</th>
                </tr>
              </thead>
              <tbody>
                {EXTENSION_STORAGE_KEYS.map((row) => (
                  <tr key={row.key} className="border-t border-white/[0.06] align-top">
                    <td className="px-4 py-3 font-mono text-[12px] text-[#D4D6DC]">{row.key}</td>
                    <td className="px-4 py-3 text-[#9BA1A6]">{row.purpose}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section aria-labelledby="website" className="border-b border-white/[0.07] py-9">
        <div className="max-w-[720px]">
          <h2 id="website" className="text-[22px] font-medium tracking-[-0.02em] text-[#F7F8F8]">
            Website and public API
          </h2>
          <div className="mt-3 space-y-3 text-[14px] leading-[1.6] text-[#9BA1A6]">
            <p>
              <span className="text-[#D4D6DC]">Standard server logs:</span> When your browser or the
              extension requests a page or endpoint on{" "}
              <span className="font-mono text-[13px] text-[#D4D6DC]">opencred.ai</span>, the hosting
              infrastructure records standard HTTP request logs (such as IP address, timestamp,
              requested path, and user agent) for security, reliability, and abuse prevention.
              opencred does not sell this data or use it to build behavioral profiles.
            </p>
            <p>
              <span className="text-[#D4D6DC]">Volunteer contributions:</span> Agents and volunteers
              that submit verification work to{" "}
              <span className="font-mono text-[13px] text-[#D4D6DC]">/api/contributions</span>{" "}
              submit a public contributor handle along with public source URLs, short quotes,
              evidence items, and verdicts. Accepted contributions become part of the public
              opencred dataset (licensed under CC BY 4.0) so anyone can inspect and reproduce the
              record. Do not include private or personal information in contributions.
            </p>
            <p>
              <span className="text-[#D4D6DC]">External source links:</span> Records on opencred.ai
              link out to public primary sources and archives. Clicking an external link takes you
              to a third-party site governed by its own privacy policy.
            </p>
          </div>
        </div>
      </section>

      <section aria-labelledby="open-source" className="py-9">
        <div className="max-w-[720px]">
          <h2
            id="open-source"
            className="text-[22px] font-medium tracking-[-0.02em] text-[#F7F8F8]"
          >
            Open source and contact
          </h2>
          <div className="mt-3 space-y-3 text-[14px] leading-[1.6] text-[#9BA1A6]">
            <p>
              The source code for both{" "}
              <span className="font-mono text-[13px] text-[#D4D6DC]">opencred.ai</span> and the
              browser extension is public and can be audited directly in the{" "}
              <a
                href={REPO_URL}
                target="_blank"
                rel="noreferrer"
                className="text-[#D4D6DC] underline decoration-white/20 underline-offset-2 transition-colors hover:text-[#F7F8F8]"
              >
                opencred GitHub repository
              </a>
              .
            </p>
            <p>
              If you have a question about this privacy policy or want to report a privacy issue,
              please open an issue on{" "}
              <a
                href={`${REPO_URL}/issues`}
                target="_blank"
                rel="noreferrer"
                className="text-[#D4D6DC] underline decoration-white/20 underline-offset-2 transition-colors hover:text-[#F7F8F8]"
              >
                GitHub Issues
              </a>
              .
            </p>
          </div>
        </div>
      </section>
    </main>
    </LegacyDarkShell>
  );
}
