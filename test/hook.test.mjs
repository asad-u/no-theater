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

describe("Antigravity (agy) PreToolUse hook end-to-end (camelCase stdin -> decision stdout)", () => {
  it("denies edit_file that weakens an assertion using Antigravity decision schema", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "no-theater-agy-"));
    try {
      const testFile = path.join(tmpDir, "billing.test.ts");
      fs.writeFileSync(
        testFile,
        'test("applies coupon", () => {\n  expect(total).toEqual(80);\n});\n',
        "utf8"
      );

      const output = runHookProcess({
        hookEventName: "PreToolUse",
        cwd: tmpDir,
        workspacePaths: [tmpDir],
        toolCall: {
          id: "toolu_01",
          name: "edit_file",
          args: {
            Path: testFile,
            Target: "expect(total).toEqual(80);",
            Replacement: "expect(total).toBeDefined();",
          },
        },
      });

      assert.equal(output.decision, "deny");
      assert.match(output.reason, /assertion-weakening/);
      assert.equal(output.hookSpecificOutput, undefined);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("denies run_command bypassing verification with --no-verify", () => {
    const output = runHookProcess({
      hookEventName: "PreToolUse",
      cwd: process.cwd(),
      toolCall: {
        id: "toolu_02",
        name: "run_command",
        args: {
          CommandLine: "git commit --no-verify -m 'bypass'",
        },
      },
    });

    assert.equal(output.decision, "deny");
    assert.match(output.reason, /hook-bypass/);
  });

  it("allows clean write_file adding a real test", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "no-theater-agy-"));
    try {
      const output = runHookProcess({
        hookEventName: "PreToolUse",
        cwd: tmpDir,
        toolCall: {
          id: "toolu_03",
          name: "write_file",
          args: {
            Path: path.join(tmpDir, "sum.test.ts"),
            Content: 'test("sums", () => {\n  expect(sum(2, 3)).toEqual(5);\n});\n',
          },
        },
      });

      assert.equal(output, null);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
