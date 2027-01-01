import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_CONFIG, PRESETS, resolvePresetRules } from "./config.mjs";
import { c } from "./format.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

/**
 * Install no-theater integrations into a target project directory.
 */
export function runInit({ cwd = process.cwd(), targets = [], preset = "balanced" } = {}) {
  const activePreset = PRESETS[preset] ? preset : "balanced";
  const selected = new Set(targets.length > 0 ? targets : ["claude", "config"]);
  if (selected.has("all")) {
    selected.add("claude");
    selected.add("agy");
    selected.add("cursor");
    selected.add("git");
    selected.add("ci");
    selected.add("config");
  }

  const results = [];

  if (selected.has("config")) {
    results.push(installConfig(cwd, activePreset));
  }
  if (selected.has("claude")) {
    results.push(installClaudeHook(cwd));
  }
  if (selected.has("agy")) {
    results.push(installAntigravityPlugin(cwd));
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

function installConfig(cwd, preset = "balanced") {
  const target = path.join(cwd, ".no-theater.json");
  if (fs.existsSync(target)) {
    return { target: ".no-theater.json", status: "skipped", note: "already exists" };
  }
  const content = JSON.stringify(
    {
      preset,
      rules: resolvePresetRules(preset),
      ignorePaths: ["fixtures/"],
      allowInlineEscapeHatch: true,
    },
    null,
    2
  );
  fs.writeFileSync(target, content + "\n", "utf8");
  return { target: ".no-theater.json", status: "created", note: `${preset} preset` };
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

function installAntigravityPlugin(cwd) {
  const pluginDir = path.join(cwd, ".agents", "plugins", "no-theater");
  const rulesDir = path.join(pluginDir, "rules");
  const skillDir = path.join(pluginDir, "skills", "no-theater");
  fs.mkdirSync(rulesDir, { recursive: true });
  fs.mkdirSync(skillDir, { recursive: true });

  const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"));
  const pluginManifest = {
    name: "no-theater",
    displayName: "No Theater",
    description:
      "Stop AI coding agents from cheating their way to green with diff-aware PreToolUse hooks and verification integrity rules.",
    version: pkg.version,
    author: {
      name: "asad-u",
      url: "https://github.com/asad-u",
    },
    homepage: "https://github.com/asad-u/no-theater#readme",
    repository: "https://github.com/asad-u/no-theater",
    suggestedPrompts: [
      "Audit this repo for verification theater and compute our Theater-Free Score",
      "Check my current git diff for skipped tests, type suppressions, or swallowed errors",
      "Find and fix any tautological assertions or disabled tests in our test suite",
    ],
  };

  const hooksConfig = {
    "no-theater": {
      PreToolUse: [
        {
          matcher: "edit_file|write_file|replace_file_content|multi_replace_file_content|run_command",
          hooks: [
            {
              type: "command",
              command: "npx --yes no-theater hook",
              timeout: 15,
            },
          ],
        },
      ],
    },
  };

  const agentsSrc = path.join(REPO_ROOT, "adapters", "AGENTS.md");
  const skillSrc = path.join(REPO_ROOT, "skills", "no-theater", "SKILL.md");

  fs.writeFileSync(
    path.join(pluginDir, "plugin.json"),
    JSON.stringify(pluginManifest, null, 2) + "\n",
    "utf8"
  );
  fs.writeFileSync(
    path.join(pluginDir, "hooks.json"),
    JSON.stringify(hooksConfig, null, 2) + "\n",
    "utf8"
  );
  if (fs.existsSync(agentsSrc)) {
    fs.writeFileSync(path.join(rulesDir, "AGENTS.md"), fs.readFileSync(agentsSrc, "utf8"), "utf8");
  }
  if (fs.existsSync(skillSrc)) {
    fs.writeFileSync(path.join(skillDir, "SKILL.md"), fs.readFileSync(skillSrc, "utf8"), "utf8");
  }

  return {
    target: ".agents/plugins/no-theater/",
    status: "created",
    note: "Antigravity plugin (PreToolUse hooks + rules + skill)",
  };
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
