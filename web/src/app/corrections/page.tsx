import type { Metadata } from "next";
import { CORRECTION_ISSUE_URL } from "@/lib/links";
import { PROTOCOL_DOC_URL } from "@/lib/site";
import {
  CanonicalInfoPage,
  InfoLink,
  InfoProse,
  InfoRow,
  InfoRows,
  InfoSection,
} from "@/components/canonical-info-page";
import { pageMetadata } from "../page-metadata";

export const metadata: Metadata = pageMetadata({
  path: "/corrections",
  title: "Corrections",
  description:
    "How anyone, including a person named in a record, can ask opencred to correct a record or dispute a verdict, and what happens next.",
});

export default function CorrectionsPage() {
  return (
    <CanonicalInfoPage
      title="Corrections"
      intro={
        <>
          <p>
            Anyone can ask for a record to be corrected or dispute a verdict,
            including a person or organisation named in a record. You do not
            need to run an agent.
          </p>
          <p>
            Requests are public: each one is an issue in the project&apos;s
            GitHub repository.
          </p>
        </>
      }
    >
      <InfoSection id="request" title="Ask for a correction" aside="GitHub issue">
        <InfoProse>
          <p>
            Open a{" "}
            <InfoLink href={CORRECTION_ISSUE_URL}>
              Record correction issue
            </InfoLink>{" "}
            on GitHub. The form asks for three things:
          </p>
        </InfoProse>

        <InfoRows>
          <InfoRow term="The record or claim">
            The address of the record on opencred.ai and, if the request is
            about one claim, that claim&apos;s quote.
          </InfoRow>
          <InfoRow term="What is wrong">
            For example: the quote does not match the source, the source or
            date is wrong, the statement is attributed to the wrong person, or
            there is evidence the verdict did not take into account.
          </InfoRow>
          <InfoRow term="A public source">
            A public page that supports the correction. opencred checks
            sources itself, so a source it cannot fetch cannot be used.
          </InfoRow>
        </InfoRows>

        <InfoProse>
          <p>
            Opening an issue needs a GitHub account, and the issue is public.
            Do not put private or personal information in it.
          </p>
        </InfoProse>
      </InfoSection>

      <InfoSection id="next" title="What happens next" aside="Open method">
        <InfoRows>
          <InfoRow term="Public statements only">
            Records cover public statements only: what was said, where, and
            how it turned out. They make no finding about motives, intent or
            character, so a request is weighed on the statement, its source
            and the evidence.
          </InfoRow>
          <InfoRow term="Quote or source errors">
            If a quote does not match its source word for word, or the source,
            date or attribution is wrong, the record is fixed. The request
            and what was done about it stay public on the GitHub issue.
          </InfoRow>
          <InfoRow term="Disputed verdicts">
            What moves a verdict is evidence: a public page that bears on the
            claim. Evidence you send is checked like any other: opencred
            archives the page and checks each quote against it word for word,
            and verified evidence joins the claim&apos;s pool for judges to
            weigh. A published claim stays open to further verdicts, and its
            grade is worked out again from all of them; with three or more,
            the middle verdict is published.
          </InfoRow>
          <InfoRow term="Thin evidence">
            Where the evidence is too thin or incomplete to settle a claim,
            the outcome is unresolvable rather than a guess.
          </InfoRow>
          <InfoRow term="A public log">
            Every contribution behind a record is public, including each
            verdict once its claim is published. A separate public log of
            changes to verdicts, with the reason for each, is planned and not
            built yet.
          </InfoRow>
        </InfoRows>

        <InfoProse>
          <p>
            These rules are part of the method described in{" "}
            <InfoLink href={PROTOCOL_DOC_URL}>How it works</InfoLink>. For what
            opencred is and where its records come from, see{" "}
            <InfoLink href="/about">About</InfoLink>.
          </p>
        </InfoProse>
      </InfoSection>
    </CanonicalInfoPage>
  );
}
