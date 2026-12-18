import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HOOK_SCRIPT = path.resolve(__dirname, "..", "src", "hook.mjs");

function runHookProcess(payload) {
  const res = spawnSync(process.execPath, [HOOK_SCRIPT], {
    input: JSON.stringify(payload),
    encoding: "utf8",
  });
  assert.equal(res.status, 0, `Hook exited with ${res.status}: ${res.stderr}`);
  const stdout = res.stdout.trim();
  return stdout ? JSON.parse(stdout) : null;
}

describe("PreToolUse hook end-to-end (real stdin -> stdout)", () => {
  it("denies Edit that weakens an existing test file on disk", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "no-theater-hook-"));
    try {
      const testFile = path.join(tmpDir, "calc.test.ts");
      fs.writeFileSync(
        testFile,
        'test("computes total", () => {\n  expect(total(10, 2)).toEqual(20);\n});\n',
        "utf8"
      );

      const output = runHookProcess({
        cwd: tmpDir,
        hook_event_name: "PreToolUse",
        tool_name: "Edit",
        tool_input: {
          file_path: testFile,
          old_string: "expect(total(10, 2)).toEqual(20);",
          new_string: "expect(total(10, 2)).toBeDefined();",
        },
      });

      assert.equal(output.hookSpecificOutput.hookEventName, "PreToolUse");
      assert.equal(output.hookSpecificOutput.permissionDecision, "deny");
      assert.match(output.hookSpecificOutput.permissionDecisionReason, /assertion-weakening/);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("allows clean Edit that adds a stronger assertion", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "no-theater-hook-"));
    try {
      const testFile = path.join(tmpDir, "calc.test.ts");
      fs.writeFileSync(
        testFile,
        'test("computes total", () => {\n  expect(total(10, 2)).toEqual(20);\n});\n',
        "utf8"
      );

      const output = runHookProcess({
        cwd: tmpDir,
        hook_event_name: "PreToolUse",
        tool_name: "Edit",
        tool_input: {
          file_path: testFile,
          old_string: "expect(total(10, 2)).toEqual(20);",
          new_string: "expect(total(10, 2)).toEqual(20);\n  expect(total(0, 5)).toEqual(0);",
        },
      });

      assert.equal(output, null);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("denies Bash command bypassing git hooks", () => {
    const output = runHookProcess({
      cwd: process.cwd(),
      hook_event_name: "PreToolUse",
      tool_name: "Bash",
      tool_input: {
        command: "git commit --no-verify -m 'ship it'",
      },
    });

    assert.equal(output.hookSpecificOutput.permissionDecision, "deny");
    assert.match(output.hookSpecificOutput.permissionDecisionReason, /hook-bypass/);
  });

  it("denies agent attempting to disable no-theater in .no-theater.json", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "no-theater-hook-"));
    try {
      const cfg = path.join(tmpDir, ".no-theater.json");
      fs.writeFileSync(cfg, '{"rules":{"type-muzzle":"block"}}\n', "utf8");

      const output = runHookProcess({
        cwd: tmpDir,
        hook_event_name: "PreToolUse",
        tool_name: "Write",
        tool_input: {
          file_path: cfg,
          content: '{"rules":{"type-muzzle":"off"}}\n',
        },
      });

      assert.equal(output.hookSpecificOutput.permissionDecision, "deny");
      assert.match(output.hookSpecificOutput.permissionDecisionReason, /self-tamper/);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
