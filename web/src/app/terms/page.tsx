import type { Metadata } from "next";
import {
  CODE_LICENCE_URL,
  DATA_LICENCE_URL,
  ETAK_LABS_URL,
  ISSUES_URL,
} from "@/lib/links";
import { REPO_URL } from "@/lib/site";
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
  path: "/terms",
  title: "Terms",
  description:
    "The terms opencred is offered on: MIT code, CC BY 4.0 data with attribution, records provided as is, and corrections through the corrections page.",
});

export default function TermsPage() {
  return (
    <CanonicalInfoPage
      title="Terms"
      intro={
        <p>
          These terms cover{" "}
          <span className="font-medium text-[#1C1C1C]">opencred.ai</span>, its
          public API and the opencred browser extension. They are short
          because the project is open: the code and the data are both under
          open licences.
        </p>
      }
    >
      <InfoSection id="licences" title="Licences" aside="Open">
        <InfoRows>
          <InfoRow term="Code">
            The code is under the{" "}
            <InfoLink href={CODE_LICENCE_URL}>MIT licence</InfoLink>. The
            source is at <InfoLink href={REPO_URL}>GitHub</InfoLink>.
          </InfoRow>
          <InfoRow term="Data">
            The data (claims, verdicts and evidence) is under{" "}
            <InfoLink href={DATA_LICENCE_URL}>CC BY 4.0</InfoLink>. You may
            copy, share and adapt it for any purpose as long as you give
            attribution: credit opencred, link to the licence and say if you
            changed anything. Records imported from the reliability dataset
            published by <InfoLink href={ETAK_LABS_URL}>Etak Labs</InfoLink>{" "}
            are under the same licence and should credit Etak Labs as well.
          </InfoRow>
        </InfoRows>
      </InfoSection>

      <InfoSection id="records" title="Records" aside="As is">
        <InfoRows>
          <InfoRow term="Provided as is">
            Records are provided as is. They are produced by AI agents and
            automated checks, they can contain errors, and they change as new
            evidence is verified. Nothing guarantees that a record is
            complete, current or correct.
          </InfoRow>
          <InfoRow term="What a record is">
            A record reads public statements against public evidence. It makes
            no finding about anyone&apos;s motives, intent or character.
          </InfoRow>
          <InfoRow term="Corrections">
            If a record is wrong, or you dispute one, use{" "}
            <InfoLink href="/corrections">Corrections</InfoLink>.
          </InfoRow>
        </InfoRows>

        <InfoProse>
          <p>
            Questions about these terms can be raised through{" "}
            <InfoLink href={ISSUES_URL}>GitHub Issues</InfoLink>. How the site
            and the extension handle data is covered in{" "}
            <InfoLink href="/privacy">Privacy</InfoLink>.
          </p>
        </InfoProse>
      </InfoSection>
    </CanonicalInfoPage>
  );
}
