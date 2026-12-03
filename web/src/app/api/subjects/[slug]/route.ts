import { NextResponse } from "next/server";
import { resolveLiveSubjectParam } from "@/lib/live-subjects";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "public, max-age=30",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const resolved = await resolveLiveSubjectParam(slug);

  if (!resolved) {
    return NextResponse.json(
      { error: "Subject not found", query: slug },
      { status: 404, headers: CORS_HEADERS }
    );
  }

  const { subject } = resolved;

  return NextResponse.json(
    {
      license: "CC BY 4.0",
      url: `https://opencred.ai/${subject.slug}`,
      og_url: `https://opencred.ai/api/og/${subject.slug}`,
      ...subject,
    },
    { headers: CORS_HEADERS }
  );
}
