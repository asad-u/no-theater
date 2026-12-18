#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const localCli = path.resolve(__dirname, "..", "..", "..", "bin", "no-theater.mjs");
const args = process.argv.slice(2);
const cliArgs = args.length > 0 ? args : ["check"];

if (fs.existsSync(localCli)) {
  const res = spawnSync(process.execPath, [localCli, ...cliArgs], {
    stdio: "inherit",
  });
  process.exit(res.status ?? 0);
}

// Fallback when skill folder was copied standalone outside the repo
const res = spawnSync("npx", ["--yes", "no-theater", ...cliArgs], {
  stdio: "inherit",
  shell: process.platform === "win32",
});
process.exit(res.status ?? 0);
