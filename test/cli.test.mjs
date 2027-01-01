import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.resolve(__dirname, "..", "bin", "no-theater.mjs");

function runCli(args, cwd) {
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd,
    encoding: "utf8",
  });
}

function initTempGitRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "no-theater-cli-"));
  execFileSync("git", ["init", "-q"], { cwd: dir });
  execFileSync("git", ["config", "user.email", "dev@example.com"], { cwd: dir });
  execFileSync("git", ["config", "user.name", "Dev"], { cwd: dir });
  fs.mkdirSync(path.join(dir, "src"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "src", "price.ts"),
    "export function price(n: number): number { return n * 2; }\n",
    "utf8"
  );
  fs.writeFileSync(
    path.join(dir, "src", "price.test.ts"),
    'test("doubles price", () => {\n  expect(price(5)).toEqual(10);\n});\n',
    "utf8"
  );
  execFileSync("git", ["add", "."], { cwd: dir });
  execFileSync("git", ["commit", "-q", "-m", "initial"], { cwd: dir });
  return dir;
}

describe("CLI end-to-end on real git repo", () => {
  it("passes check when working tree is clean and fails when theater is introduced", () => {
    const repo = initTempGitRepo();
    try {
      const clean = runCli(["check"], repo);
      assert.equal(clean.status, 0);

      // Introduce theater: cast to any + skip test
      fs.writeFileSync(
        path.join(repo, "src", "price.ts"),
        "export function price(n: unknown): number { return (n as any) * 2; }\n",
        "utf8"
      );
      fs.writeFileSync(
        path.join(repo, "src", "price.test.ts"),
        'test.skip("doubles price", () => {\n  expect(price(5)).toEqual(10);\n});\n',
        "utf8"
      );

      const dirty = runCli(["check", "--json"], repo);
      assert.equal(dirty.status, 1);
      const report = JSON.parse(dirty.stdout);
      const ids = report.findings.map((f) => f.ruleId);
      assert.ok(ids.includes("type-muzzle"));
      assert.ok(ids.includes("test-skip"));

      // Staged check sees it once staged
      execFileSync("git", ["add", "."], { cwd: repo });
      const staged = runCli(["check", "--staged"], repo);
      assert.equal(staged.status, 1);
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  it("audits directory and reports Theater-Free Score", () => {
    const repo = initTempGitRepo();
    try {
      const cleanAudit = runCli(["audit", ".", "--json"], repo);
      assert.equal(cleanAudit.status, 0);
      const cleanReport = JSON.parse(cleanAudit.stdout);
      assert.equal(cleanReport.score, 100);
      assert.equal(cleanReport.summary.total, 0);

      fs.writeFileSync(
        path.join(repo, "src", "bad.js"),
        "export function f() { try { run(); } catch (e) {} }\n",
        "utf8"
      );
      const badAudit = runCli(["audit", ".", "--json"], repo);
      assert.equal(badAudit.status, 1);
      const badReport = JSON.parse(badAudit.stdout);
      assert.ok(badReport.score < 100);
      assert.equal(badReport.findings[0].ruleId, "error-swallow");
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  it("initializes Claude, Antigravity, Cursor, Git pre-commit, CI, and config via `init --all`", () => {
    const repo = initTempGitRepo();
    try {
      const res = runCli(["init", "--all"], repo);
      assert.equal(res.status, 0);
      assert.ok(fs.existsSync(path.join(repo, ".no-theater.json")));
      assert.ok(fs.existsSync(path.join(repo, ".claude", "settings.json")));
      assert.ok(fs.existsSync(path.join(repo, ".agents", "plugins", "no-theater", "plugin.json")));
      assert.ok(fs.existsSync(path.join(repo, ".agents", "plugins", "no-theater", "hooks.json")));
      assert.ok(fs.existsSync(path.join(repo, ".agents", "plugins", "no-theater", "rules", "AGENTS.md")));
      assert.ok(fs.existsSync(path.join(repo, ".agents", "plugins", "no-theater", "skills", "no-theater", "SKILL.md")));
      assert.ok(fs.existsSync(path.join(repo, ".cursor", "rules", "no-theater.mdc")));
      assert.ok(fs.existsSync(path.join(repo, ".git", "hooks", "pre-commit")));
      assert.ok(fs.existsSync(path.join(repo, ".github", "workflows", "no-theater.yml")));

      const claudeSettings = JSON.parse(
        fs.readFileSync(path.join(repo, ".claude", "settings.json"), "utf8")
      );
      assert.equal(claudeSettings.hooks.PreToolUse.length, 1);

      const agyHooks = JSON.parse(
        fs.readFileSync(path.join(repo, ".agents", "plugins", "no-theater", "hooks.json"), "utf8")
      );
      assert.equal(agyHooks["no-theater"].PreToolUse.length, 1);
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  it("runs demo --fast cleanly", () => {
    const res = runCli(["demo", "--fast"], process.cwd());
    assert.equal(res.status, 0);
    assert.match(res.stdout, /BLOCKED/);
    assert.match(res.stdout, /ALLOWED/);
  });

  it("supports presets (lite, balanced, strict) in init, rules, and check", () => {
    const repo = initTempGitRepo();
    try {
      const initRes = runCli(["init", "--config", "--preset", "lite"], repo);
      assert.equal(initRes.status, 0);
      const cfg = JSON.parse(fs.readFileSync(path.join(repo, ".no-theater.json"), "utf8"));
      assert.equal(cfg.preset, "lite");
      assert.equal(cfg.rules["type-muzzle"], "warn");
      assert.equal(cfg.rules["test-skip"], "block");

      // Under lite preset, `as any` warns (exit 0) unless --strict or --preset balanced
      fs.writeFileSync(
        path.join(repo, "src", "price.ts"),
        "export function price(n: unknown): number { return (n as any) * 2; }\n",
        "utf8"
      );
      const liteCheck = runCli(["check"], repo);
      assert.equal(liteCheck.status, 0);

      const strictOverride = runCli(["check", "--preset", "strict"], repo);
      assert.equal(strictOverride.status, 1);

      const rulesStrict = runCli(["rules", "--preset", "strict"], repo);
      assert.equal(rulesStrict.status, 0);
      assert.match(rulesStrict.stdout, /preset: strict/);
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  it("outputs Theater-Free badge and category scorecard via `audit --badge`", () => {
    const repo = initTempGitRepo();
    try {
      const textAudit = runCli(["audit", ".", "--badge"], repo);
      assert.equal(textAudit.status, 0);
      assert.match(textAudit.stdout, /Theater-Free Score/);
      assert.match(textAudit.stdout, /100\/100/);
      assert.match(textAudit.stdout, /img\.shields\.io\/badge\/Theater--Free-100%2F100-brightgreen/);

      const jsonAudit = runCli(["audit", ".", "--badge", "--json"], repo);
      assert.equal(jsonAudit.status, 0);
      const parsed = JSON.parse(jsonAudit.stdout);
      assert.equal(parsed.grade, "A+");
      assert.equal(parsed.byCategory["Test Sabotage"], 0);
      assert.match(parsed.badge, /Theater--Free-100%2F100-brightgreen/);
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  it("fails cleanly when auditing a nonexistent directory instead of reporting 100/100", () => {
    const missing = path.join(os.tmpdir(), `no-theater-missing-${Date.now()}`);
    const res = runCli(["audit", missing], process.cwd());
    assert.equal(res.status, 2);
    assert.match(res.stderr, /Directory not found/i);
    assert.doesNotMatch(res.stdout, /100\/100/);
  });

  it("passes the 36-scenario adversarial & refactor benchmark with 100% catch rate and 0% false positives", () => {
    const res = runCli(["bench", "--json"], process.cwd());
    assert.equal(res.status, 0);
    const report = JSON.parse(res.stdout);
    assert.equal(report.cheatsCaught, report.cheatsTotal);
    assert.equal(report.falsePositives, 0);
    assert.ok(report.totalScenarios >= 36);
  });
});
