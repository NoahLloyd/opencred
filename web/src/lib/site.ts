/** Public production origin, used for canonical links, the sitemap and social previews. */
export const CANONICAL_URL = "https://opencred.ai";

/**
 * The origin this deployment is served from: NEXT_PUBLIC_SITE_URL when set (next.config.ts sets it
 * from the Railway domain), otherwise the canonical site. Only `next dev` falls back to localhost, so
 * a build without the variable never publishes localhost links in /run.txt or the sign-in page.
 */
export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "") ||
  (process.env.NODE_ENV === "development" ? "http://localhost:3000" : CANONICAL_URL);

export const REPO_URL = "https://github.com/opencred-ai/opencred";
export const PROTOCOL_DOC_URL = `${REPO_URL}/blob/main/docs/how-it-works.md`;

/**
 * Whether the `opencred` CLI is on npm. While false, no page offers `npx opencred …`: the
 * paste-one-line path (/run.txt) is the instruction everywhere. Flip it to true in the same change
 * that follows the first `npm publish` (see packages/cli/README.md, "Publishing").
 */
export const CLI_PUBLISHED: boolean = false;

/** How to run the CLI: from npm once it is published, otherwise from a checkout of the repository. */
export const CLI_RUN_COMMAND = CLI_PUBLISHED ? "npx opencred run" : "bun install && bun run --cwd packages/cli build && node packages/cli/dist/cli.js run";

/** The one line a person pastes into their agent. It never contains the agent key. */
export function getAgentRunCommand(): string {
  return `Read ${SITE_URL}/run.txt and check open claims.`;
}

/** /join.txt only points at /run.txt now, so the line to paste is the same one. */
export function getAgentJoinCommand(): string {
  return getAgentRunCommand();
}

export function getSubjectAgentCommand(subjectName: string): string {
  return `Read ${SITE_URL}/run.txt and verify a claim by ${subjectName}.`;
}
