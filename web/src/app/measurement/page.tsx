import type { Metadata } from "next";
import Link from "next/link";
import measurement from "@/data/measurement.json";
import { REPO_URL } from "@/lib/site";
import { LegacyDarkShell } from "@/components/legacy-dark-shell";

export const metadata: Metadata = {
  title: "Measurement",
  description:
    "How consistent opencred's judges are, and how its verdicts compare with published outcomes, reported separately.",
};

type Figure = {
  label: string;
  measures: string;
  count: number;
  n: number;
  share: number | null;
};

type Grades = Record<string, number>;

const GRADE_LABELS: [string, string][] = [
  ["true", "true"],
  ["mostly_true", "mostly true"],
  ["mixed", "mixed"],
  ["mostly_false", "mostly false"],
  ["false", "false"],
  ["unresolvable", "unresolvable"],
  ["not_yet_due", "not yet due"],
];

const SOURCE_FILES = [
  ["packages/core/src/measurement.ts", "measurement code"],
  ["packages/core/scripts/measurement-report.ts", "script that writes these figures"],
  ["data/etak", "Etak records"],
  ["data/known-outcomes", "known-outcome sets"],
];

function percent(figure: Figure): string {
  if (figure.share === null) return "–";
  if (figure.count > 0 && figure.share < 0.005) return "<1%";
  return `${Math.round(figure.share * 100)}%`;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function gradeSummary(grades: Grades): string {
  return GRADE_LABELS.filter(([key]) => grades[key] > 0)
    .map(([key, label]) => `${label} ${grades[key]}`)
    .join(" · ");
}

function KindPill({ kind }: { kind: "consistency" | "accuracy" }) {
  return (
    <span
      className={`inline-flex h-6 items-center rounded-full border px-2.5 text-[11.5px] font-medium tracking-[0.01em] ${
        kind === "accuracy"
          ? "border-[#34D399]/30 bg-[#34D399]/[0.08] text-[#6EE7B7]"
          : "border-white/[0.12] bg-white/[0.05] text-[#D4D6DC]"
      }`}
    >
      {kind === "accuracy" ? "Accuracy" : "Consistency"}
    </span>
  );
}

function SectionHeading({
  kind,
  title,
  children,
}: {
  kind: "consistency" | "accuracy";
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="max-w-[720px]">
      <KindPill kind={kind} />
      <h2 className="mt-3 text-[22px] font-medium tracking-[-0.02em] text-[#F7F8F8]">
        {title}
      </h2>
      <div className="mt-2 space-y-2 text-[14px] leading-[1.6] text-[#9BA1A6]">
        {children}
      </div>
    </div>
  );
}

function FigureCard({ figure }: { figure: Figure }) {
  return (
    <div className="min-w-0 rounded-[10px] border border-white/[0.07] bg-[#0E0F12] px-4 py-4">
      <div className="text-[28px] font-medium leading-none tracking-[-0.03em] text-[#F7F8F8] tabular-nums">
        {percent(figure)}
      </div>
      <div className="mt-1.5 text-[12px] text-[#7C828D] tabular-nums">
        {figure.count.toLocaleString("en-US")} of {figure.n.toLocaleString("en-US")}
      </div>
      <p className="mt-3 text-[13px] leading-[1.45] text-[#9BA1A6]">
        {figure.label}
      </p>
    </div>
  );
}

function EmptyCard({ title, text }: { title: string; text: string }) {
  return (
    <div className="min-w-0 rounded-[10px] border border-dashed border-white/[0.10] px-4 py-4">
      <div className="text-[14px] font-medium text-[#D4D6DC]">{title}</div>
      <p className="mt-1.5 text-[13px] leading-[1.45] text-[#7C828D]">{text}</p>
    </div>
  );
}

export default function MeasurementPage() {
  const judges = measurement.judge_agreement;
  const reruns = measurement.rerun_stability;
  const known = measurement.known_outcomes;
  const disagreed = judges.figures.disagreed.count;
  const withoutJudgeRecord = Object.values(judges.without_judge_record as Record<string, number>).reduce(
    (sum, count) => sum + count,
    0,
  );
  const abstentionsByJudge = Object.entries(judges.abstentions_by_judge as Record<string, number>);
  const agreementBySet = new Map(
    [...known.agreement.independent, ...known.agreement.self].map((set) => [set.set, set]),
  );
  const sets = known.sets as Record<string, { title: string; grader: string; grading_url: string }>;
  const holdoutBySet = new Map<string, number>();
  for (const [key, count] of Object.entries(known.holdout.composition as Record<string, number>)) {
    const set = key.split("/")[0]!;
    holdoutBySet.set(set, (holdoutBySet.get(set) ?? 0) + count);
  }
  const compositionGroups = [
    { title: "Graded independently", rows: known.composition.independent },
    { title: "Graded by the speaker", rows: known.composition.self },
  ];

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
          Measurement
        </h1>
        <div className="mt-3 max-w-[720px] space-y-3 text-[15px] leading-[1.6] text-[#9BA1A6]">
          <p>
            opencred reports two kinds of figures and keeps them apart.{" "}
            <span className="text-[#D4D6DC]">Consistency</span> figures count how often judges, or
            repeated runs of the same step, reach the same verdict. They show how stable the method
            is, not whether it is right: two models can agree and both be wrong.
          </p>
          <p>
            <span className="text-[#D4D6DC]">Accuracy</span> figures compare opencred&apos;s
            verdicts with outcomes that someone else has already published. Every figure shows the
            number of records it is out of.
          </p>
        </div>
      </section>

      <section aria-labelledby="judges" className="border-b border-white/[0.07] py-9">
        <SectionHeading kind="consistency" title="Agreement between judges">
          <p id="judges">
            Etak Labs ran opencred&apos;s method as a central pipeline, with two blind judges from
            different model families on every claim. These figures cover its full published run
            (dataset release {judges.dataset.release}): every claim with a record of its judges,{" "}
            {(judges.panels + judges.single_judge).toLocaleString("en-US")} of{" "}
            {judges.claims.toLocaleString("en-US")}. Where the judges differed, both grades come from
            the claim&apos;s disagreement note.
          </p>
          <p>
            A judge who finds the evidence insufficient (unresolvable) while the other gives a
            verdict is counted apart from two judges who give different verdicts, because the two
            call for different rules.
          </p>
        </SectionHeading>

        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <FigureCard figure={judges.figures.agreed} />
          <FigureCard figure={judges.figures.abstained} />
          <FigureCard figure={judges.figures.disagreed} />
          <FigureCard figure={judges.figures.not_yet_due_differs} />
        </div>

        <h3 className="mt-7 text-[14px] font-medium text-[#D4D6DC]">
          The {plural(disagreed, "claim")} where judges gave different verdicts
        </h3>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FigureCard figure={judges.figures.disagreed_same_side} />
          <FigureCard figure={judges.figures.disagreed_opposite_side} />
        </div>

        <ul className="mt-6 max-w-[720px] list-disc space-y-1.5 pl-5 text-[13px] leading-[1.55] text-[#7C828D]">
          {abstentionsByJudge.length > 0 && (
            <li>
              Who found the evidence insufficient:{" "}
              {abstentionsByJudge.map(([judge, count]) => `${judge} ${count.toLocaleString("en-US")}`).join(", ")}.
            </li>
          )}
          <li>
            {plural(judges.single_judge, "claim")} had only one judge, because judge B failed to
            run, and {judges.single_judge === 1 ? "is" : "are"} left out. The figures above are out
            of {judges.panels.toLocaleString("en-US")}.
          </li>
          <li>
            The other {withoutJudgeRecord.toLocaleString("en-US")} claims have no record of their
            judges and are not counted (
            {Object.entries(judges.without_judge_record as Record<string, number>)
              .sort(([, a], [, b]) => b - a)
              .map(([outcome, count]) => `${outcome.replaceAll("_", " ")} ${count.toLocaleString("en-US")}`)
              .join(", ")}
            ).
          </li>
          <li>
            Etak published judge A&apos;s grade, but later checks changed the published outcome on{" "}
            {judges.outcome_changed_after_judging} of the claims where the judges differed. These
            figures compare the judges&apos; own grades, not the published outcome.
          </li>
          <li>
            Same side means both verdicts lean the same way (mixed counts as next to both sides);
            opposite sides means one leans true and the other false.
          </li>
        </ul>
      </section>

      <section aria-labelledby="reruns" className="border-b border-white/[0.07] py-9">
        <SectionHeading kind="consistency" title="Stability on re-runs">
          <p id="reruns">
            How often doing a step again changes the verdict, reported separately for research
            (finding evidence again, then judging it) and for judging (judging the same evidence
            again). Re-runs come from spot checks, where an outside auditor re-does a random sample
            of contributions.
          </p>
        </SectionHeading>

        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {[reruns.research, reruns.judging].map((step) =>
            step.pairs === 0 ? (
              <EmptyCard
                key={step.step}
                title={step.step === "research" ? "Research re-runs" : "Judging re-runs"}
                text="No re-runs recorded yet."
              />
            ) : (
              <FigureCard key={step.step} figure={step.figures.changed} />
            ),
          )}
        </div>

        <p className="mt-6 max-w-[720px] text-[13px] leading-[1.55] text-[#7C828D]">
          In its own runs, Etak Labs found that re-running research changed about one verdict in
          three, while re-judging the same evidence changed about one in fourteen. Those runs are not
          in this repository, so they are not counted here.
        </p>
      </section>

      <section aria-labelledby="known" className="py-9">
        <SectionHeading kind="accuracy" title="Agreement with known outcomes">
          <p id="known">
            Known-outcome sets are claims whose outcome a credible grader has already published.
            Comparing opencred&apos;s verdicts with them is the accuracy check. Each set will be
            reported on its own, never pooled: exact grade, same side, opposite side, and how often
            opencred found the evidence insufficient, each with and without the records where
            mapping the grader&apos;s outcome onto opencred&apos;s scale was a judgement call.
            Claims not yet due are left out.
          </p>
        </SectionHeading>

        {known.opencred_verdicts === 0 && (
          <div className="mt-6 max-w-[720px] rounded-[10px] border border-white/[0.10] bg-[#111215] px-4 py-3.5">
            <div className="text-[14px] font-medium text-[#F7F8F8]">Accuracy is not measured yet</div>
            <p className="mt-1 text-[13px] leading-[1.5] text-[#9BA1A6]">
              opencred has not yet judged any claim in these sets, so there is no accuracy figure to
              show. Below is what the development set holds.
            </p>
          </div>
        )}

        {compositionGroups.map((group) => (
          <div key={group.title} className="mt-8">
            <h3 className="text-[14px] font-medium text-[#D4D6DC]">{group.title}</h3>
            {group.title === "Graded by the speaker" && (
              <p className="mt-1 max-w-[720px] text-[13px] leading-[1.5] text-[#7C828D]">
                These outcomes are the speaker&apos;s own reading of what happened, so they are
                always reported apart from independently graded sets.
              </p>
            )}
            <div className="mt-3 overflow-x-auto rounded-[10px] border border-white/[0.07]">
              <table className="w-full min-w-[720px] text-left text-[13px]">
                <thead className="bg-[#0E0F12] text-[12px] text-[#7C828D]">
                  <tr>
                    <th className="px-4 py-2.5 font-normal">Set</th>
                    <th className="px-4 py-2.5 font-normal tabular-nums">Records</th>
                    <th className="px-4 py-2.5 font-normal">Published outcomes</th>
                    <th className="px-4 py-2.5 font-normal">Judgement calls</th>
                    <th className="px-4 py-2.5 font-normal">Judged by opencred</th>
                  </tr>
                </thead>
                <tbody>
                  {group.rows.map((row) => {
                    const set = sets[row.set];
                    const agreement = agreementBySet.get(row.set);
                    const settled = row.records - (agreement?.not_yet_due_excluded ?? 0);
                    return (
                      <tr key={row.set} className="border-t border-white/[0.06] align-top">
                        <td className="px-4 py-3">
                          <div className="text-[#F7F8F8]">{set?.title ?? row.set}</div>
                          {set && (
                            <a
                              href={set.grading_url}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-0.5 block text-[12px] text-[#7C828D] transition-colors hover:text-[#F7F8F8]"
                            >
                              {set.grader}
                            </a>
                          )}
                        </td>
                        <td className="px-4 py-3 text-[#D4D6DC] tabular-nums">{row.records}</td>
                        <td className="px-4 py-3 text-[#9BA1A6] tabular-nums">
                          {gradeSummary(row.grades)}
                        </td>
                        <td className="px-4 py-3 text-[#9BA1A6] tabular-nums">{row.judgement_calls}</td>
                        <td className="px-4 py-3 text-[#9BA1A6] tabular-nums">
                          {agreement?.all.compared ?? 0} of {settled} settled
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))}

        <div className="mt-8 max-w-[720px] space-y-2 text-[13px] leading-[1.55] text-[#7C828D]">
          <h3 className="text-[14px] font-medium text-[#D4D6DC]">Sealed holdout</h3>
          <p>
            Another {known.holdout.records} records (
            {[...holdoutBySet].map(([set, count]) => `${set} ${count}`).join(", ")}) are kept
            outside this repository so the method cannot be tuned on them. They will be scored
            rarely, against a fixed method version, and only their totals published. They have not
            been scored yet.
          </p>
          <p className="break-all">
            SHA-256 of the holdout&apos;s canonical JSON:{" "}
            <span className="font-mono text-[12px] text-[#9BA1A6]">
              {known.holdout.canonical_sha256}
            </span>
          </p>
        </div>
      </section>

      <section className="border-t border-white/[0.07] pt-7 text-[13px] leading-[1.55] text-[#7C828D]">
        <p>
          These figures are computed by open code from records in the repository and can be
          reproduced by anyone:{" "}
          {SOURCE_FILES.map(([path, label], i) => (
            <span key={path}>
              {i > 0 && ", "}
              <a
                href={`${REPO_URL}/tree/main/${path}`}
                target="_blank"
                rel="noreferrer"
                className="text-[#9BA1A6] underline decoration-white/20 underline-offset-2 transition-colors hover:text-[#F7F8F8]"
              >
                {label}
              </a>
            </span>
          ))}
          .
        </p>
      </section>
    </main>
    </LegacyDarkShell>
  );
}
