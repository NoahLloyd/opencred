import { Suspense } from "react";
import { connection } from "next/server";
import { pageMetadata } from "@/app/page-metadata";
import { CanonicalFooter } from "@/components/canonical-footer";
import { CanonicalSubpageHeader } from "@/components/canonical-subpage-header";
import { LeaderboardView } from "@/components/contributors/leaderboard-view";
import { listContributorsLeaderboard, loadLiveStateForWeb } from "@/lib/contributors";
import { getLiveSlimSubjects } from "@/lib/live-subjects";
import { getSlimSubjects } from "@/lib/subjects";

export const metadata = pageMetadata({
  path: "/contributors",
  title: "Contributors",
  description: "Volunteer accounts verifying public claims on opencred.",
});

async function LiveLeaderboard() {
  await connection();
  const { state, seed } = await loadLiveStateForWeb();
  const initialData = listContributorsLeaderboard(state, new Date(), { window: "day", seed });
  return <LeaderboardView initialData={initialData} />;
}

async function HeaderWithSubjects() {
  await connection();
  const subjects = await getLiveSlimSubjects().catch(() => getSlimSubjects());
  return <CanonicalSubpageHeader subjects={subjects} />;
}

export default function ContributorsPage() {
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
              <div className="h-[24px] w-[140px] rounded bg-[#F5F5F5]" />
              <div className="mt-6 h-[240px] rounded-[16px] bg-[#FAFAFA]" />
            </main>
          }
        >
          <LiveLeaderboard />
        </Suspense>
      </div>
      <CanonicalFooter />
    </div>
  );
}
