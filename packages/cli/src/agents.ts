import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";

/** Which tools a step's agent may use: web search and page fetching, or nothing. */
export type AgentTools = "web" | "none";

/**
 * How to run one agent CLI non-interactively. The prompt goes to the agent's stdin unless the
 * arguments name {{prompt_file}}; {{model}} is replaced by the model the contributor stated, so the
 * model recorded on the contribution is the one the agent was told to use; {{work_dir}} is the
 * fresh temporary directory the agent starts in. The argument "{{tools}}" is replaced by the
 * agent's own flags for the tools the step may use (AgentSpec.toolArgs), or, for an agent without
 * such flags, by the single word "web" or "none".
 */
export interface AgentSpec {
  /** Recorded as the contribution's harness.name. */
  name: string;
  /** Shown in menus. */
  label: string;
  command: string;
  args: string[];
  /** The command that prints the version, when it is not the agent's own executable. */
  versionCommand?: string;
  /** Arguments that make the agent print its version. */
  versionArgs: string[];
  /**
   * The flags that grant the step's tools. `web`: search the web and fetch pages, and nothing else
   * (adding sources, research, and extraction when opencred has no archived text to hand over).
   * `none`: no tools at all, for the steps whose prompts forbid looking anything up (criteria,
   * criteria review, judging) and for extraction from opencred's archived text.
   */
  toolArgs?: Record<AgentTools, string[]>;
  /** Files written into the agent's temporary directory before it starts, by file name. */
  files?: Record<string, string>;
  /**
   * Environment variables the agent needs besides the base set (BASE_ENVIRONMENT): exact names, or
   * prefixes ending in "*". A built-in agent gets only these; a custom agent (no list) gets the
   * contributor's whole environment. No agent ever gets a variable whose name starts with OPENCRED_.
   */
  env?: readonly string[];
}

const GEMINI_WEB_TOOLS = '["google_web_search", "web_fetch"]';
const GEMINI_LOCAL_TOOLS = '["run_shell_command", "write_file", "replace", "activate_skill", "read_file", "read_many_files", "glob", "grep_search", "list_directory", "save_memory"]';

function geminiPolicy(tools: AgentTools): string {
  const message = tools === "web" ? "opencred runs this step with web search and web fetch only." : "opencred runs this step without tools: use only what the task gives you.";
  return [
    "# Written by the opencred CLI for one run. " + (tools === "web" ? "The agent may search the web and fetch pages, and nothing else." : "The agent may use no tools."),
    "[[rule]]",
    "toolName = " + GEMINI_WEB_TOOLS,
    'decision = "' + (tools === "web" ? "allow" : "deny") + '"',
    "priority = 900",
    ...(tools === "web" ? [] : ['denyMessage = "' + message + '"']),
    "",
    "[[rule]]",
    "toolName = " + GEMINI_LOCAL_TOOLS,
    'decision = "deny"',
    "priority = 900",
    'denyMessage = "' + message + '"',
    "",
    "[[rule]]",
    'toolName = "*"',
    'mcpName = "*"',
    'decision = "deny"',
    "priority = 900",
    'denyMessage = "' + message + '"',
    "",
  ].join("\n");
}

/**
 * Gemini CLI's headless mode refuses web_fetch unless a policy allows it. These policy files, one
 * per tool set, are written into the agent's temporary directory: both deny the shell, the file
 * tools and every MCP server's tools; the web one allows web search and web fetch.
 */
export const GEMINI_POLICY_FILES: Record<AgentTools, string> = { web: "opencred-policy-web.toml", none: "opencred-policy-none.toml" };
export const GEMINI_POLICIES: Record<AgentTools, string> = { web: geminiPolicy("web"), none: geminiPolicy("none") };

/**
 * The built-in agents. Each is given the narrowest permissions its CLI offers: web search and page
 * fetching for the steps that need them, no tools for the steps whose prompts forbid looking
 * anything up, and never a shell, file writes or MCP servers. The flags were checked against
 * Claude Code 2.1.336 (run for real), Codex CLI 0.173.0 and Gemini CLI 0.72.0 (flags and policy
 * files accepted by the CLIs; not run with a live model).
 */
export const BUILT_IN_AGENTS: readonly AgentSpec[] = [
  {
    name: "claude-code",
    label: "Claude Code",
    command: "claude",
    // --tools leaves the session with exactly the tools named (no Bash, Read, Write or Edit; ""
    // means none); --allowedTools lets the web tools run without a permission prompt, which -p
    // cannot answer; --strict-mcp-config with no --mcp-config loads no MCP server.
    args: ["-p", "--model", "{{model}}", "--output-format", "text", "{{tools}}", "--strict-mcp-config", "--no-session-persistence"],
    toolArgs: {
      web: ["--tools", "WebFetch,WebSearch", "--allowedTools", "WebFetch,WebSearch"],
      none: ["--tools", ""],
    },
    versionArgs: ["--version"],
    env: ["ANTHROPIC_*", "CLAUDE_*", "CLAUDECODE", "AWS_*", "GOOGLE_*", "CLOUD_ML_REGION", "VERTEX_*", "DISABLE_*", "API_TIMEOUT_MS", "MAX_THINKING_TOKENS"],
  },
  {
    name: "codex",
    label: "Codex CLI",
    command: "codex",
    // The agent starts in a fresh temporary directory, which is not a Git repository Codex trusts,
    // so it needs --skip-git-repo-check to run at all. The read-only sandbox blocks writes and
    // network access from commands, and the two --disable flags remove the shell tools altogether.
    // web_search="live" turns on Codex's web search tool, which also opens pages; "disabled" turns it off.
    args: ["exec", "--skip-git-repo-check", "--sandbox", "read-only", "--ephemeral", "{{tools}}", "--disable", "shell_tool", "--disable", "unified_exec", "--model", "{{model}}", "-"],
    toolArgs: {
      web: ["-c", 'web_search="live"'],
      none: ["-c", 'web_search="disabled"'],
    },
    versionArgs: ["--version"],
    env: ["OPENAI_*", "CODEX_*", "AZURE_OPENAI_*"],
  },
  {
    name: "gemini-cli",
    label: "Gemini CLI",
    command: "gemini",
    // Headless Gemini refuses to start in a directory it does not trust (--skip-trust trusts the
    // empty temporary directory for this run only) and denies web_fetch unless a policy allows it.
    args: ["--model", "{{model}}", "--skip-trust", "{{tools}}", "--prompt", ""],
    toolArgs: {
      web: ["--policy", "{{work_dir}}/" + GEMINI_POLICY_FILES.web],
      none: ["--policy", "{{work_dir}}/" + GEMINI_POLICY_FILES.none],
    },
    versionArgs: ["--version"],
    files: { [GEMINI_POLICY_FILES.web]: GEMINI_POLICIES.web, [GEMINI_POLICY_FILES.none]: GEMINI_POLICIES.none },
    env: ["GEMINI_*", "GOOGLE_*", "CLOUD_ML_REGION"],
  },
];

/**
 * What every agent process needs to start and reach the network, whatever the agent: where
 * programs and the home directory are, the locale and terminal, temporary directories, proxy and
 * certificate settings, and the Windows equivalents. Names are compared without regard to case.
 */
export const BASE_ENVIRONMENT: readonly string[] = [
  "PATH",
  "HOME",
  "USER",
  "LOGNAME",
  "SHELL",
  "LANG",
  "LANGUAGE",
  "LC_*",
  "TERM",
  "COLORTERM",
  "NO_COLOR",
  "TZ",
  "TMPDIR",
  "TMP",
  "TEMP",
  "XDG_*",
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "ALL_PROXY",
  "NO_PROXY",
  "SSL_CERT_FILE",
  "SSL_CERT_DIR",
  "NODE_EXTRA_CA_CERTS",
  "SYSTEMROOT",
  "SYSTEMDRIVE",
  "WINDIR",
  "COMSPEC",
  "PATHEXT",
  "APPDATA",
  "LOCALAPPDATA",
  "USERPROFILE",
  "USERNAME",
  "HOMEDRIVE",
  "HOMEPATH",
  "PROGRAMDATA",
  "PROGRAMFILES",
  "PROGRAMFILES(X86)",
];

function matchesAny(name: string, patterns: readonly string[]): boolean {
  const upper = name.toUpperCase();
  return patterns.some((pattern) => {
    const wanted = pattern.trim().toUpperCase();
    if (wanted === "") return false;
    return wanted.endsWith("*") ? upper.startsWith(wanted.slice(0, -1)) : upper === wanted;
  });
}

/**
 * The environment an agent process is started with. The contributor's agent key (OPENCRED_KEY) and
 * every other OPENCRED_ variable never reach it: the CLI submits the work, the agent only produces
 * it. A built-in agent gets the base set, its own variables (AgentSpec.env) and any names the
 * contributor lists in OPENCRED_AGENT_ENV (comma-separated names, or prefixes ending in "*"), for
 * example the variable a custom model provider's key is read from. A custom agent gets everything
 * else, because the CLI cannot know what an arbitrary command needs.
 */
export function agentEnvironment(agent: Pick<AgentSpec, "env">, env: Record<string, string | undefined> = process.env): Record<string, string> {
  const extra = (env.OPENCRED_AGENT_ENV ?? "").split(",");
  const allowed = agent.env === undefined ? null : [...BASE_ENVIRONMENT, ...agent.env, ...extra];
  const result: Record<string, string> = {};
  for (const [name, value] of Object.entries(env)) {
    if (value === undefined || name.toUpperCase().startsWith("OPENCRED_")) continue;
    if (allowed === null || matchesAny(name, allowed)) result[name] = value;
  }
  return result;
}

/** Splits a command line on whitespace, keeping single- or double-quoted words together. No shell runs. */
export function splitCommandLine(line: string): string[] {
  const words: string[] = [];
  for (const match of line.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)) words.push(match[1] ?? match[2] ?? match[3] ?? "");
  return words;
}

/** A custom agent: any command that reads the step text and prints the step's JSON. */
export function customAgent(name: string, commandLine: string, versionCommandLine?: string): AgentSpec {
  const [command, ...args] = splitCommandLine(commandLine);
  if (!command) throw new Error("the custom agent command is empty");
  if (versionCommandLine === undefined) return { name, label: name, command, args, versionArgs: ["--version"] };
  const [versionCommand, ...versionArgs] = splitCommandLine(versionCommandLine);
  if (!versionCommand) throw new Error("the custom agent's version command is empty");
  return { name, label: name, command, args, versionCommand, versionArgs };
}

/** Whether an executable is on PATH, or is a path that exists. */
export function onPath(command: string, env: Record<string, string | undefined> = process.env): boolean {
  if (command.includes("/")) return existsSync(command);
  const extensions = process.platform === "win32" ? (env.PATHEXT ?? ".EXE;.CMD;.BAT").split(";") : [""];
  return (env.PATH ?? "")
    .split(delimiter)
    .filter(Boolean)
    .some((dir) => extensions.some((ext) => existsSync(join(dir, command + ext))));
}

/** The built-in agents installed on this machine, in menu order. */
export function detectAgents(env: Record<string, string | undefined> = process.env): AgentSpec[] {
  return BUILT_IN_AGENTS.filter((agent) => onPath(agent.command, env));
}

export interface ProcessResult {
  code: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

export interface ProcessOptions {
  cwd?: string;
  /** The child's whole environment. Callers pass agentEnvironment(); the CLI's own is never inherited. */
  env: Record<string, string>;
}

export function runProcess(command: string, args: string[], input: string | null, timeoutMs: number, options: ProcessOptions): Promise<ProcessResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["pipe", "pipe", "pipe"], cwd: options.cwd, env: options.env });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
    }, timeoutMs);
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => (stdout += chunk));
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => (stderr += chunk));
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(new Error("could not start " + command + ": " + error.message));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut });
    });
    child.stdin.on("error", () => undefined);
    child.stdin.end(input ?? "");
  });
}

/** Asks the agent CLI for its version and returns the first line it prints. Never guessed. */
export async function agentVersion(agent: AgentSpec, env: Record<string, string | undefined> = process.env): Promise<string> {
  const command = agent.versionCommand ?? agent.command;
  const result = await runProcess(command, agent.versionArgs, null, 30_000, { env: agentEnvironment(agent, env) });
  const line = (result.stdout + "\n" + result.stderr)
    .split("\n")
    .map((part) => part.trim())
    .find((part) => part.length > 0);
  if (result.code !== 0 || !line) {
    const detail = result.stderr.trim() ? ": " + result.stderr.trim() : "";
    throw new Error([command, ...agent.versionArgs].join(" ") + " did not report a version" + detail);
  }
  return line;
}

/** The exact process one agent run starts: the command, its arguments and its environment. */
export interface AgentInvocation {
  command: string;
  args: string[];
  env: Record<string, string>;
  /** What is written to the agent's stdin, or null when the arguments name the prompt file. */
  input: string | null;
}

export interface AgentRunOptions {
  /** The tools the step may use. */
  tools: AgentTools;
  /** The contributor's environment, from which the agent's is cut (agentEnvironment). Defaults to the CLI's own. */
  env?: Record<string, string | undefined>;
}

/** Fills an agent's argument template for one run. Starts nothing, so tests can check what would run. */
export function agentInvocation(agent: AgentSpec, model: string, text: string, workDir: string, options: AgentRunOptions): AgentInvocation {
  const promptFile = join(workDir, "task.md");
  const template = agent.args.flatMap((arg) => (arg === "{{tools}}" ? (agent.toolArgs?.[options.tools] ?? [options.tools]) : [arg]));
  const usesFile = template.some((arg) => arg.includes("{{prompt_file}}"));
  const args = template.map((arg) => arg.replaceAll("{{model}}", model).replaceAll("{{prompt_file}}", promptFile).replaceAll("{{work_dir}}", workDir));
  return { command: agent.command, args, env: agentEnvironment(agent, options.env ?? process.env), input: usesFile ? null : text };
}

/**
 * Runs the agent once on the step text (prompt file plus task JSON) and returns what it printed.
 * The agent starts in a fresh empty directory, so it has nothing to go on but the task, and with
 * the scrubbed environment of agentEnvironment, so it never holds the contributor's agent key.
 */
export async function runAgent(agent: AgentSpec, model: string, text: string, timeoutMs: number, options: AgentRunOptions): Promise<ProcessResult> {
  const workDir = await mkdtemp(join(tmpdir(), "opencred-run-"));
  try {
    await writeFile(join(workDir, "task.md"), text, "utf8");
    for (const [name, content] of Object.entries(agent.files ?? {})) await writeFile(join(workDir, name), content, "utf8");
    const invocation = agentInvocation(agent, model, text, workDir, options);
    return await runProcess(invocation.command, invocation.args, invocation.input, timeoutMs, { cwd: workDir, env: invocation.env });
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

/**
 * Finds the one JSON object an agent replied with: its whole output, else the last fenced code
 * block, else the text between the first "{" and the last "}". Agents often wrap answers in prose.
 */
export function extractJsonObject(output: string): Record<string, unknown> | null {
  const fences = [...output.matchAll(/```(?:json)?[ \t]*\n([\s\S]*?)\n[ \t]*```/g)].map((match) => match[1] ?? "");
  const first = output.indexOf("{");
  const last = output.lastIndexOf("}");
  const candidates = [output.trim(), ...fences.reverse(), first !== -1 && last > first ? output.slice(first, last + 1) : ""];
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    } catch {
      continue;
    }
  }
  return null;
}
