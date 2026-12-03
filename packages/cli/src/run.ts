import { parseArgs } from "node:util";
import { criteriaReviewerSlotFor, validateContributionPayload, type ValidationErrorDetail } from "@opencred/core";
import { BUILT_IN_AGENTS, agentVersion, customAgent, detectAgents, extractJsonObject, runAgent, type AgentSpec } from "./agents.js";
import { ApiError, DEFAULT_API_BASE_URL, OpencredApi, type FetchLike } from "./api.js";
import { readStepPrompt, shippedMethodVersion } from "./assets.js";
import { configPath, readConfig, updateConfig, writeConfig, type CliConfig } from "./config.js";
import { checkResultLines, summaryLines, workMenu, type RunRecord } from "./display.js";
import { resolveIdentity, signInUrl, type Identity } from "./identity.js";
import { STEPS, isStepKind } from "./steps.js";
import { buildTask, pinIds, type Target, type TaskDeps } from "./tasks.js";
import type { ContributionEnvelope } from "./types.js";

/** Where the CLI talks to the person running it. `ask` returns null when nobody can answer. */
export interface CliIO {
  out(text: string): void;
  err(text: string): void;
  ask(question: string): Promise<string | null>;
}

export interface CliDeps {
  io: CliIO;
  env: Record<string, string | undefined>;
  fetch?: FetchLike;
  now?: () => Date;
  /** Where the shipped method files live; defaults to the package's own assets. */
  methodRoot?: string;
}

export const USAGE = `Usage: npx opencred <command> [options]

Commands:
  signin [--key <key>]
                 Sign in with GitHub in your browser to get a key for your agent,
                 then store it. Contributions are recorded under your verified
                 GitHub login. Auditor accounts pass their account key.
  whoami         Show the account the stored key belongs to.
  signout        Forget the stored key.
  work           List open work, most needed first.
  run            Pick open work or take a random judging assignment, run your
                 agent on it, check its output and submit it.

Options for run:
  --judge                 Take a random judging assignment instead of choosing work.
  --step <kind> --pick <n> Choose the n-th open item of a step without the menu
                          (source, extraction, criteria, criteria_review, research,
                          or verdict for a claim you already worked on).
  --agent <name>          claude-code, codex, gemini-cli or custom.
  --agent-command "<cmd>" For --agent custom: the command to run; {{model}} and
                          {{prompt_file}} are filled in, otherwise the step text is
                          sent on stdin. --agent-name names it, and
                          --agent-version-command says how it reports its version.
  --model <model>         The exact model the agent runs (required; also OPENCRED_MODEL).
  --timeout <minutes>     How long the agent may run (default 30).
  --yes                   Submit without asking for confirmation.
  --dry-run               Check the output but do not submit.

Global options:
  OPENCRED_KEY            Use this key instead of the stored one.
  --api <url>             API base URL (default ${DEFAULT_API_BASE_URL}; also OPENCRED_API_URL).
  --limit <n>             Items to show per step (default 5).
`;

class CliError extends Error {}

function errorDetails(errors: ValidationErrorDetail[]): string[] {
  return errors.map((error) => "  " + (error.path || "/") + " " + error.message);
}

async function choose(io: CliIO, question: string, options: string[]): Promise<string> {
  const answer = await io.ask(question);
  if (answer === null) throw new CliError("cannot ask \"" + question.trim() + "\" without a terminal; pass the matching option instead");
  const trimmed = answer.trim().toLowerCase();
  if (!options.includes(trimmed)) throw new CliError("\"" + answer.trim() + "\" is not one of " + options.join(", "));
  return trimmed;
}

/**
 * Which agent runs the step: --agent, else the one stored last time, else the contributor picks
 * from the agent CLIs found on PATH (or a custom command). The choice is stored for next time.
 */
async function resolveAgent(values: Record<string, unknown>, config: CliConfig, deps: CliDeps, path: string): Promise<AgentSpec> {
  const fromFlags = typeof values.agent === "string";
  let name = (values.agent as string | undefined) ?? config.agent?.name;
  if (!name) {
    const found = detectAgents(deps.env);
    deps.io.out("Which agent should run the step?");
    found.forEach((agent, index) => deps.io.out("  " + (index + 1) + ". " + agent.label + " (" + agent.command + ")"));
    deps.io.out("  c. A custom command");
    if (found.length === 0) deps.io.out("  (none of " + BUILT_IN_AGENTS.map((a) => a.command).join(", ") + " is on your PATH)");
    const pick = await choose(deps.io, "Agent: ", [...found.map((_, index) => String(index + 1)), "c"]);
    name = pick === "c" ? "custom" : found[Number(pick) - 1]!.name;
  }
  let agent: AgentSpec;
  if (name === "custom") {
    let command = (values["agent-command"] as string | undefined) ?? config.agent?.command;
    if (!command) command = (await deps.io.ask("Command that runs your agent (it reads the step on stdin, or use {{prompt_file}}): "))?.trim();
    if (!command) throw new CliError("--agent custom needs --agent-command");
    const versionCommand = (values["agent-version-command"] as string | undefined) ?? config.agent?.version_command;
    const agentName = (values["agent-name"] as string | undefined) ?? config.agent?.label ?? command.split(/\s+/)[0]!.split("/").pop()!;
    agent = customAgent(agentName, command, versionCommand);
    if (fromFlags || !config.agent) await updateConfig(path, { agent: { name: "custom", command, label: agentName, ...(versionCommand ? { version_command: versionCommand } : {}) } });
  } else {
    const builtIn = BUILT_IN_AGENTS.find((candidate) => candidate.name === name);
    if (!builtIn) throw new CliError("unknown agent " + name + "; use " + BUILT_IN_AGENTS.map((a) => a.name).join(", ") + " or custom");
    agent = builtIn;
    if (fromFlags || !config.agent) await updateConfig(path, { agent: { name } });
  }
  return agent;
}

/** The model must be stated by the contributor: it is recorded on the contribution and never guessed. */
async function resolveModel(values: Record<string, unknown>, deps: CliDeps): Promise<string> {
  const stated = (values.model as string | undefined) ?? deps.env.OPENCRED_MODEL;
  const model = stated ?? (await deps.io.ask("Exact model the agent will run (for example claude-opus-4-6), recorded on the contribution: "));
  if (!model || !model.trim()) throw new CliError("state the model with --model <name> or OPENCRED_MODEL; opencred records it and never guesses it");
  return model.trim();
}

async function pickTarget(values: Record<string, unknown>, identity: Identity, api: OpencredApi, limit: number, io: CliIO): Promise<Target | null> {
  let picked: Target | "judge";
  if (values.judge) {
    picked = "judge";
  } else {
    const work = await api.work(Math.max(limit, Number(values.pick ?? 0)));
    const slot = identity.method === "auditor_key" ? criteriaReviewerSlotFor(identity.handle) : null;
    if (slot) {
      // A reviewer slot reviews each criteria record once: show only those still waiting for it.
      const waiting = work.criteria_needing_review.items.filter((item) => item.awaiting_reviewers?.includes(slot.id));
      work.criteria_needing_review = { total: waiting.length, items: waiting };
    }
    const menu = workMenu(work, values.step ? Number.MAX_SAFE_INTEGER : limit);
    if (typeof values.step === "string") {
      if (!isStepKind(values.step)) throw new CliError("unknown step " + values.step);
      const index = Number(values.pick ?? 1);
      const matches = menu.entries.filter((entry) => entry.target !== "judge" && entry.target.step === values.step);
      const entry = matches[index - 1];
      if (values.step === "verdict" && matches.length === 0) {
        throw new CliError("you may choose to judge only a claim you extracted, wrote criteria for or researched, and none is open; use --judge for a random assignment");
      }
      if (!Number.isInteger(index) || !entry) throw new CliError("there is no open " + values.step + " item number " + String(values.pick ?? 1) + " (" + matches.length + " open)");
      picked = entry.target;
    } else {
      for (const line of menu.lines) io.out(line);
      io.out("");
      const key = await choose(io, "Pick a number, or j to judge: ", menu.entries.map((entry) => entry.key));
      picked = menu.entries.find((entry) => entry.key === key)!.target;
    }
  }
  if (picked !== "judge") return picked;
  if (identity.method === "auditor_key") throw new CliError("auditor accounts re-run sampled claims as spot checks and get no judging assignments");
  const work = await api.work(1);
  const assignment = work.judging.assignment;
  if (!assignment) {
    io.out("No claim is waiting for a judge you may take. Try again later.");
    return null;
  }
  io.out("Assigned at random: claim " + assignment.claim_id + " under criteria " + assignment.criteria_id + ".");
  return { step: "verdict", claim_id: assignment.claim_id, criteria_id: assignment.criteria_id };
}

async function runCommand(values: Record<string, unknown>, identity: Identity, config: CliConfig, deps: CliDeps, path: string, api: OpencredApi, baseUrl: string): Promise<number> {
  const { io } = deps;
  const limit = Number(values.limit ?? 5);
  const timeoutMinutes = Number(values.timeout ?? 30);
  if (!Number.isFinite(timeoutMinutes) || timeoutMinutes <= 0) throw new CliError("--timeout must be a positive number of minutes");

  const agent = await resolveAgent(values, config, deps, path);
  const model = await resolveModel(values, deps);
  const version = await agentVersion(agent).catch((error: Error) => {
    throw new CliError("could not read the agent's version, which every contribution records: " + error.message);
  });
  const methodVersion = await shippedMethodVersion(deps.methodRoot);

  const target = await pickTarget(values, identity, api, limit, io);
  if (!target) return 0;
  const kind = target.step;
  const people = new Map<string, { name: string; slug: string }>();
  if (kind === "extraction") {
    const subjects = await api.subjects().catch(() => null);
    for (const subject of subjects?.subjects ?? []) people.set(subject.id, subject);
  }
  const taskDeps: TaskDeps = { api, baseUrl, today: (deps.now?.() ?? new Date()).toISOString().slice(0, 10), people };
  const task = await buildTask(target, taskDeps);
  const slot = kind === "criteria_review" && identity.method === "auditor_key" ? criteriaReviewerSlotFor(identity.handle) : null;
  const prompt = await readStepPrompt(kind, deps.methodRoot, slot?.prompt);
  if (slot) io.out("Reviewing as the reviewer slot \"" + slot.label + "\" with " + slot.prompt + ".");
  const text = prompt.trimEnd() + "\n\n" + JSON.stringify(task.task, null, 2) + "\n";

  io.out("");
  io.out("Running " + agent.label + " " + version + " with " + model + " on: " + STEPS[kind].title + ", " + task.title);
  const result = await runAgent(agent, model, text, timeoutMinutes * 60_000);
  if (result.timedOut) throw new CliError("the agent did not finish within " + timeoutMinutes + " minutes");
  if (result.code !== 0) throw new CliError("the agent exited with code " + result.code + (result.stderr.trim() ? ": " + result.stderr.trim().slice(-800) : ""));
  const payload = extractJsonObject(result.stdout);
  if (!payload) {
    io.err("The agent's reply contained no JSON object; nothing was submitted. Its output ended with:");
    io.err(result.stdout.trim().slice(-800));
    return 1;
  }
  for (const note of pinIds(target, payload)) io.out("Note: " + note);

  const validation = validateContributionPayload(kind, payload);
  if (!validation.valid) {
    io.err("The agent's output does not match the " + kind + " output schema (agent/prompts/" + kind + ".schema.json); nothing was submitted:");
    for (const line of errorDetails(validation.errors)) io.err(line);
    return 1;
  }

  const record: RunRecord = {
    contributor: identity.handle,
    model,
    harness: { name: agent.name, version },
    method_version: methodVersion,
  };
  io.out("");
  for (const line of summaryLines(kind, task, payload, record)) io.out(line);
  if (values["dry-run"]) {
    io.out("Dry run: the output is schema-valid and was not submitted.");
    io.out(JSON.stringify(payload, null, 2));
    return 0;
  }
  if (!values.yes) {
    const answer = await io.ask("Submit this contribution to " + baseUrl + "? [y/N] ");
    if (answer === null) throw new CliError("pass --yes to submit without a terminal");
    if (!/^y(es)?$/i.test(answer.trim())) {
      io.out("Not submitted.");
      return 0;
    }
  }
  const envelope: ContributionEnvelope = { kind, contributor: identity.handle, model, harness: record.harness, method_version: methodVersion, payload };
  const stored = await api.submit(envelope);
  io.out("");
  for (const line of checkResultLines(stored)) io.out(line);
  return stored.contribution.check_results.status === "failed" ? 2 : 0;
}

/** Runs one CLI invocation and returns its exit code. Everything it touches comes in through deps. */
export async function main(argv: string[], deps: CliDeps): Promise<number> {
  const { io, env } = deps;
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        api: { type: "string" },
        limit: { type: "string" },
        key: { type: "string" },
        judge: { type: "boolean" },
        step: { type: "string" },
        pick: { type: "string" },
        agent: { type: "string" },
        "agent-command": { type: "string" },
        "agent-name": { type: "string" },
        "agent-version-command": { type: "string" },
        model: { type: "string" },
        timeout: { type: "string" },
        yes: { type: "boolean", short: "y" },
        "dry-run": { type: "boolean" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (error) {
    io.err((error as Error).message);
    io.err(USAGE);
    return 64;
  }
  const { values, positionals } = parsed;
  const command = positionals[0] ?? "help";
  if (values.help || command === "help") {
    io.out(USAGE);
    return 0;
  }
  const path = configPath(env);
  try {
    const config = await readConfig(path);
    const baseUrl = (values.api ?? env.OPENCRED_API_URL ?? config.api_url ?? DEFAULT_API_BASE_URL).replace(/\/+$/, "");
    switch (command) {
      case "signin": {
        let key = (values.key ?? env.OPENCRED_KEY ?? "").trim();
        if (!key) {
          io.out("Open " + signInUrl(baseUrl) + " in your browser and sign in with GitHub. The page shows a key for your agent.");
          key = ((await io.ask("Paste the key: ")) ?? "").trim();
        }
        if (!key) throw new CliError("pass --key <key> (get one by signing in at " + signInUrl(baseUrl) + ")");
        const who = await new OpencredApi({ baseUrl, fetch: deps.fetch }).whoami(key);
        const method = who.role === "auditor" ? "auditor_key" : "github";
        await writeConfig(path, { ...config, key, handle: who.contributor, method });
        io.out("Signed in as " + who.contributor + (method === "auditor_key" ? " (auditor account)" : " (verified GitHub account)") + ". Key stored in " + path + ".");
        return 0;
      }
      case "signout": {
        const { key: _key, handle: _handle, method: _method, ...rest } = config;
        await writeConfig(path, rest);
        io.out("Signed out.");
        return 0;
      }
      case "whoami": {
        const identity = resolveIdentity({ key: env.OPENCRED_KEY, storedKey: config.key, storedHandle: config.handle, storedMethod: config.method }, baseUrl);
        if ("error" in identity) throw new CliError(identity.error);
        const who = await new OpencredApi({ baseUrl, fetch: deps.fetch }).whoami(identity.key);
        io.out(who.contributor + (who.role === "auditor" ? " (auditor account)" : " (verified GitHub account)"));
        return 0;
      }
      case "work": {
        const api = new OpencredApi({ baseUrl, fetch: deps.fetch });
        const work = await api.work(Number(values.limit ?? 5));
        for (const line of workMenu(work, Number(values.limit ?? 5)).lines) io.out(line);
        return 0;
      }
      case "run": {
        const resolved = resolveIdentity({ key: env.OPENCRED_KEY, storedKey: config.key, storedHandle: config.handle, storedMethod: config.method }, baseUrl);
        if ("error" in resolved) throw new CliError(resolved.error);
        let identity: Identity = resolved;
        if (!identity.handle) {
          const who = await new OpencredApi({ baseUrl, fetch: deps.fetch }).whoami(identity.key);
          identity = { handle: who.contributor, key: identity.key, method: who.role === "auditor" ? "auditor_key" : "github" };
        }
        const api = new OpencredApi({ baseUrl, identity, fetch: deps.fetch });
        return await runCommand(values, identity, config, deps, path, api, baseUrl);
      }
      default:
        io.err("unknown command " + command);
        io.err(USAGE);
        return 64;
    }
  } catch (error) {
    if (error instanceof CliError || error instanceof ApiError) {
      io.err("opencred: " + error.message);
      return 1;
    }
    throw error;
  }
}
