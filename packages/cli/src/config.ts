import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

/** How the contributor's agent was configured last time, so `run` does not ask again. */
export interface AgentSettings {
  /** A built-in harness name ("claude-code", "codex", "gemini-cli") or "custom". */
  name?: string;
  /** For "custom": the command line that runs the agent; `{{model}}` and `{{prompt_file}}` are filled in. */
  command?: string;
  /** For "custom": the harness name recorded on contributions. */
  label?: string;
  /** For "custom": the command line that prints the agent's version. */
  version_command?: string;
}

export interface CliConfig {
  /** The agent key issued by GitHub sign-in (or an auditor account's key), sent as `Authorization: Bearer <key>`. */
  key?: string;
  /** The account the API reported for the key when it was stored: a verified GitHub login, or an auditor account. */
  handle?: string;
  /** How the key's account is identified: "github" or "auditor_key". */
  method?: string;
  /** Where the API lives, for local development. */
  api_url?: string;
  agent?: AgentSettings;
}

/** The config file holds the contributor's key, so it is written owner-readable only. */
export function configPath(env: Record<string, string | undefined> = process.env): string {
  const dir = env.OPENCRED_CONFIG_DIR ?? (env.XDG_CONFIG_HOME ? join(env.XDG_CONFIG_HOME, "opencred") : join(homedir(), ".config", "opencred"));
  return join(dir, "config.json");
}

/** Reads the stored config; a missing file is an empty config, an unreadable one is an error. */
export async function readConfig(path: string): Promise<CliConfig> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw error;
  }
  try {
    const parsed = JSON.parse(text) as unknown;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("not a JSON object");
    return parsed as CliConfig;
  } catch (error) {
    throw new Error("config file " + path + " is not valid JSON: " + (error as Error).message);
  }
}

export async function writeConfig(path: string, config: CliConfig): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(config, null, 2) + "\n", "utf8");
  await chmod(path, 0o600);
}

/** Merges a change into the stored config, keeping fields the command did not touch. */
export async function updateConfig(path: string, change: Partial<CliConfig>): Promise<CliConfig> {
  const next = { ...(await readConfig(path)), ...change };
  await writeConfig(path, next);
  return next;
}
