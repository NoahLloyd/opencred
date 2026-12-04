import { NextResponse } from "next/server";
import { listContributorsLeaderboard, loadLiveStateForWeb, normalizeLeaderboardWindow } from "@/lib/contributors";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "public, max-age=30",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(request: Request) {
  const window = normalizeLeaderboardWindow(new URL(request.url).searchParams.get("window"));
  const { state, seed } = await loadLiveStateForWeb();
  return NextResponse.json(listContributorsLeaderboard(state, new Date(), { window, seed }), { headers: CORS_HEADERS });
}
