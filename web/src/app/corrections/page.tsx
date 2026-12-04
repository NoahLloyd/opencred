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
            date or attribution is wrong, the record is fixed and the change
            is logged as a record fix.
          </InfoRow>
          <InfoRow term="Disputed verdicts">
            A published verdict changes only on new verified evidence: a page
            that is not already in the claim&apos;s evidence pool, or one
            dated after the verdict, which judges then cite in reaching a
            different verdict. Judging the same evidence again does not change
            a verdict. Evidence you send is checked like any other: opencred
            archives the page and checks each quote against it word for word.
          </InfoRow>
          <InfoRow term="Thin evidence">
            Where the evidence is too thin or incomplete to settle a claim,
            the outcome is unresolvable rather than a guess.
          </InfoRow>
          <InfoRow term="A public log">
            Every change to a verdict is logged publicly with its reason: new
            evidence, method change or record fix.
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
