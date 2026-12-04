import { NextResponse } from "next/server";
import { activityLimit, activitySummary } from "@/lib/activity";
import { loadEtakSeed } from "@/lib/contributions/seed";
import { loadState } from "@/lib/contributions/state";
import { storeFromEnvironment } from "@/lib/contributions/store";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "public, max-age=30",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

/**
 * Who is contributing and what the record holds: contributors active lately, totals, a leaderboard
 * and the latest contributions (see activitySummary). `?limit=` sets how many leaderboard rows and
 * recent events are returned: 10 by default, 50 at most. The import's share is computed once per
 * server instance, so a request costs one read of the state.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const limit = activityLimit(url.searchParams.get("limit"));
  const live = url.searchParams.get("live") === "1";
  const seed = await loadEtakSeed();
  const state = await loadState(storeFromEnvironment(), seed);
  const headers = live
    ? { ...CORS_HEADERS, "Cache-Control": "no-store" }
    : CORS_HEADERS;
  return NextResponse.json(activitySummary(state, seed, new Date(), { limit }), { headers });
}
