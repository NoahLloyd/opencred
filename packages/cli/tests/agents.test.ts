import { afterAll, describe, expect, it } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BUILT_IN_AGENTS, GEMINI_POLICIES, agentEnvironment, agentInvocation, agentVersion, runAgent, type AgentSpec } from "../src/agents.js";
import { readConfig, writeConfig } from "../src/config.js";

const base = mkdtempSync(join(tmpdir(), "opencred-agents-test-"));
afterAll(() => rmSync(base, { recursive: true, force: true }));

const agent = (name: string): AgentSpec => BUILT_IN_AGENTS.find((candidate) => candidate.name === name)!;

/** A contributor's shell: their opencred key, keys for three model providers, and unrelated secrets. */
const CONTRIBUTOR_ENV = {
  PATH: "/usr/bin:/bin",
  HOME: "/home/someone",
  LANG: "en_GB.UTF-8",
  HTTPS_PROXY: "http://proxy.example:8080",
  OPENCRED_KEY: "oc_" + "0".repeat(48),
  OPENCRED_API_URL: "http://localhost:3203",
  OPENCRED_CONFIG_DIR: "/home/someone/.config/opencred",
  opencred_lowercase: "also dropped",
  ANTHROPIC_API_KEY: "anthropic-secret",
  CLAUDE_CODE_USE_BEDROCK: "1",
  OPENAI_API_KEY: "openai-secret",
  CODEX_HOME: "/home/someone/.codex",
  GEMINI_API_KEY: "gemini-secret",
  GOOGLE_CLOUD_PROJECT: "project",
  GITHUB_TOKEN: "github-secret",
  NPM_TOKEN: "npm-secret",
  DATABASE_URL: "postgres://secret",
  MY_PROVIDER_KEY: "provider-secret",
};

describe("built-in agents: the exact command each step starts", () => {
  const text = "# Research a claim\n\n{}\n";
  const dir = "/tmp/opencred-run-x";

  it("Claude Code gets web fetch and web search only, or no tools, and no MCP servers", () => {
    const web = agentInvocation(agent("claude-code"), "claude-opus-4-6", text, dir, { tools: "web", env: CONTRIBUTOR_ENV });
    expect(web.command).toBe("claude");
    expect(web.args).toEqual(["-p", "--model", "claude-opus-4-6", "--output-format", "text", "--tools", "WebFetch,WebSearch", "--allowedTools", "WebFetch,WebSearch", "--strict-mcp-config", "--no-session-persistence"]);
    expect(web.input).toBe(text);
    const none = agentInvocation(agent("claude-code"), "claude-opus-4-6", text, dir, { tools: "none", env: CONTRIBUTOR_ENV });
    expect(none.args).toEqual(["-p", "--model", "claude-opus-4-6", "--output-format", "text", "--tools", "", "--strict-mcp-config", "--no-session-persistence"]);
    for (const args of [web.args, none.args]) {
      expect(args.join(" ")).not.toMatch(/Bash|Write|Edit|dangerously|bypassPermissions/);
    }
  });

  it("Codex runs outside a repository, read-only, without shell tools, with web search on or off", () => {
    const web = agentInvocation(agent("codex"), "gpt-5.4", text, dir, { tools: "web", env: CONTRIBUTOR_ENV });
    expect(web.command).toBe("codex");
    expect(web.args).toEqual(["exec", "--skip-git-repo-check", "--sandbox", "read-only", "--ephemeral", "-c", 'web_search="live"', "--disable", "shell_tool", "--disable", "unified_exec", "--model", "gpt-5.4", "-"]);
    expect(web.input).toBe(text);
    const none = agentInvocation(agent("codex"), "gpt-5.4", text, dir, { tools: "none", env: CONTRIBUTOR_ENV });
    expect(none.args).toEqual(["exec", "--skip-git-repo-check", "--sandbox", "read-only", "--ephemeral", "-c", 'web_search="disabled"', "--disable", "shell_tool", "--disable", "unified_exec", "--model", "gpt-5.4", "-"]);
    for (const args of [web.args, none.args]) {
      expect(args.join(" ")).not.toMatch(/workspace-write|danger-full-access|bypass|full-auto|yolo/);
    }
  });

  it("Gemini CLI trusts only its empty directory and runs under a policy file written there", () => {
    const web = agentInvocation(agent("gemini-cli"), "gemini-3-pro", text, dir, { tools: "web", env: CONTRIBUTOR_ENV });
    expect(web.command).toBe("gemini");
    expect(web.args).toEqual(["--model", "gemini-3-pro", "--skip-trust", "--policy", dir + "/opencred-policy-web.toml", "--prompt", ""]);
    const none = agentInvocation(agent("gemini-cli"), "gemini-3-pro", text, dir, { tools: "none", env: CONTRIBUTOR_ENV });
    expect(none.args).toEqual(["--model", "gemini-3-pro", "--skip-trust", "--policy", dir + "/opencred-policy-none.toml", "--prompt", ""]);
    for (const args of [web.args, none.args]) expect(args.join(" ")).not.toMatch(/yolo|approval-mode|auto_edit/);
    expect(Object.keys(agent("gemini-cli").files!).sort()).toEqual(["opencred-policy-none.toml", "opencred-policy-web.toml"]);

    // Each policy is three rules: the web tools, the local tools, every MCP tool.
    const decisions = (policy: string) => [...policy.matchAll(/^toolName = (.+)\ndecision = "(\w+)"/gm)].map((match) => [match[1], match[2]]);
    expect(decisions(GEMINI_POLICIES.web)).toEqual([
      ['["google_web_search", "web_fetch"]', "allow"],
      [expect.stringContaining("run_shell_command"), "deny"],
    ]);
    expect(GEMINI_POLICIES.web).toMatch(/toolName = "\*"\nmcpName = "\*"\ndecision = "deny"/);
    expect(decisions(GEMINI_POLICIES.none)).toEqual([
      ['["google_web_search", "web_fetch"]', "deny"],
      [expect.stringContaining("write_file"), "deny"],
    ]);
    expect(GEMINI_POLICIES.none).not.toContain('"allow"');
  });

  it("no built-in agent's arguments or input ever carry the contributor's key", () => {
    for (const spec of BUILT_IN_AGENTS) {
      for (const tools of ["web", "none"] as const) {
        const invocation = agentInvocation(spec, "m", text, dir, { tools, env: CONTRIBUTOR_ENV });
        expect(JSON.stringify([invocation.args, invocation.input, invocation.env])).not.toContain(CONTRIBUTOR_ENV.OPENCRED_KEY);
      }
    }
  });
});

describe("the agent's environment", () => {
  it("gives a built-in agent the base set and its own provider's variables, and nothing else", () => {
    expect(agentEnvironment(agent("claude-code"), CONTRIBUTOR_ENV)).toEqual({
      PATH: "/usr/bin:/bin",
      HOME: "/home/someone",
      LANG: "en_GB.UTF-8",
      HTTPS_PROXY: "http://proxy.example:8080",
      ANTHROPIC_API_KEY: "anthropic-secret",
      CLAUDE_CODE_USE_BEDROCK: "1",
      GOOGLE_CLOUD_PROJECT: "project",
    });
    expect(agentEnvironment(agent("codex"), CONTRIBUTOR_ENV)).toEqual({
      PATH: "/usr/bin:/bin",
      HOME: "/home/someone",
      LANG: "en_GB.UTF-8",
      HTTPS_PROXY: "http://proxy.example:8080",
      OPENAI_API_KEY: "openai-secret",
      CODEX_HOME: "/home/someone/.codex",
    });
    expect(agentEnvironment(agent("gemini-cli"), CONTRIBUTOR_ENV)).toEqual({
      PATH: "/usr/bin:/bin",
      HOME: "/home/someone",
      LANG: "en_GB.UTF-8",
      HTTPS_PROXY: "http://proxy.example:8080",
      GEMINI_API_KEY: "gemini-secret",
      GOOGLE_CLOUD_PROJECT: "project",
    });
  });

  it("passes the extra variables the contributor names in OPENCRED_AGENT_ENV, but never an OPENCRED_ one", () => {
    const env = agentEnvironment(agent("codex"), { ...CONTRIBUTOR_ENV, OPENCRED_AGENT_ENV: "MY_PROVIDER_*, DATABASE_URL, OPENCRED_KEY, OPENCRED_*" });
    expect(env.MY_PROVIDER_KEY).toBe("provider-secret");
    expect(env.DATABASE_URL).toBe("postgres://secret");
    expect(Object.keys(env).filter((name) => /^opencred_/i.test(name))).toEqual([]);
    expect(env.GITHUB_TOKEN).toBeUndefined();
  });

  it("gives a custom agent the contributor's environment without any OPENCRED_ variable", () => {
    const env = agentEnvironment({}, CONTRIBUTOR_ENV);
    expect(Object.keys(env).filter((name) => /^opencred_/i.test(name))).toEqual([]);
    expect(env.GITHUB_TOKEN).toBe("github-secret");
    expect(env.ANTHROPIC_API_KEY).toBe("anthropic-secret");
  });

  it("starts the agent process with exactly that environment, in an empty directory holding only what the CLI wrote", async () => {
    const script = join(base, "print-env.mjs");
    writeFileSync(
      script,
      [
        'import { readdirSync, readFileSync } from "node:fs";',
        'if (process.argv.includes("--version")) { console.log(JSON.stringify(Object.keys(process.env).sort())); process.exit(0); }',
        'const input = readFileSync(0, "utf8");',
        "console.log(JSON.stringify({ env: process.env, cwd: process.cwd(), files: readdirSync(process.cwd()).sort(), args: process.argv.slice(2), input }));",
      ].join("\n")
    );
    const spec: AgentSpec = {
      name: "probe",
      label: "Probe",
      command: process.execPath,
      args: [script, "{{tools}}", "--model", "{{model}}"],
      toolArgs: { web: ["--policy", "{{work_dir}}/policy.toml"], none: ["--no-tools"] },
      versionArgs: [script, "--version"],
      files: { "policy.toml": "# policy\n" },
      env: ["PROBE_*"],
    };
    const env = { ...CONTRIBUTOR_ENV, PATH: process.env.PATH, PROBE_TOKEN: "probe", TMPDIR: base };
    const result = await runAgent(spec, "model-x", "the step text", 30_000, { tools: "web", env });
    expect(result.code).toBe(0);
    const seen = JSON.parse(result.stdout) as { env: Record<string, string>; cwd: string; files: string[]; args: string[]; input: string };
    const names = Object.keys(seen.env).filter((name) => !name.startsWith("__") && name !== "_");
    expect(names.sort()).toEqual(["HOME", "HTTPS_PROXY", "LANG", "PATH", "PROBE_TOKEN", "TMPDIR"]);
    expect(JSON.stringify(seen)).not.toContain(CONTRIBUTOR_ENV.OPENCRED_KEY);
    expect(seen.files).toEqual(["policy.toml", "task.md"]);
    expect(seen.args).toEqual(["--policy", join(seen.cwd, "policy.toml"), "--model", "model-x"]);
    expect(seen.input).toBe("the step text");
    expect(() => statSync(seen.cwd)).toThrow();

    // The version command runs under the same scrubbed environment.
    const versionNames = JSON.parse(await agentVersion(spec, env)) as string[];
    expect(versionNames.filter((name) => /^opencred_/i.test(name) || name === "GITHUB_TOKEN")).toEqual([]);
  });
});

describe("the stored key", () => {
  it.skipIf(process.platform === "win32")("is written into a directory only its owner can enter, as a file only its owner can read", async () => {
    const dir = join(base, "fresh", "opencred");
    const path = join(dir, "config.json");
    const previous = process.umask(0);
    try {
      await writeConfig(path, { key: "oc_" + "1".repeat(48), handle: "alice", method: "github" });
    } finally {
      process.umask(previous);
    }
    expect(statSync(dir).mode & 0o777).toBe(0o700);
    expect(statSync(path).mode & 0o777).toBe(0o600);
    expect((await readConfig(path)).handle).toBe("alice");
    // Rewriting keeps the permissions and leaves no temporary file behind.
    await writeConfig(path, { handle: "alice" });
    expect(statSync(path).mode & 0o777).toBe(0o600);
    expect(readFileSync(path, "utf8")).not.toContain("oc_");
    expect(statSync(dir).mode & 0o777).toBe(0o700);
  });
});
