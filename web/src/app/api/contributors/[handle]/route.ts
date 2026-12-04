import { NextResponse } from "next/server";
import { getContributorProfile, loadLiveStateForWeb } from "@/lib/contributors";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "public, max-age=30",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(_request: Request, context: RouteContext<"/api/contributors/[handle]">) {
  const { handle } = await context.params;
  const { state, store } = await loadLiveStateForWeb();
  const profile = await getContributorProfile(state, store, decodeURIComponent(handle), new Date());
  if (!profile) {
    return NextResponse.json({ error: "Contributor not found", handle }, { status: 404, headers: CORS_HEADERS });
  }
  return NextResponse.json(profile, { headers: CORS_HEADERS });
}
