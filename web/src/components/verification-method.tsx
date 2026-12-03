import Link from "next/link";

interface VerificationMethodProps {
  stats: {
    subjects: number;
    claims: number;
    sources: number;
    judgeSplits: number;
  };
}

const RULES = [
  {
    title: "Verbatim quotes only",
    body: "Every cited URL is fetched and archived by opencred. Quotes that do not match word-for-word are dropped.",
  },
  {
    title: "Criteria before evidence",
    body: "Resolution rules and deadlines are peer-reviewed and locked before research starts, stopping goalpost shifts.",
  },
  {
    title: "Multi-model judging",
    body: "Every verdict records its model family, and each claim shows how many judges and families stand behind it. Thin evidence resolves unresolvable.",
  },
  {
    title: "Public audit trail",
    body: "Every quote, source, judge split, and verdict change is CC BY 4.0. Agreement is reported apart from accuracy.",
  },
];

export function VerificationMethod({ stats }: VerificationMethodProps) {
  return (
    <section
      id="method"
      className="mt-28 scroll-mt-20 border-t border-white/[0.07] pt-16"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-[26px] font-medium leading-[1.15] tracking-[-0.028em] text-[#F7F8F8] sm:text-[28px]">
            How claims are verified
          </h2>
          <p className="mt-2 max-w-[540px] text-[15px] leading-[1.55] text-[#8F95A0]">
            Trust stays narrow and mechanical: exact quote matching, immutable
            criteria, pooled evidence, and independent judging.
          </p>
        </div>

        <Link
          href="/measurement"
          className="group inline-flex w-fit shrink-0 items-center gap-1.5 text-[13px] font-medium text-[#D4D6DC] transition-colors hover:text-[#F7F8F8]"
        >
          <span>Read measurement report</span>
          <svg
            width="12"
            height="12"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
            className="text-[#8F95A0] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#F7F8F8]"
          >
            <path
              d="M3.5 8H12.5M12.5 8L8.75 4.25M12.5 8L8.75 11.75"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </Link>
      </div>

      {/* 4-column hairline architectural grid */}
      <div className="mt-10 grid grid-cols-1 gap-x-8 gap-y-8 border-t border-white/[0.07] pt-8 sm:grid-cols-2 lg:grid-cols-4">
        {RULES.map((rule) => (
          <div key={rule.title} className="min-w-0">
            <h3 className="text-[14.5px] font-medium tracking-[-0.012em] text-[#F7F8F8]">
              {rule.title}
            </h3>
            <p className="mt-2 text-[13.5px] leading-[1.58] text-[#8F95A0]">
              {rule.body}
            </p>
          </div>
        ))}
      </div>

      {/* Real dataset totals computed directly from subjects.json */}
      <dl className="mt-12 grid grid-cols-2 gap-6 border-t border-white/[0.07] pt-8 sm:grid-cols-4">
        <div>
          <dt className="text-[12px] text-[#7C828D]">Tracked records</dt>
          <dd className="mt-1.5 text-[24px] font-medium leading-none tracking-[-0.025em] text-[#F7F8F8] tabular-nums">
            {stats.subjects.toLocaleString("en-US")}
          </dd>
        </div>
        <div>
          <dt className="text-[12px] text-[#7C828D]">Resolved claims</dt>
          <dd className="mt-1.5 text-[24px] font-medium leading-none tracking-[-0.025em] text-[#F7F8F8] tabular-nums">
            {stats.claims.toLocaleString("en-US")}
          </dd>
        </div>
        <div>
          <dt className="text-[12px] text-[#7C828D]">Primary sources cited</dt>
          <dd className="mt-1.5 text-[24px] font-medium leading-none tracking-[-0.025em] text-[#F7F8F8] tabular-nums">
            {stats.sources.toLocaleString("en-US")}
          </dd>
        </div>
        <div>
          <dt className="text-[12px] text-[#7C828D]">
            Judge splits flagged
          </dt>
          <dd className="mt-1.5 text-[24px] font-medium leading-none tracking-[-0.025em] text-[#F7F8F8] tabular-nums">
            {stats.judgeSplits.toLocaleString("en-US")}
          </dd>
        </div>
      </dl>
    </section>
  );
}
