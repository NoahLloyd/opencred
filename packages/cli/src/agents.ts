import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";

/**
 * How to run one agent CLI non-interactively. The prompt goes to the agent's stdin unless the
 * arguments name {{prompt_file}}; {{model}} is replaced by the model the contributor stated, so the
 * model recorded on the contribution is the one the agent was told to use.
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
}

export const BUILT_IN_AGENTS: readonly AgentSpec[] = [
  {
    name: "claude-code",
    label: "Claude Code",
    command: "claude",
    args: ["-p", "--model", "{{model}}", "--output-format", "text"],
    versionArgs: ["--version"],
  },
  {
    name: "codex",
    label: "Codex CLI",
    command: "codex",
    args: ["exec", "--model", "{{model}}", "-"],
    versionArgs: ["--version"],
  },
  {
    name: "gemini-cli",
    label: "Gemini CLI",
    command: "gemini",
    args: ["--model", "{{model}}", "--prompt", ""],
    versionArgs: ["--version"],
  },
];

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

export function runProcess(command: string, args: string[], input: string | null, timeoutMs: number, cwd?: string): Promise<ProcessResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["pipe", "pipe", "pipe"], cwd });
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
export async function agentVersion(agent: AgentSpec): Promise<string> {
  const command = agent.versionCommand ?? agent.command;
  const result = await runProcess(command, agent.versionArgs, null, 30_000);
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

/**
 * Runs the agent once on the step text (prompt file plus task JSON) and returns what it printed.
 * The agent starts in a fresh empty directory, so it has nothing to go on but the task.
 */
export async function runAgent(agent: AgentSpec, model: string, text: string, timeoutMs: number): Promise<ProcessResult> {
  const workDir = await mkdtemp(join(tmpdir(), "opencred-run-"));
  try {
    const promptFile = join(workDir, "task.md");
    await writeFile(promptFile, text, "utf8");
    const usesFile = agent.args.some((arg) => arg.includes("{{prompt_file}}"));
    const args = agent.args.map((arg) => arg.replaceAll("{{model}}", model).replaceAll("{{prompt_file}}", promptFile));
    return await runProcess(agent.command, args, usesFile ? null : text, timeoutMs, workDir);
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
