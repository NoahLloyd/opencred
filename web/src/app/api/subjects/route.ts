import { NextResponse } from "next/server";
import { getLiveSlimSubjects } from "@/lib/live-subjects";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "public, max-age=30",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

/** Every subject, from the Etak import and the contribution store together, with scores recomputed on read. */
export async function GET() {
  const subjects = (await getLiveSlimSubjects()).map((s) => ({
    ...s,
    url: `https://opencred.ai/${s.slug}`,
    api_url: `https://opencred.ai/api/subjects/${s.slug}`,
    og_url: `https://opencred.ai/api/og/${s.slug}`,
  }));

  return NextResponse.json(
    {
      name: "opencred",
      dataset_version: "1.1.2",
      license: "CC BY 4.0",
      count: subjects.length,
      subjects,
    },
    { headers: CORS_HEADERS }
  );
}
