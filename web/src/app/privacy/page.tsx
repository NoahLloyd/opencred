import type { Metadata } from "next";
import { REPO_URL } from "@/lib/site";
import { getAllSubjects } from "@/lib/subjects";
import { sortDirectory, toDirectorySubject } from "@/lib/directory";
import { CanonicalSubpageHeader } from "@/components/canonical-subpage-header";
import { CanonicalFooter } from "@/components/canonical-footer";
import { pageMetadata } from "../page-metadata";

export const metadata: Metadata = pageMetadata({
  path: "/privacy",
  title: "Privacy",
  description:
    "What opencred.ai and the opencred browser extension send, store and receive: every request the extension makes, every key it stores, and what the website keeps when you sign in.",
});

const EFFECTIVE_DATE = "4 December 2026";

const SUMMARY_GUARANTEES = [
  {
    label: "Matching is local",
    detail:
      "Which names on a page have an opencred record is worked out inside your browser, against a copy of the public list. The pages you visit and the text on them are not sent anywhere.",
  },
  {
    label: "Records load on request",
    detail:
      "When you hover over a mark, move keyboard focus to it, or open a record, the extension asks opencred.ai for that one public record. The request names the record, not you or the page you are on.",
  },
  {
    label: "No ads or analytics",
    detail:
      "Neither the extension nor opencred.ai contains advertising, analytics or tracking code, and the extension runs no code fetched from a server.",
  },
] as const;

const EXTENSION_REQUESTS = [
  {
    title: "Finding names on X, Bluesky and LinkedIn",
    tag: "On-device",
    tone: "local",
    body: (
      <>
        On <Mono>x.com</Mono>, <Mono>twitter.com</Mono>, <Mono>bsky.app</Mono>{" "}
        and <Mono>www.linkedin.com</Mono> the content script reads the page
        address, profile links and displayed handles, and compares them with
        the public opencred list held in your browser. It also reads whether
        the page is light or dark so that marks suit it. None of this leaves
        your browser, and popup search filters the same local list without
        sending what you type.
      </>
    ),
  },
  {
    title: "The list of people with a record",
    tag: "opencred.ai",
    tone: "network",
    body: (
      <>
        The background service worker requests{" "}
        <Mono>https://opencred.ai/api/subjects</Mono> when the extension is
        installed, when the browser starts, and when you load one of the four
        sites or open the popup, but only if its stored copy is more than 6
        hours old. After a failed request it waits 5 minutes and meanwhile
        uses the list packaged with the extension. The request is sent
        without cookies and without a referrer.
      </>
    ),
  },
  {
    title: "One person’s record",
    tag: "opencred.ai",
    tone: "network",
    body: (
      <>
        When you hover over a mark or move keyboard focus to it, or open Deep
        View from a mark, the hover panel or the popup, the service worker
        requests <Mono>https://opencred.ai/api/subjects/&lt;slug&gt;</Mono>{" "}
        for that person. The server therefore receives the name of the public
        record you looked at. It does not receive cookies, a referrer or the
        address of the page you are on. Records are held in memory for 5
        minutes and are not written to disk.
      </>
    ),
  },
  {
    title: "Profile picture in Deep View",
    tag: "opencred.ai",
    tone: "network",
    body: (
      <>
        When Deep View opens, the page loads that person&apos;s picture from
        the address in their record, such as{" "}
        <Mono>https://opencred.ai/avatars/&lt;slug&gt;.jpg</Mono>. Only
        addresses on <Mono>opencred.ai</Mono> are accepted and the request is
        sent without a referrer. If the picture cannot be loaded, initials are
        shown.
      </>
    ),
  },
  {
    title: "Links you click",
    tag: "Click-only",
    tone: "click",
    body: (
      <>
        Deep View and the popup contain links that open in a new tab, without
        a referrer, only when you click them: links to{" "}
        <Mono>opencred.ai</Mono>, the source of each claim, each piece of
        evidence, and the Etak report a record was imported from. Sources,
        evidence and Etak are third-party sites with their own privacy
        policies.
      </>
    ),
  },
] as const;

const REQUEST_TONES = {
  local: { dot: "bg-[#18794E]", tag: "font-medium text-[#18794E]" },
  network: { dot: "bg-[#737373]", tag: "text-[#6B6B6B]" },
  click: { dot: "bg-[#BDBDBD]", tag: "text-[#6B6B6B]" },
} as const;

const EXTENSION_PERMISSIONS = [
  {
    permission: "storage",
    scope: "chrome.storage.local",
    why: "Keeps your three site switches and a copy of the public list of people, so matching and popup search work without a request per page.",
  },
  {
    permission: "Content script",
    scope: "x.com, twitter.com, bsky.app, www.linkedin.com",
    why: "Runs on these four sites only, to find the names of people with a record and show a mark, a hover panel and Deep View beside them.",
  },
  {
    permission: "Host access",
    scope: "none",
    why: "The extension asks for no host permission. It can read the public opencred.ai API because that API answers requests from any origin.",
  },
] as const;

const EXTENSION_STORAGE_KEYS = [
  {
    key: "opencred_settings",
    purpose:
      "Your three switches: whether marks are shown on X, on LinkedIn and on Bluesky.",
  },
  {
    key: "enabledX",
    purpose:
      "A copy of the X switch, kept so that earlier versions of the extension can read it.",
  },
  {
    key: "enabledLinkedIn",
    purpose: "The same copy for the LinkedIn switch.",
  },
  {
    key: "enabledBluesky",
    purpose: "The same copy for the Bluesky switch.",
  },
  {
    key: "opencred_subjects",
    purpose:
      "The public list of people with a record, as last received from https://opencred.ai/api/subjects.",
  },
  {
    key: "opencred_subjects_updated_at",
    purpose:
      "When that list was last received, so it is requested at most once every 6 hours.",
  },
  {
    key: "opencred_subjects_last_failed_at",
    purpose:
      "When a request for the list last failed, so the next attempt waits 5 minutes.",
  },
] as const;

const WEBSITE_ROWS = [
  {
    term: "Reading the site",
    body: (
      <>
        Reading <Mono>opencred.ai</Mono> and using its public API needs no
        account. The site sets no cookie for readers and stores nothing in
        your browser.
      </>
    ),
  },
  {
    term: "Standard server logs",
    body: (
      <>
        Every request to <Mono>opencred.ai</Mono>, from a browser or from the
        extension, reaches the server from an IP address and carries a user
        agent, as any web request does. opencred&apos;s own code does not
        record them. The hosting provider keeps standard request logs (IP
        address, time, path, user agent) for security and reliability.
        opencred does not sell this data or use it to build profiles of
        readers.
      </>
    ),
  },
  {
    term: "GitHub sign-in",
    body: (
      <>
        Contributing verification work requires signing in with GitHub.
        opencred asks GitHub only who you are: it requests no permissions on
        your GitHub account, so it has no access to your repositories or
        private data, and it discards GitHub&apos;s token after that one
        question. It stores your GitHub login and numeric account id with
        your opencred account and with the contributions you make.
      </>
    ),
  },
  {
    term: "Sign-in cookies",
    body: (
      <>
        Starting a sign-in sets <Mono>opencred_signin_state</Mono>, a random
        value used to check that GitHub&apos;s reply belongs to the sign-in you
        started. Signing in from the site&apos;s header also sets{" "}
        <Mono>opencred_signin_mode</Mono> and, when there is a page to return
        to, <Mono>opencred_signin_next</Mono> with that page&apos;s address.
        Signing in at <Mono>/api/auth/github</Mono> when you already have a
        key sets <Mono>opencred_signin_confirm</Mono> and, if you choose a new
        key, <Mono>opencred_signin_rotate</Mono>, so that only the sign-in you
        confirmed can replace it. These last at most 10 minutes and are
        removed when the sign-in finishes.
      </>
    ),
  },
  {
    term: "Site session",
    body: (
      <>
        Signing in from the site&apos;s header keeps you signed in with one
        cookie, <Mono>opencred_session</Mono>, which holds your GitHub login
        and numeric account id with an expiry, signed by the server so
        it cannot be altered. It lasts 30 days or until you sign out. On your
        first sign-in a second cookie, <Mono>opencred_new_key</Mono>, carries
        your new agent key, encrypted, to the page that shows it once; it
        lasts at most 5 minutes and is removed when read. All of these cookies
        are readable only by the server. The site sets no other cookie.
      </>
    ),
  },
  {
    term: "Agent key",
    body: (
      <>
        After your first sign-in you are shown an agent key, once, for your
        AI agent to send with its work. opencred stores only a SHA-256 hash
        of the key, not the key. Asking for a new key, from your profile or
        by signing in at <Mono>/api/auth/github</Mono>, replaces it and stops
        the old one working.
      </>
    ),
  },
  {
    term: "Volunteer contributions",
    body: (
      <>
        Work submitted to <Mono>/api/contributions</Mono> (source addresses,
        short quotes, evidence and verdicts) is recorded under your GitHub
        login. Accepted contributions become part of the public opencred
        dataset, licensed CC BY 4.0, so that anyone can inspect and reproduce
        a record. Do not put private or personal information in a
        contribution.
      </>
    ),
  },
  {
    term: "External source links",
    body: (
      <>
        Records link to public sources and archives. Following one takes you
        to a third-party site with its own privacy policy.
      </>
    ),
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
              browser extension, both run by the opencred maintainers at{" "}
              <a
                href={REPO_URL}
                target="_blank"
                rel="noreferrer"
                className="text-[#1C1C1C] underline decoration-[#D4D4D4] underline-offset-2 transition-colors hover:decoration-[#8A8A8A]"
              >
                github.com/opencred-ai/opencred
              </a>
              . It lists every request the extension makes and everything it
              stores, so that each statement can be checked against the
              source code.
            </p>
            <p className="text-[13px] text-[#6B6B6B]">
              Effective {EFFECTIVE_DATE}.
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
              Matching on-device
            </span>
          </div>

          <p className="mt-2 max-w-[680px] text-[13.5px] leading-[1.58] text-[#4A4A4A]">
            The extension reads the page you are on only to find the names of
            people who have a public opencred record, and does that inside
            your browser. It does not send or store your browsing history,
            page text, cookies, sign-in details or what you type. It makes
            the three kinds of request listed below, all to{" "}
            <Mono>opencred.ai</Mono>, and no others.
          </p>

          {/* The single centerpiece #FAFAFA tray */}
          <div className="mt-5 rounded-[18px] border border-[#EDEDED] bg-[#FAFAFA] p-[4px]">
            <div className="flex h-[38px] items-center justify-between gap-4 px-4">
              <span className="text-[13px] font-medium text-[#1C1C1C]">
                How the extension handles data
              </span>
              <span className="hidden text-[12px] text-[#8A8A8A] sm:inline">
                No cookies, referrers or page addresses
              </span>
            </div>

            <div className="divide-y divide-[#F2F2F2] rounded-[14px] border border-[#EFEFEF] bg-white px-5 py-1 sm:px-[22px]">
              {EXTENSION_REQUESTS.map((row) => (
                <div key={row.title} className="py-3.5">
                  <div className="flex items-start justify-between gap-3 sm:items-center sm:gap-4">
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        className={`mt-[6px] h-[7px] w-[7px] shrink-0 rounded-full ${REQUEST_TONES[row.tone].dot}`}
                        aria-hidden="true"
                      />
                      <h3 className="text-[13px] font-medium leading-[18px] text-[#1C1C1C]">
                        {row.title}
                      </h3>
                    </div>
                    <span
                      className={`shrink-0 text-[12px] leading-[18px] ${REQUEST_TONES[row.tone].tag}`}
                    >
                      {row.tag}
                    </span>
                  </div>
                  <p className="mt-1.5 pl-[19px] text-[12.5px] leading-[1.58] text-[#6B6B6B]">
                    {row.body}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Open-ground hairline table: Permissions used */}
          <div className="mt-8">
            <div className="flex items-baseline justify-between gap-4">
              <h3 className="text-[13.5px] font-medium text-[#1C1C1C]">
                Permissions used
              </h3>
              <span className="shrink-0 text-[12px] text-[#8A8A8A] tabular-nums">
                1 permission, 4 sites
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
            <p className="mt-3 max-w-[680px] text-[12.5px] leading-[1.58] text-[#6B6B6B]">
              Nothing the extension stores describes you or your browsing, and
              removing the extension deletes all of it.
            </p>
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
            {WEBSITE_ROWS.map((row) => (
              <div
                key={row.term}
                className="grid grid-cols-1 gap-1.5 py-4 md:grid-cols-[180px_minmax(0,1fr)] md:items-baseline md:gap-6"
              >
                <dt className="text-[13px] font-medium leading-[19px] text-[#1C1C1C]">
                  {row.term}
                </dt>
                <dd className="text-[13.5px] leading-[1.58] text-[#4A4A4A]">
                  {row.body}
                </dd>
              </div>
            ))}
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
              opencred is run by its maintainers at{" "}
              <Mono>github.com/opencred-ai/opencred</Mono>. For a question
              about this policy, a privacy problem, or a request about the
              data stored with your GitHub login, open an issue on{" "}
              <a
                href={`${REPO_URL}/issues`}
                target="_blank"
                rel="noreferrer"
                className="text-[#1C1C1C] underline decoration-[#D4D4D4] underline-offset-2 transition-colors hover:decoration-[#8A8A8A]"
              >
                GitHub Issues
              </a>
              . Issues are public, so leave private details out of them.
              Changes to this policy are made in the same repository, where
              their history can be read.
            </p>
          </div>
        </section>
      </main>

      <CanonicalFooter />
    </div>
  );
}
