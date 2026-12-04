import type { Metadata } from "next";
import measurement from "@/data/measurement.json";
import { REPO_URL } from "@/lib/site";
import { getAllSubjects } from "@/lib/subjects";
import { sortDirectory, toDirectorySubject } from "@/lib/directory";
import { CanonicalSubpageHeader } from "@/components/canonical-subpage-header";
import { CanonicalFooter } from "@/components/canonical-footer";
import { pageMetadata } from "../page-metadata";

export const metadata: Metadata = pageMetadata({
  path: "/measurement",
  title: "Measurement",
  description:
    "How consistent opencred's judges are, and how its verdicts compare with published outcomes, reported separately.",
});

type Grades = Record<string, number>;

type GradeSpec = {
  key: string;
  label: string;
  color: string;
  hollow?: boolean;
};

const GRADE_SPECS: GradeSpec[] = [
  { key: "true", label: "true", color: "#18794E" },
  { key: "mostly_true", label: "mostly true", color: "#6BB892" },
  { key: "mixed", label: "mixed", color: "#A3A3A3" },
  { key: "mostly_false", label: "mostly false", color: "#D99B58" },
  { key: "false", label: "false", color: "#B45309" },
  { key: "unresolvable", label: "unresolvable", color: "#D4D4D4" },
  { key: "not_yet_due", label: "not yet due", color: "#FFFFFF", hollow: true },
];

const SOURCE_FILES: [string, string][] = [
  ["packages/core/src/measurement.ts", "measurement code"],
  ["packages/core/scripts/measurement-report.ts", "script that writes these figures"],
  ["data/etak", "Etak records"],
  ["data/known-outcomes", "known-outcome sets"],
];

function formatPanelShare(count: number, n: number): string {
  if (n === 0) return "–";
  const share = count / n;
  if (count > 0 && share < 0.004) return "<1%";
  if (count > 0 && share < 0.01) return `${(share * 100).toFixed(1)}%`;
  return `${Math.round(share * 100)}%`;
}

function formatPercent(share: number | null, count: number): string {
  if (share === null) return "–";
  if (count > 0 && share < 0.005) return "<1%";
  return `${Math.round(share * 100)}%`;
}

function plural(n: number, word: string): string {
  return `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;
}

function gradeCaption(grades: Grades): string {
  return GRADE_SPECS.filter(({ key }) => (grades[key] ?? 0) > 0)
    .map(({ key, label }) => `${(grades[key] ?? 0).toLocaleString("en-US")} ${label}`)
    .join(", ");
}

function ChevronIcon() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="mt-[3px] shrink-0 text-[#8A8A8A] transition-transform duration-150 group-open:rotate-90"
    >
      <path
        d="M9 6l6 6-6 6"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function OutcomeMixBar({ grades, total }: { grades: Grades; total: number }) {
  if (total <= 0) return null;
  const segments = GRADE_SPECS.filter(({ key }) => (grades[key] ?? 0) > 0);

  return (
    <div
      className="flex h-[7px] w-full gap-[1.5px] overflow-hidden rounded-[3.5px]"
      aria-hidden="true"
    >
      {segments.map((spec) => {
        const count = grades[spec.key] ?? 0;
        const pct = (count / total) * 100;
        return (
          <div
            key={spec.key}
            title={`${count} ${spec.label}`}
            className={
              spec.hollow
                ? "h-full rounded-[2px] border border-[#C8C8C8] bg-white"
                : "h-full rounded-[1px]"
            }
            style={{
              width: `${pct}%`,
              minWidth: "4px",
              backgroundColor: spec.hollow ? undefined : spec.color,
            }}
          />
        );
      })}
    </div>
  );
}

export default function MeasurementPage() {
  const judges = measurement.judge_agreement;
  const reruns = measurement.rerun_stability;
  const known = measurement.known_outcomes;

  const searchableSubjects = sortDirectory(
    getAllSubjects().map(toDirectorySubject),
  );

  const panels = judges.panels;
  const disagreedTotal = judges.figures.disagreed.count;
  const withoutJudgeRecord = Object.values(
    judges.without_judge_record as Record<string, number>,
  ).reduce((sum, count) => sum + count, 0);

  const abstentionsByJudge = Object.entries(
    judges.abstentions_by_judge as Record<string, number>,
  );

  const judgeRows = [
    {
      key: "agreed",
      title: "Judges gave the same grade",
      detail: null,
      count: judges.outcomes.agreed,
      dotColor: "#18794E",
      shareColor: "#18794E",
      barMinWidth: undefined,
    },
    {
      key: "abstained",
      title: "One judge found the evidence insufficient",
      detail:
        abstentionsByJudge.length > 0
          ? `While another gave a verdict (${abstentionsByJudge
              .map(([judge, count]) => `${judge} ${count.toLocaleString("en-US")}`)
              .join(", ")})`
          : "While another gave a verdict",
      count: judges.outcomes.abstained,
      dotColor: "#D4D4D4",
      shareColor: "#4A4A4A",
      barMinWidth: undefined,
    },
    {
      key: "disagreed_same_side",
      title: "Different verdicts: same side, differing in degree",
      detail: "Both verdicts lean the same way (mixed counts as next to both sides)",
      count: judges.outcomes.disagreed_same_side,
      dotColor: "#D99B58",
      shareColor: "#4A4A4A",
      barMinWidth: undefined,
    },
    {
      key: "disagreed_opposite_side",
      title: "Different verdicts: opposite sides",
      detail: `One leans true and the other false (${judges.outcomes.disagreed_opposite_side.toLocaleString("en-US")} of the ${disagreedTotal.toLocaleString("en-US")} different verdicts)`,
      count: judges.outcomes.disagreed_opposite_side,
      dotColor: "#B45309",
      shareColor: "#B45309",
      barMinWidth: "7px",
    },
    {
      key: "not_yet_due_differs",
      title: "Not yet due differs",
      detail: "One judge found the claim not yet due while another did not",
      count: judges.outcomes.not_yet_due_differs,
      dotColor: "#8A8A8A",
      shareColor: "#6B6B6B",
      barMinWidth: "4px",
    },
  ];

  const agreementBySet = new Map(
    [...known.agreement.independent, ...known.agreement.self].map((set) => [
      set.set,
      set,
    ]),
  );

  const sets = known.sets as Record<
    string,
    { title: string; grader: string; grading_url: string }
  >;

  const holdoutBySet = new Map<string, number>();
  for (const [key, count] of Object.entries(
    known.holdout.composition as Record<string, number>,
  )) {
    const set = key.split("/")[0]!;
    holdoutBySet.set(set, (holdoutBySet.get(set) ?? 0) + count);
  }

  const compositionGroups = [
    {
      title: "Graded independently",
      note: null,
      rows: known.composition.independent,
    },
    {
      title: "Graded by the speaker",
      note: "These outcomes are the speaker's own reading of what happened, so they are always reported apart from independently graded sets.",
      rows: known.composition.self,
    },
  ];

  const settledTotal = [
    ...known.composition.independent,
    ...known.composition.self,
  ].reduce((sum, row) => {
    const agreement = agreementBySet.get(row.set);
    return sum + (row.records - (agreement?.not_yet_due_excluded ?? 0));
  }, 0);

  const comparedTotal = [
    ...known.agreement.independent,
    ...known.agreement.self,
  ].reduce((sum, set) => sum + set.all.compared, 0);

  const hasReruns = reruns.research.pairs > 0 || reruns.judging.pairs > 0;

  return (
    <div className="flex min-h-screen flex-col bg-white text-[#1C1C1C]">
      <CanonicalSubpageHeader subjects={searchableSubjects} />

      <main className="mx-auto w-full max-w-[888px] flex-1 px-6 pt-12 pb-16">
        {/* Page Header */}
        <section>
          <h1 className="text-[26px] font-medium leading-[32px] tracking-[-0.025em] text-[#1C1C1C]">
            Measurement
          </h1>

          <div className="mt-3 max-w-[660px] space-y-2.5 text-[14.5px] leading-[1.58] text-[#4A4A4A]">
            <p>
              opencred reports two kinds of figures and keeps them apart.{" "}
              <span className="font-medium text-[#1C1C1C]">Consistency</span>{" "}
              figures count how often judges, or repeated runs of the same step,
              reach the same verdict. They show how stable the method is, not
              whether it is right: two models can agree and both be wrong.
            </p>
            <p>
              <span className="font-medium text-[#1C1C1C]">Accuracy</span>{" "}
              figures compare opencred&apos;s verdicts with outcomes that
              someone else has already published. Every figure shows the number
              of records it is out of.
            </p>
          </div>

          {/* Two-row status ledger */}
          <dl className="mt-6 border-y border-[#EFEFEF] text-[13px] leading-[19px]">
            <div className="flex flex-col gap-1 border-b border-[#F2F2F2] py-3 sm:flex-row sm:items-baseline sm:gap-4">
              <dt className="w-[112px] shrink-0 font-medium text-[#1C1C1C]">
                Consistency
              </dt>
              <dd className="text-[#4A4A4A]">
                <span className="tabular-nums">
                  {panels.toLocaleString("en-US")}
                </span>{" "}
                two-judge panels from Etak Labs ({judges.dataset.release}):{" "}
                <span className="tabular-nums">
                  {formatPanelShare(judges.outcomes.agreed, panels)}
                </span>{" "}
                same grade,{" "}
                <span className="tabular-nums">
                  {formatPanelShare(judges.outcomes.abstained, panels)}
                </span>{" "}
                one judge abstained,{" "}
                <span className="tabular-nums">
                  {formatPanelShare(
                    judges.outcomes.disagreed_opposite_side,
                    panels,
                  )}
                </span>{" "}
                opposite sides.
              </dd>
            </div>
            <div className="flex flex-col gap-1 py-3 sm:flex-row sm:items-baseline sm:gap-4">
              <dt className="w-[112px] shrink-0 font-medium text-[#1C1C1C]">
                Accuracy
              </dt>
              <dd className="text-[#6B6B6B]">
                {known.opencred_verdicts === 0
                  ? "Not measured yet. opencred has not yet judged any claim in the known-outcome sets below."
                  : `${comparedTotal.toLocaleString("en-US")} of ${settledTotal.toLocaleString("en-US")} settled claims compared across ${Object.keys(sets).length} published sets.`}
              </dd>
            </div>
          </dl>
        </section>

        {/* Part 1: Agreement between judges */}
        <section aria-labelledby="judges" className="mt-12">
          <div className="flex items-baseline justify-between gap-4">
            <h2
              id="judges"
              className="text-[18px] font-medium leading-[24px] tracking-[-0.018em] text-[#1C1C1C]"
            >
              Agreement between judges
            </h2>
            <span className="shrink-0 text-[12.5px] text-[#6B6B6B]">
              Consistency
            </span>
          </div>

          <p className="mt-2 max-w-[680px] text-[13.5px] leading-[1.58] text-[#4A4A4A]">
            Etak Labs ran a central pipeline in which each claim that reached
            judging went to two judges, A and B. Judge A&apos;s verdict is the
            one that stands, so a claim imported from that run carries one
            verdict on this site, and judge B&apos;s grade is kept as a second
            reading. These figures cover the full published run (dataset
            release {judges.dataset.release}): every claim with a record of its
            judges,{" "}
            <span className="tabular-nums">
              {(panels + judges.single_judge).toLocaleString("en-US")}
            </span>{" "}
            of{" "}
            <span className="tabular-nums">
              {judges.claims.toLocaleString("en-US")}
            </span>
            . Where the judges differed, both grades come from the claim&apos;s
            disagreement note. A judge who finds the evidence insufficient
            (unresolvable) while the other gives a verdict is counted apart from
            two judges who give different verdicts, because the two call for
            different rules.
          </p>

          {/* The single centerpiece #FAFAFA tray */}
          <div className="mt-5 rounded-[18px] border border-[#EDEDED] bg-[#FAFAFA] p-[4px]">
            <div className="flex h-[38px] items-center justify-between gap-4 px-4">
              <span className="text-[13px] font-medium text-[#1C1C1C]">
                Two-judge panels (Etak Labs, {judges.dataset.release})
              </span>
              <span className="text-[12px] text-[#8A8A8A]">
                out of{" "}
                <span className="tabular-nums">
                  {panels.toLocaleString("en-US")}
                </span>{" "}
                panels
              </span>
            </div>

            <div className="rounded-[14px] border border-[#EFEFEF] bg-white px-5 pt-5 pb-2 sm:px-[22px]">
              {/* Proportional 5-segment stacked bar */}
              <div
                className="flex h-[14px] w-full gap-[2px] overflow-hidden rounded-[3px]"
                aria-hidden="true"
              >
                {judgeRows.map((row) => {
                  if (row.count <= 0) return null;
                  const pct = (row.count / panels) * 100;
                  return (
                    <div
                      key={row.key}
                      title={`${row.title}: ${row.count.toLocaleString("en-US")} of ${panels.toLocaleString("en-US")}`}
                      className="h-full"
                      style={{
                        width: `${pct}%`,
                        minWidth: row.barMinWidth,
                        flexShrink: row.barMinWidth ? 0 : undefined,
                        backgroundColor: row.dotColor,
                      }}
                    />
                  );
                })}
              </div>

              {/* 5 hairline breakdown rows */}
              <div className="mt-4 divide-y divide-[#F2F2F2] border-t border-[#F2F2F2]">
                {judgeRows.map((row) => (
                  <div
                    key={row.key}
                    className="flex items-start justify-between gap-3 py-[11px] sm:items-center sm:gap-4"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <span
                        className="mt-[6px] h-[7px] w-[7px] shrink-0 rounded-full"
                        style={{ backgroundColor: row.dotColor }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium leading-[18px] text-[#1C1C1C]">
                          {row.title}
                        </div>
                        {row.detail && (
                          <div className="mt-[2px] text-[12px] leading-[17px] text-[#6B6B6B]">
                            {row.detail}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-baseline gap-4 pt-[1px] sm:pt-0">
                      <span className="text-right text-[12.5px] text-[#6B6B6B] tabular-nums">
                        {row.count.toLocaleString("en-US")} of{" "}
                        {panels.toLocaleString("en-US")}
                      </span>
                      <span
                        className="w-[44px] text-right text-[13.5px] font-medium tabular-nums"
                        style={{ color: row.shareColor }}
                      >
                        {formatPanelShare(row.count, panels)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Open-ground chevron disclosure rows */}
          <div className="mt-4 divide-y divide-[#EFEFEF] border-b border-[#EFEFEF]">
            <details open className="group py-3.5">
              <summary className="flex cursor-pointer list-none items-start gap-2 select-none [&::-webkit-details-marker]:hidden">
                <ChevronIcon />
                <span className="text-[13px] font-medium leading-[18px] text-[#1C1C1C]">
                  Which claims are counted
                </span>
              </summary>
              <div className="mt-1.5 max-w-[760px] space-y-1.5 pl-5 text-[12.5px] leading-[1.55] text-[#6B6B6B]">
                <p>
                  {plural(judges.single_judge, "claim")} had only one judge,
                  because judge B failed to run, and{" "}
                  {judges.single_judge === 1 ? "is" : "are"} left out. The other{" "}
                  <span className="tabular-nums">
                    {withoutJudgeRecord.toLocaleString("en-US")}
                  </span>{" "}
                  claims have no record of their judges and are not counted (
                  {Object.entries(
                    judges.without_judge_record as Record<string, number>,
                  )
                    .sort(([, a], [, b]) => b - a)
                    .map(
                      ([outcome, count]) =>
                        `${outcome.replaceAll("_", " ")} ${count.toLocaleString("en-US")}`,
                    )
                    .join(", ")}
                  ).
                </p>
                <p>
                  Etak published judge A&apos;s grade, but later checks changed
                  the published outcome on{" "}
                  <span className="tabular-nums">
                    {judges.outcome_changed_after_judging.toLocaleString(
                      "en-US",
                    )}
                  </span>{" "}
                  of the claims where the judges differed. These figures compare
                  the judges&apos; own grades, not the published outcome.
                </p>
              </div>
            </details>

            <details open className="group py-3.5">
              <summary className="flex cursor-pointer list-none items-start justify-between gap-4 select-none [&::-webkit-details-marker]:hidden">
                <span className="flex items-start gap-2">
                  <ChevronIcon />
                  <span className="text-[13px] font-medium leading-[18px] text-[#1C1C1C]">
                    Stability on re-runs
                  </span>
                </span>
                <span className="shrink-0 text-[12px] text-[#8A8A8A] tabular-nums">
                  {hasReruns
                    ? `${(reruns.research.pairs + reruns.judging.pairs).toLocaleString("en-US")} spot-check pairs`
                    : "No re-runs recorded yet"}
                </span>
              </summary>
              <div className="mt-1.5 max-w-[760px] space-y-1.5 pl-5 text-[12.5px] leading-[1.55] text-[#6B6B6B]">
                <p>
                  How often doing a step again changes the verdict, reported
                  separately for research (finding evidence again, then judging
                  it) and for judging (judging the same evidence again), from
                  outside spot checks.
                </p>
                {hasReruns && (
                  <p className="text-[#4A4A4A] tabular-nums">
                    Research re-runs changed{" "}
                    {formatPercent(
                      reruns.research.figures.changed.share,
                      reruns.research.figures.changed.count,
                    )}{" "}
                    ({reruns.research.figures.changed.count} of{" "}
                    {reruns.research.figures.changed.n}). Judging re-runs
                    changed{" "}
                    {formatPercent(
                      reruns.judging.figures.changed.share,
                      reruns.judging.figures.changed.count,
                    )}{" "}
                    ({reruns.judging.figures.changed.count} of{" "}
                    {reruns.judging.figures.changed.n}).
                  </p>
                )}
                <p>
                  In its own runs, Etak Labs found that re-running research
                  changed about one verdict in three, while re-judging the same
                  evidence changed about one in fourteen. Those runs are not in
                  this repository, so they are not counted here.
                </p>
              </div>
            </details>
          </div>
        </section>

        {/* Part 2: Agreement with known outcomes */}
        <section aria-labelledby="known" className="mt-13">
          <div className="flex items-baseline justify-between gap-4">
            <h2
              id="known"
              className="text-[18px] font-medium leading-[24px] tracking-[-0.018em] text-[#1C1C1C]"
            >
              Agreement with known outcomes
            </h2>
            <span className="shrink-0 text-[12.5px] font-medium text-[#18794E]">
              Accuracy
            </span>
          </div>

          <div className="mt-2 max-w-[700px] space-y-2 text-[13.5px] leading-[1.58] text-[#4A4A4A]">
            <p>
              Known-outcome sets are claims whose outcome a grader has already
              published. Each set below names its grader, who is either
              independent of the speaker or the speaker themselves. Comparing
              opencred&apos;s verdicts with them is
              the accuracy check. Each set will be reported on its own, never
              pooled, with and without the records where mapping the
              grader&apos;s outcome onto opencred&apos;s scale was a judgement
              call. Claims not yet due are left out.
            </p>
            {known.opencred_verdicts === 0 && (
              <p className="text-[#6B6B6B]">
                opencred has not yet judged any claim in these sets, so there is
                no accuracy figure to show. Below is what the development set
                holds (
                <span className="tabular-nums">
                  {comparedTotal.toLocaleString("en-US")}
                </span>{" "}
                of{" "}
                <span className="tabular-nums">
                  {settledTotal.toLocaleString("en-US")}
                </span>{" "}
                settled claims judged).
              </p>
            )}
          </div>

          {/* Open-ground hairline table */}
          <div className="mt-6">
            <div className="hidden grid-cols-[minmax(0,1fr)_368px_52px_96px] items-center gap-4 border-b border-[#E6E6E6] pb-2 text-[11.5px] font-medium text-[#8A8A8A] md:grid">
              <span>Set</span>
              <span>Published outcomes</span>
              <span className="text-right">Records</span>
              <span className="text-right">Judgement calls</span>
            </div>

            {compositionGroups.map((group, groupIndex) => {
              const groupRecords = group.rows.reduce(
                (sum, row) => sum + row.records,
                0,
              );
              return (
                <div
                  key={group.title}
                  className={groupIndex === 0 ? "pt-3.5" : "pt-6"}
                >
                  <div className="flex items-baseline justify-between gap-4 pb-1.5">
                    <h3 className="text-[12.5px] font-medium text-[#4A4A4A]">
                      {group.title}
                    </h3>
                    <span className="shrink-0 text-[12px] text-[#8A8A8A] tabular-nums">
                      {plural(group.rows.length, "set")},{" "}
                      {plural(groupRecords, "record")}
                    </span>
                  </div>
                  {group.note && (
                    <p className="pb-2 text-[12px] leading-[17px] text-[#6B6B6B]">
                      {group.note}
                    </p>
                  )}

                  <div className="divide-y divide-[#F2F2F2] border-b border-[#F2F2F2]">
                    {group.rows.map((row) => {
                      const set = sets[row.set];
                      const agreement = agreementBySet.get(row.set);
                      const settled =
                        row.records - (agreement?.not_yet_due_excluded ?? 0);
                      const compared = agreement?.all.compared ?? 0;

                      return (
                        <div
                          key={row.set}
                          className="grid grid-cols-1 gap-2.5 py-3.5 md:grid-cols-[minmax(0,1fr)_368px_52px_96px] md:items-start md:gap-4"
                        >
                          {/* Set title + underlined grader link */}
                          <div className="min-w-0">
                            <div className="text-[13px] font-medium leading-[18px] text-[#1C1C1C]">
                              {set?.title ?? row.set}
                            </div>
                            {set && (
                              <a
                                href={set.grading_url}
                                target="_blank"
                                rel="noreferrer"
                                className="mt-1 inline-block text-[12px] leading-[16px] text-[#6B6B6B] underline decoration-[#D4D4D4] underline-offset-2 transition-colors hover:text-[#1C1C1C] hover:decoration-[#8A8A8A]"
                              >
                                {set.grader}
                              </a>
                            )}
                          </div>

                          {/* Published outcomes stacked bar + comma caption */}
                          <div className="min-w-0 pt-0.5">
                            <OutcomeMixBar
                              grades={row.grades}
                              total={row.records}
                            />
                            <p className="mt-1.5 text-[11.5px] leading-[16px] text-[#6B6B6B] tabular-nums">
                              {gradeCaption(row.grades)}
                            </p>
                            {compared > 0 && agreement && (
                              <p className="mt-1 text-[11.5px] leading-[16px] text-[#18794E] tabular-nums">
                                {compared} of {settled} settled judged:{" "}
                                {formatPercent(
                                  agreement.all.figures.exact.share,
                                  agreement.all.figures.exact.count,
                                )}{" "}
                                exact,{" "}
                                {formatPercent(
                                  agreement.all.figures.same_side.share,
                                  agreement.all.figures.same_side.count,
                                )}{" "}
                                same side
                              </p>
                            )}
                          </div>

                          {/* Records + Judgement calls */}
                          <div className="flex items-baseline gap-4 text-[12.5px] tabular-nums md:contents">
                            <div className="text-[#1C1C1C] md:text-right md:text-[13px] md:font-medium">
                              <span className="mr-1.5 text-[11.5px] font-normal text-[#8A8A8A] md:hidden">
                                Records
                              </span>
                              {row.records.toLocaleString("en-US")}
                            </div>
                            <div className="text-[#6B6B6B] md:text-right">
                              <span className="mr-1.5 text-[11.5px] text-[#8A8A8A] md:hidden">
                                Judgement calls
                              </span>
                              {row.judgement_calls.toLocaleString("en-US")}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Sealed holdout */}
          <div className="border-b border-[#EFEFEF] py-5">
            <div className="flex items-baseline justify-between gap-4">
              <h3 className="text-[13.5px] font-medium text-[#1C1C1C]">
                Sealed holdout
              </h3>
              <span className="shrink-0 text-[12px] text-[#8A8A8A] tabular-nums">
                {plural(known.holdout.records, "record")}, not scored yet
              </span>
            </div>
            <p className="mt-1.5 max-w-[720px] text-[12.5px] leading-[1.55] text-[#6B6B6B]">
              Another{" "}
              <span className="tabular-nums">
                {known.holdout.records.toLocaleString("en-US")}
              </span>{" "}
              records (
              {[...holdoutBySet]
                .map(
                  ([set, count]) =>
                    `${set} ${count.toLocaleString("en-US")}`,
                )
                .join(", ")}
              ) are kept outside this repository so the method cannot be tuned
              on them. They will be scored rarely, against a fixed method
              version, and only their totals published. They have not been
              scored yet.
            </p>
            <p className="mt-2 break-all text-[12px] leading-[17px] text-[#8A8A8A]">
              SHA-256 of the holdout&apos;s canonical JSON:{" "}
              <span className="font-mono text-[11.5px] text-[#4A4A4A]">
                {known.holdout.canonical_sha256}
              </span>
            </p>
          </div>

          {/* Open code reproduction */}
          <div className="py-5 text-[12.5px] leading-[1.6] text-[#6B6B6B]">
            <p>
              These figures are computed by open code from records in the
              repository and can be reproduced by anyone:{" "}
              {SOURCE_FILES.map(([path, label], i) => (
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
              .
            </p>
          </div>
        </section>
      </main>

      <CanonicalFooter />
    </div>
  );
}
