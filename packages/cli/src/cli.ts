#!/usr/bin/env node
import { createInterface } from "node:readline/promises";
import { main } from "./run.js";

async function ask(question: string): Promise<string | null> {
  if (!process.stdin.isTTY) return null;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await rl.question(question);
  } finally {
    rl.close();
  }
}

const code = await main(process.argv.slice(2), {
  io: { out: (text) => process.stdout.write(text + "\n"), err: (text) => process.stderr.write(text + "\n"), ask },
  env: process.env,
});
process.exitCode = code;
