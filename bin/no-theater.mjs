#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { analyzeUnifiedDiff, auditDirectory } from "../src/analyzer.mjs";
import { formatBenchmarkText, runBenchmark } from "../src/bench.mjs";
import { loadConfig, PRESETS } from "../src/config.mjs";
import { runDemo } from "../src/demo.mjs";
import {
  c,
  formatAuditScorecard,
  formatBadgeMarkdown,
  formatFindingsGitHub,
  formatFindingsText,
} from "../src/format.mjs";
import { runHookFromStdin } from "../src/hook.mjs";
import { formatInitResults, runInit } from "../src/init.mjs";
import { RULE_METADATA } from "../src/rules.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, "..", "package.json"), "utf8")
);

function printHelp() {
  console.log(`
${c.bold}${c.cyan}no-theater${c.reset} v${pkg.version} — Stop AI coding agents from cheating their way to green.

${c.bold}Usage:${c.reset}
  no-theater <command> [options]

${c.bold}Commands:${c.reset}
  ${c.bold}check${c.reset}             Check git diff for verification theater
    --staged          Check staged changes (ideal for pre-commit hooks)
    --base <ref>      Check diff against a base branch/commit (ideal for CI/PRs)
    --preset <name>   Override preset: lite | balanced | strict
    --json            Output JSON report
    --github          Output GitHub Actions annotations
    --strict          Fail on warnings as well as blocks

  ${c.bold}audit${c.reset} [dir]       Scan an existing codebase & compute a Theater-Free Score (0-100)
    --badge           Print a copy-paste shields.io README badge
    --preset <name>   Override preset: lite | balanced | strict
    --json            Output JSON report
    --strict          Exit non-zero on any finding (including warnings)

  ${c.bold}hook${c.reset}              Run as a Claude Code / Antigravity PreToolUse hook (reads JSON on stdin)

  ${c.bold}init${c.reset} [flags]      Install no-theater into the current project
    --preset <name>   Config preset: lite | balanced (default) | strict
    --claude          Add PreToolUse hook to .claude/settings.json
    --agy             Install Antigravity plugin (.agents/plugins/no-theater/)
    --cursor          Add .cursor/rules/no-theater.mdc
    --git             Add staged check to .git/hooks/pre-commit
    --ci              Add .github/workflows/no-theater.yml
    --config          Create .no-theater.json
    --all             Install all of the above

  ${c.bold}demo${c.reset}              Run a live 6-act simulation of an AI agent getting caught cheating
    --fast            Skip animation pauses

  ${c.bold}bench${c.reset}             Run the 36-scenario adversarial & refactor false-positive benchmark
    --preset <name>   Evaluate with preset: lite | balanced | strict
    --json            Output JSON benchmark report

  ${c.bold}rules${c.reset}             List all built-in rules and their active severities
    --preset <name>   Preview a preset: lite | balanced | strict

  ${c.bold}--version, -v${c.reset}     Show version
  ${c.bold}--help, -h${c.reset}        Show this help
`);
}

function getGitDiff({ staged = false, base = null, cwd = process.cwd() }) {
  const args = [
    "diff",
    "--unified=3",
    "--no-color",
    "--no-ext-diff",
    "--src-prefix=a/",
    "--dst-prefix=b/",
  ];
  if (staged) {
    args.push("--cached");
  } else if (base) {
    args.push(`${base}...HEAD`);
  }

  try {
    return execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      maxBuffer: 25 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (err) {
    const stderr = err?.stderr ? String(err.stderr).trim() : String(err);
    throw new Error(`git ${args.join(" ")} failed: ${stderr}`);
  }
}

function getFlagValue(args, flag) {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === flag && i + 1 < args.length) {
      return args[i + 1];
    }
    if (args[i].startsWith(`${flag}=`)) {
      return args[i].slice(flag.length + 1);
    }
  }
  return null;
}

function getPositionalArg(args, valueFlags = []) {
  const skip = new Set();
  for (let i = 1; i < args.length; i++) {
    if (valueFlags.includes(args[i])) {
      skip.add(i);
      skip.add(i + 1);
    }
  }
  for (let i = 1; i < args.length; i++) {
    if (skip.has(i)) continue;
    if (!args[i].startsWith("-")) return args[i];
  }
  return null;
}

function parsePresetFlag(args) {
  const val = getFlagValue(args, "--preset");
  if (!val) return null;
  const key = val.toLowerCase();
  if (!PRESETS[key]) {
    throw new Error(`Invalid preset '${val}'. Choose one of: ${Object.keys(PRESETS).join(", ")}`);
  }
  return key;
}

async function main() {
  const args = process.argv.slice(2);
  const cmd = args[0];

  if (!cmd || cmd === "-h" || cmd === "--help" || cmd === "help") {
    printHelp();
    process.exit(0);
  }

  if (cmd === "-v" || cmd === "--version" || cmd === "version") {
    console.log(pkg.version);
    process.exit(0);
  }

  if (cmd === "hook") {
    const code = await runHookFromStdin();
    process.exit(code);
  }

  if (cmd === "demo") {
    await runDemo({ fast: args.includes("--fast") });
    process.exit(0);
  }

  if (cmd === "bench") {
    const preset = parsePresetFlag(args) || "balanced";
    const jsonOut = args.includes("--json");
    const report = runBenchmark({ preset });
    if (jsonOut) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(formatBenchmarkText(report));
    }
    process.exit(report.falsePositives === 0 && (preset === "lite" || report.cheatsCaught === report.cheatsTotal) ? 0 : 1);
  }

  if (cmd === "rules") {
    const presetOverride = parsePresetFlag(args);
    const config = loadConfig(process.cwd(), { presetOverride });
    console.log(`\n${c.bold}${c.cyan}no-theater rules${c.reset} ${c.dim}(preset: ${config.preset})${c.reset}\n`);
    for (const [id, meta] of Object.entries(RULE_METADATA)) {
      const sev = config.rules[id] || "block";
      const sevColor = sev === "block" ? c.red : sev === "warn" ? c.yellow : c.dim;
      console.log(
        `  ${c.bold}${id.padEnd(22)}${c.reset} ${sevColor}${sev.padEnd(6)}${c.reset} ${c.dim}[${meta.category}]${c.reset} ${meta.title}`
      );
    }
    console.log("");
    process.exit(0);
  }

  if (cmd === "init") {
    const preset = parsePresetFlag(args) || "balanced";
    const targets = [];
    if (args.includes("--all")) targets.push("all");
    if (args.includes("--claude")) targets.push("claude");
    if (args.includes("--agy") || args.includes("--antigravity")) targets.push("agy");
    if (args.includes("--cursor")) targets.push("cursor");
    if (args.includes("--git")) targets.push("git");
    if (args.includes("--ci")) targets.push("ci");
    if (args.includes("--config")) targets.push("config");
    const results = runInit({ cwd: process.cwd(), targets, preset });
    console.log(formatInitResults(results));
    process.exit(0);
  }

  if (cmd === "check") {
    const staged = args.includes("--staged");
    const jsonOut = args.includes("--json");
    const githubOut = args.includes("--github");
    const strict = args.includes("--strict");
    const base = getFlagValue(args, "--base");
    const presetOverride = parsePresetFlag(args);

    const cwd = process.cwd();
    const config = loadConfig(cwd, { presetOverride });
    const diffText = getGitDiff({ staged, base, cwd });
    const { filesChecked, findings } = analyzeUnifiedDiff(diffText, {
      mode: "cli",
      config,
      cwd,
    });

    if (jsonOut) {
      console.log(JSON.stringify({ preset: config.preset, filesChecked, findings }, null, 2));
    } else if (githubOut) {
      const out = formatFindingsGitHub(findings);
      if (out) console.log(out);
    } else {
      const scope = staged ? "staged changes" : base ? `diff vs ${base}` : "working tree";
      console.log(formatFindingsText(findings, { title: `check (${scope})`, filesChecked }));
    }

    const hasBlocks = findings.some((f) => f.severity === "block");
    const hasWarns = findings.some((f) => f.severity === "warn");
    process.exit(hasBlocks || (strict && hasWarns) ? 1 : 0);
  }

  if (cmd === "audit") {
    const jsonOut = args.includes("--json");
    const strict = args.includes("--strict");
    const showBadge = args.includes("--badge");
    const presetOverride = parsePresetFlag(args);
    const positional = getPositionalArg(args, ["--preset"]);
    const targetDir = positional ? path.resolve(process.cwd(), positional) : process.cwd();
    const config = loadConfig(targetDir, { presetOverride });

    const report = auditDirectory(targetDir, { config });

    if (jsonOut) {
      console.log(
        JSON.stringify(
          showBadge ? { ...report, badge: formatBadgeMarkdown(report.score) } : report,
          null,
          2
        )
      );
    } else {
      console.log(
        formatAuditScorecard(report, {
          name: path.basename(targetDir),
          showBadge,
        })
      );
    }

    const shouldFail =
      report.summary.blocks > 0 || (strict && report.summary.total > 0);
    process.exit(shouldFail ? 1 : 0);
  }

  console.error(`${c.red}Unknown command:${c.reset} ${cmd}`);
  printHelp();
  process.exit(2);
}

main().catch((err) => {
  console.error(`${c.red}no-theater error:${c.reset} ${err instanceof Error ? err.message : String(err)}`);
  process.exit(2);
});
