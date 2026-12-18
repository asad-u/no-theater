import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_CONFIG } from "./config.mjs";
import { c } from "./format.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

/**
 * Install no-theater integrations into a target project directory.
 */
export function runInit({ cwd = process.cwd(), targets = [] } = {}) {
  const selected = new Set(targets.length > 0 ? targets : ["claude", "config"]);
  if (selected.has("all")) {
    selected.add("claude");
    selected.add("cursor");
    selected.add("git");
    selected.add("ci");
    selected.add("config");
  }

  const results = [];

  if (selected.has("config")) {
    results.push(installConfig(cwd));
  }
  if (selected.has("claude")) {
    results.push(installClaudeHook(cwd));
  }
  if (selected.has("cursor")) {
    results.push(installCursorRule(cwd));
  }
  if (selected.has("git")) {
    results.push(installGitPreCommit(cwd));
  }
  if (selected.has("ci")) {
    results.push(installGitHubAction(cwd));
  }

  return results;
}

function installConfig(cwd) {
  const target = path.join(cwd, ".no-theater.json");
  if (fs.existsSync(target)) {
    return { target: ".no-theater.json", status: "skipped", note: "already exists" };
  }
  const content = JSON.stringify(
    {
      rules: DEFAULT_CONFIG.rules,
      ignorePaths: ["fixtures/"],
      allowInlineEscapeHatch: true,
    },
    null,
    2
  );
  fs.writeFileSync(target, content + "\n", "utf8");
  return { target: ".no-theater.json", status: "created", note: "default ruleset" };
}

function installClaudeHook(cwd) {
  const claudeDir = path.join(cwd, ".claude");
  const settingsPath = path.join(claudeDir, "settings.json");
  fs.mkdirSync(claudeDir, { recursive: true });

  let settings = {};
  if (fs.existsSync(settingsPath)) {
    try {
      settings = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
    } catch {
      return {
        target: ".claude/settings.json",
        status: "skipped",
        note: "existing settings.json is not valid JSON",
      };
    }
  }

  settings.hooks = settings.hooks || {};
  settings.hooks.PreToolUse = Array.isArray(settings.hooks.PreToolUse)
    ? settings.hooks.PreToolUse
    : [];

  const alreadyPresent = JSON.stringify(settings.hooks.PreToolUse).includes("no-theater");
  if (alreadyPresent) {
    return { target: ".claude/settings.json", status: "skipped", note: "hook already configured" };
  }

  settings.hooks.PreToolUse.push({
    matcher: "Edit|Write|MultiEdit|NotebookEdit|Bash",
    hooks: [
      {
        type: "command",
        command: "npx --yes no-theater hook",
        timeout: 15,
      },
    ],
  });

  fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2) + "\n", "utf8");
  return { target: ".claude/settings.json", status: "updated", note: "added PreToolUse hook" };
}

function installCursorRule(cwd) {
  const rulesDir = path.join(cwd, ".cursor", "rules");
  const target = path.join(rulesDir, "no-theater.mdc");
  fs.mkdirSync(rulesDir, { recursive: true });

  const src = path.join(REPO_ROOT, "adapters", "cursor", "no-theater.mdc");
  const content = fs.existsSync(src)
    ? fs.readFileSync(src, "utf8")
    : "---\ndescription: Prevent AI verification theater\nalwaysApply: true\n---\nNever skip tests, weaken assertions, add @ts-ignore / as any / eslint-disable, or swallow errors.\n";
  fs.writeFileSync(target, content, "utf8");
  return { target: ".cursor/rules/no-theater.mdc", status: "created", note: "Cursor rule installed" };
}

function installGitPreCommit(cwd) {
  const gitHooksDir = path.join(cwd, ".git", "hooks");
  if (!fs.existsSync(path.join(cwd, ".git"))) {
    return { target: ".git/hooks/pre-commit", status: "skipped", note: "not a git repository" };
  }
  fs.mkdirSync(gitHooksDir, { recursive: true });
  const hookPath = path.join(gitHooksDir, "pre-commit");
  const snippet = "\n# no-theater anti-cheat guard\nnpx --yes no-theater check --staged\n";

  if (fs.existsSync(hookPath)) {
    const existing = fs.readFileSync(hookPath, "utf8");
    if (existing.includes("no-theater")) {
      return { target: ".git/hooks/pre-commit", status: "skipped", note: "already installed" };
    }
    fs.writeFileSync(hookPath, existing.trimEnd() + "\n" + snippet, "utf8");
  } else {
    fs.writeFileSync(hookPath, "#!/usr/bin/env sh\nset -e\n" + snippet, "utf8");
  }
  fs.chmodSync(hookPath, 0o755);
  return { target: ".git/hooks/pre-commit", status: "updated", note: "blocks staged theater" };
}

function installGitHubAction(cwd) {
  const wfDir = path.join(cwd, ".github", "workflows");
  const target = path.join(wfDir, "no-theater.yml");
  fs.mkdirSync(wfDir, { recursive: true });
  const src = path.join(REPO_ROOT, "adapters", "github-action.yml");
  const content = fs.readFileSync(src, "utf8");
  fs.writeFileSync(target, content, "utf8");
  return { target: ".github/workflows/no-theater.yml", status: "created", note: "PR CI check added" };
}

export function formatInitResults(results) {
  const lines = ["", `${c.bold}${c.cyan}no-theater init${c.reset}`, ""];
  for (const r of results) {
    const icon = r.status === "skipped" ? `${c.yellow}•${c.reset}` : `${c.green}✓${c.reset}`;
    lines.push(`  ${icon} ${c.bold}${r.target}${c.reset} ${c.dim}(${r.status}: ${r.note})${c.reset}`);
  }
  lines.push("");
  return lines.join("\n");
}
