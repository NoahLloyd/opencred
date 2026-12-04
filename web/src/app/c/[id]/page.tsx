import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { pageMetadata } from "@/app/page-metadata";
import { ClaimPageView } from "@/components/claims/claim-page";
import { getClaimPageData, loadLiveStateForWeb } from "@/lib/contributors";
import { getLiveSlimSubjects } from "@/lib/live-subjects";
import { getSlimSubjects } from "@/lib/subjects";

interface ClaimRouteProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: ClaimRouteProps) {
  const { id } = await params;
  const decodedId = decodeURIComponent(id);
  return pageMetadata({
    path: `/c/${encodeURIComponent(decodedId)}`,
    title: `Claim ${decodedId}`,
    description: `Evidence and verification status for claim ${decodedId} on opencred.`,
  });
}

async function LiveClaim({ params }: ClaimRouteProps) {
  await connection();
  const { id } = await params;
  const decodedId = decodeURIComponent(id);
  const [{ state }, subjects] = await Promise.all([
    loadLiveStateForWeb(),
    getLiveSlimSubjects().catch(() => getSlimSubjects()),
  ]);
  const data = getClaimPageData(state, decodedId, new Date());
  if (!data) notFound();

  return <ClaimPageView data={data} subjects={subjects} />;
}

export default function ClaimPage({ params }: ClaimRouteProps) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-white p-8">
          <div className="mx-auto max-w-[668px] space-y-4">
            <div className="h-[110px] rounded-[18px] bg-[#FAFAFA]" />
            <div className="h-[100px] rounded-[18px] bg-[#FAFAFA]" />
          </div>
        </div>
      }
    >
      <LiveClaim params={params} />
    </Suspense>
  );
}
