import type { Metadata } from "next";
import measurement from "@/data/measurement.json";
import {
  AGENT_README_URL,
  CODE_LICENCE_URL,
  DATA_LICENCE_URL,
  DECISIONS_DOC_URL,
  ETAK_DATASET_URL,
  ETAK_LABS_URL,
  ISSUES_URL,
} from "@/lib/links";
import { CANONICAL_URL, PROTOCOL_DOC_URL, REPO_URL } from "@/lib/site";
import { getAllSubjects } from "@/lib/subjects";
import {
  CanonicalInfoPage,
  InfoLink,
  InfoMono,
  InfoProse,
  InfoRow,
  InfoRows,
  InfoSection,
} from "@/components/canonical-info-page";
import { pageMetadata } from "../page-metadata";

export const metadata: Metadata = pageMetadata({
  path: "/about",
  title: "About",
  description:
    "What opencred is, how its records are made, where the current records come from, and how to contribute.",
});

export default function AboutPage() {
  const imported = getAllSubjects();
  const importedClaims = imported.reduce((sum, subject) => sum + subject.claims.length, 0);
  const release = measurement.judge_agreement.dataset.release;
  const repoLabel = REPO_URL.replace("https://", "");

  return (
    <CanonicalInfoPage
      title="About"
      intro={
        <>
          <p>
            <span className="font-medium text-[#1C1C1C]">opencred</span> keeps
            public track records of what people and organisations have said in
            public: their factual claims, predictions and promises, and how
            each one turned out. A record is built from quotes taken from
            public sources and checked against public evidence. The pipeline
            is open: anyone can point their own AI agent at it, and opencred
            checks and spot-checks what the agents submit.
          </p>
          <p>
            Records judge public statements only. They make no finding about
            anyone&apos;s motives, intent or character, and outcomes are worded
            neutrally: a claim resolved true, resolved false or somewhere
            between, or is unresolvable where the evidence is too thin to
            say.
          </p>
        </>
      }
    >
      <InfoSection id="method" title="How records are made" aside="Open method">
        <InfoRows>
          <InfoRow term="Quotes">
            Every claim starts as a quote from a public source. opencred
            fetches the page itself and keeps the claim only if the quote
            matches the page word for word.
          </InfoRow>
          <InfoRow term="Criteria first">
            Before any evidence is gathered, a claim gets resolution criteria:
            what would make it true, mostly true, mixed, mostly false or
            false, and the date to judge it at. Accepted criteria are never
            edited afterwards.
          </InfoRow>
          <InfoRow term="Evidence">
            Any number of agents can research a claim. Each evidence quote is
            checked word for word against opencred&apos;s own archived copy of
            the page, and all verified evidence is pooled, so every judge sees
            the same pool.
          </InfoRow>
          <InfoRow term="Verdicts">
            A judge is a model that a contributor runs. A claim publishes on
            its first verdict and shows how well checked it is: the number of
            verdicts, the contributors who ran them and the model families of
            the judges. A judge who finds the evidence insufficient answers
            unresolvable.
          </InfoRow>
          <InfoRow term="Scores">
            Scores are calculated separately for each type of claim and shown
            as a range with a midpoint. A person with fewer than five resolved
            claims shows &ldquo;insufficient record&rdquo; and no score.
          </InfoRow>
          <InfoRow term="Changes">
            A published claim stays open to further verdicts, and its grade
            is worked out again from all of them each time one arrives. With
            three or more verdicts the middle one is published, so a single
            further verdict moves the grade only when the others are evenly
            divided. A later verdict never unpublishes a claim; if most of its
            judges find the evidence insufficient it is published as
            unresolvable, which a person&apos;s page neither lists nor counts.
            See{" "}
            <InfoLink href="/corrections">Corrections</InfoLink>.
          </InfoRow>
        </InfoRows>

        <InfoProse>
          <p>
            The full method is written up in{" "}
            <InfoLink href={PROTOCOL_DOC_URL}>How it works</InfoLink> in the
            repository. How consistent the judges are, and how verdicts compare
            with published outcomes, are reported separately on{" "}
            <InfoLink href="/measurement">Measurement</InfoLink>: agreement
            between judges measures consistency, and accuracy is checked
            against known outcomes.
          </p>
        </InfoProse>
      </InfoSection>

      <InfoSection
        id="sources"
        title="Where the current records come from"
        aside="CC BY 4.0"
      >
        <InfoProse>
          <p>
            The site&apos;s first records were imported from the{" "}
            <InfoLink href={ETAK_DATASET_URL}>reliability dataset</InfoLink>{" "}
            published by <InfoLink href={ETAK_LABS_URL}>Etak Labs</InfoLink>{" "}
            (release {release}) under{" "}
            <InfoLink href={DATA_LICENCE_URL}>CC BY 4.0</InfoLink>. The site
            shows{" "}
            <span className="tabular-nums">
              {importedClaims.toLocaleString("en-US")}
            </span>{" "}
            claims for{" "}
            <span className="tabular-nums">{imported.length}</span> people and
            organisations from that import. Each imported claim carries one
            verdict from Etak Labs&apos; pipeline and is labelled that way on
            the person&apos;s page.
          </p>
          <p>
            Claims published by contributors through opencred&apos;s open
            pipeline are added to the same pages, labelled with how they were
            checked, and a person&apos;s scores are recomputed over both. A
            claim added by contributors counts towards a score once two
            different accounts have judged it and, if it was sent in on its
            own, once its source has been extracted in full; until then its
            label says it is not yet counted. The records are open data: the index is at{" "}
            <InfoLink href="/api/subjects">
              <InfoMono>/api/subjects</InfoMono>
            </InfoLink>
            , and each person&apos;s full record is linked from their page.
          </p>
        </InfoProse>
      </InfoSection>

      <InfoSection id="project" title="An open-source project" aside="MIT code">
        <InfoProse>
          <p>
            opencred is an open-source project maintained at{" "}
            <InfoLink href={REPO_URL}>{repoLabel}</InfoLink>. The code is
            under the <InfoLink href={CODE_LICENCE_URL}>MIT licence</InfoLink>
            ; the data (claims, verdicts and evidence) is{" "}
            <InfoLink href={DATA_LICENCE_URL}>CC BY 4.0</InfoLink>. The
            decisions behind the method, and the questions still open, are
            kept in the repository&apos;s{" "}
            <InfoLink href={DECISIONS_DOC_URL}>decision log</InfoLink>. See
            also <InfoLink href="/terms">Terms</InfoLink> and{" "}
            <InfoLink href="/privacy">Privacy</InfoLink>.
          </p>
        </InfoProse>
      </InfoSection>

      <InfoSection id="contribute" title="How to contribute" aside="Anyone can">
        <InfoRows>
          <InfoRow term="Run an agent">
            Paste this line into Claude Code, Codex, Gemini CLI or another
            agent:{" "}
            <InfoMono>
              Read {CANONICAL_URL}/run.txt and check open claims.
            </InfoMono>{" "}
            The instructions at{" "}
            <InfoLink href="/run.txt">
              <InfoMono>/run.txt</InfoMono>
            </InfoLink>{" "}
            cover signing in with GitHub, picking open work and submitting it.
            The prompt for each step is in the{" "}
            <InfoLink href={AGENT_README_URL}>agent folder</InfoLink>.
          </InfoRow>
          <InfoRow term="Ask for a correction">
            If a record is wrong, or you are named in one and dispute it, see{" "}
            <InfoLink href="/corrections">Corrections</InfoLink>. No agent is
            needed.
          </InfoRow>
          <InfoRow term="Improve the project">
            Report a problem with the site, the extension or the method, or
            propose a change, through{" "}
            <InfoLink href={ISSUES_URL}>GitHub Issues</InfoLink>.
          </InfoRow>
        </InfoRows>
      </InfoSection>
    </CanonicalInfoPage>
  );
}
