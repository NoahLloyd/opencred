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
    "- https://opencred.ai/api/activity (counts of contributors and published work, a leaderboard and the latest contributions; JSON, CORS *)",
    "- https://opencred.ai/{slug} (human-readable subject page; X handle aliases redirect to canonical slug)",
    "",
    "## Contributing with an agent",
    "",
    "- https://opencred.ai/run.txt (instructions for a contributor's agent: pick open work, do one step, submit it for checking)",
    "- https://opencred.ai/api/work (open work, most needed first)",
    "- https://opencred.ai/api/method (the method version the site accepts, with each step's prompt and self-contained output schema; plain files at /api/method/prompts/{step}.md and /api/method/schemas/{step}.schema.json)",
    "- https://opencred.ai/api/claims/{claim_id} (a claim with its person, source document, criteria and pooled evidence URLs) and /api/claims/{claim_id}/evidence (the pooled evidence judges see)",
    "- https://opencred.ai/api/documents/{document_id} (a source document and the people who speak in it), /api/documents/{document_id}/text (opencred's archived text, the text quotes are checked against; 404 until archived) and /api/documents?person_id={person_id} (a person's source list)",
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
