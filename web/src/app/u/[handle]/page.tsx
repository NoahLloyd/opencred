import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { pageMetadata } from "@/app/page-metadata";
import { CanonicalFooter } from "@/components/canonical-footer";
import { CanonicalSubpageHeader } from "@/components/canonical-subpage-header";
import { ContributorProfileView } from "@/components/contributors/contributor-profile";
import { getContributorProfile, loadLiveStateForWeb } from "@/lib/contributors";
import { getLiveSlimSubjects } from "@/lib/live-subjects";
import { getSlimSubjects } from "@/lib/subjects";

interface ContributorRouteProps {
  params: Promise<{ handle: string }>;
}

export async function generateMetadata({ params }: ContributorRouteProps) {
  const { handle } = await params;
  const decoded = decodeURIComponent(handle).replace(/^@/, "");
  return pageMetadata({
    path: `/u/${encodeURIComponent(decoded)}`,
    title: `@${decoded}`,
    description: `Public contributions by @${decoded} on opencred.`,
    type: "profile",
  });
}

async function LiveProfile({ params }: ContributorRouteProps) {
  await connection();
  const { handle } = await params;
  const decoded = decodeURIComponent(handle).replace(/^@/, "");
  const { state, store } = await loadLiveStateForWeb();
  const profile = await getContributorProfile(state, store, decoded, new Date());
  if (!profile) notFound();

  return <ContributorProfileView initialProfile={profile} />;
}

async function HeaderWithSubjects() {
  await connection();
  const subjects = await getLiveSlimSubjects().catch(() => getSlimSubjects());
  return <CanonicalSubpageHeader subjects={subjects} />;
}

export default function ContributorProfilePage({ params }: ContributorRouteProps) {
  const fallbackSubjects = getSlimSubjects();
  return (
    <div className="flex min-h-screen flex-col bg-white text-[#1C1C1C]">
      <Suspense fallback={<CanonicalSubpageHeader subjects={fallbackSubjects} />}>
        <HeaderWithSubjects />
      </Suspense>
      <div className="flex-1">
        <Suspense
          fallback={
            <main className="mx-auto w-full max-w-[868px] px-6 pt-10 pb-20">
              <div className="h-[46px] w-[220px] rounded-full bg-[#F5F5F5]" />
              <div className="mt-6 h-[180px] rounded-[18px] bg-[#FAFAFA]" />
            </main>
          }
        >
          <LiveProfile params={params} />
        </Suspense>
      </div>
      <CanonicalFooter />
    </div>
  );
}
