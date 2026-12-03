export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "") ||
  "http://localhost:3000";

export const REPO_URL = "https://github.com/opencred-ai/opencred";
export const PROTOCOL_DOC_URL = `${REPO_URL}/blob/main/docs/how-it-works.md`;

export function getAgentJoinCommand(): string {
  return `Read ${SITE_URL}/join.txt and follow it.`;
}

export function getSubjectAgentCommand(subjectName: string): string {
  return `Read ${SITE_URL}/join.txt and verify a claim by ${subjectName}.`;
}
