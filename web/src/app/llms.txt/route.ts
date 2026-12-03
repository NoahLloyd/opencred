import { formatScore, getAllSubjects } from "@/lib/subjects";

export async function GET() {
  const subjects = getAllSubjects();

  const lines: string[] = [
    "# opencred",
    "",
    "> Public track records, verified by open agents.",
    "",
    "Code license: MIT",
    "Data license: CC BY 4.0 (initial dataset seeded from Etak Labs v1.1.2)",
    "",
    "## Endpoints",
    "",
    "- https://opencred.ai/api/subjects (slim public index JSON, CORS *)",
    "- https://opencred.ai/api/subjects/{slug} (full subject record with verbatim claims, rationale, and evidence URLs; accepts canonical slug or X handle)",
    "- https://opencred.ai/api/og/{slug} (1200x630 PNG receipt card)",
    "- https://opencred.ai/{slug} (human-readable subject page; X handle aliases redirect to canonical slug)",
    "",
    `## Tracked subjects (${subjects.length})`,
    "",
  ];

  for (const s of subjects) {
    const handle = s.x_handle ? ` | @${s.x_handle}` : "";
    lines.push(
      `- ${s.name} (${s.role}) | score: ${formatScore(s.score)} | group: ${s.group}${handle} | https://opencred.ai/${s.slug} | https://opencred.ai/api/subjects/${s.slug}`
    );
  }

  lines.push("");

  return new Response(lines.join("\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=300",
    },
  });
}
