import Link from "next/link";
import { getAllSubjects } from "@/lib/subjects";
import { sortDirectory, toDirectorySubject } from "@/lib/directory";
import { CanonicalSubpageHeader } from "@/components/canonical-subpage-header";
import { CanonicalFooter } from "@/components/canonical-footer";

/**
 * The canonical light layout for a page of text (/about, /corrections, /terms): the same header,
 * footer, widths and type as /measurement and /privacy.
 */
export function CanonicalInfoPage({
  title,
  intro,
  children,
}: {
  title: string;
  intro: React.ReactNode;
  children: React.ReactNode;
}) {
  const searchableSubjects = sortDirectory(getAllSubjects().map(toDirectorySubject));

  return (
    <div className="flex min-h-screen flex-col bg-white text-[#1C1C1C]">
      <CanonicalSubpageHeader subjects={searchableSubjects} />

      <main className="mx-auto w-full max-w-[888px] flex-1 px-6 pt-12 pb-16">
        <section>
          <h1 className="text-[26px] font-medium leading-[32px] tracking-[-0.025em] text-[#1C1C1C]">
            {title}
          </h1>
          <div className="mt-3 max-w-[660px] space-y-2.5 text-[14.5px] leading-[1.58] text-[#4A4A4A]">
            {intro}
          </div>
        </section>

        {children}
      </main>

      <CanonicalFooter />
    </div>
  );
}

/** A titled section. `id` is the heading's id, so `/page#id` links to it. */
export function InfoSection({
  id,
  title,
  aside,
  children,
}: {
  id: string;
  title: string;
  aside?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="mt-12">
      <div className="flex items-baseline justify-between gap-4">
        <h2
          id={id}
          className="scroll-mt-20 text-[18px] font-medium leading-[24px] tracking-[-0.018em] text-[#1C1C1C]"
        >
          {title}
        </h2>
        {aside && (
          <span className="shrink-0 text-[12.5px] text-[#6B6B6B]">{aside}</span>
        )}
      </div>
      {children}
    </section>
  );
}

/** Paragraphs of body text under a section heading. */
export function InfoProse({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-3 max-w-[700px] space-y-2.5 text-[13.5px] leading-[1.58] text-[#4A4A4A]">
      {children}
    </div>
  );
}

/** A hairline list of term and description rows. */
export function InfoRows({ children }: { children: React.ReactNode }) {
  return (
    <dl className="mt-4 divide-y divide-[#F2F2F2] border-y border-[#EFEFEF]">
      {children}
    </dl>
  );
}

export function InfoRow({
  term,
  children,
}: {
  term: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-1 gap-1.5 py-4 md:grid-cols-[180px_minmax(0,1fr)] md:items-baseline md:gap-6">
      <dt className="text-[13px] font-medium leading-[19px] text-[#1C1C1C]">
        {term}
      </dt>
      <dd className="text-[13.5px] leading-[1.58] text-[#4A4A4A]">{children}</dd>
    </div>
  );
}

const LINK_CLASS =
  "text-[#1C1C1C] underline decoration-[#D4D4D4] underline-offset-2 transition-colors hover:decoration-[#8A8A8A]";

/**
 * A link in body text: a site path stays in the tab, any other address opens in a new one. A path
 * that serves data or text instead of a page (/api/…, /run.txt) is a plain link, so the browser
 * does not fetch it ahead of the click.
 */
export function InfoLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  if (href.startsWith("/api/") || href.endsWith(".txt")) {
    return (
      <a href={href} className={LINK_CLASS}>
        {children}
      </a>
    );
  }
  if (href.startsWith("/")) {
    return (
      <Link href={href} className={LINK_CLASS}>
        {children}
      </Link>
    );
  }
  return (
    <a href={href} target="_blank" rel="noreferrer" className={LINK_CLASS}>
      {children}
    </a>
  );
}

export function InfoMono({ children }: { children: React.ReactNode }) {
  return (
    <span className="font-mono text-[12px] text-[#1C1C1C] [overflow-wrap:anywhere]">
      {children}
    </span>
  );
}
