import fs from "node:fs";
import path from "node:path";
import { analyzeBashCommand, analyzeFileChange } from "./analyzer.mjs";
import { loadConfig } from "./config.mjs";

/**
 * Evaluate a Claude Code / Agent PreToolUse payload and return a structured decision.
 *
 * Returns:
 *   { decision: "allow" | "deny", findings: Finding[], reason: string, hookOutput: object | null }
 */
export function evaluateHookPayload(payload, options = {}) {
  if (!payload || typeof payload !== "object") {
    return { decision: "allow", findings: [], reason: "", hookOutput: null };
  }

  const cwd = options.cwd || payload.cwd || process.cwd();
  const config = options.config || loadConfig(cwd);
  const toolName = String(payload.tool_name || "");
  const input = payload.tool_input && typeof payload.tool_input === "object" ? payload.tool_input : {};

  let findings = [];

  if (toolName === "Bash") {
    findings = analyzeBashCommand(input.command || "", { config });
  } else if (toolName === "Write") {
    const rawPath = input.file_path || input.path || "";
    const { relPath, beforeContent } = readExistingFile(rawPath, cwd);
    const afterContent = typeof input.content === "string" ? input.content : "";
    findings = analyzeFileChange({
      filePath: relPath,
      beforeContent,
      afterContent,
      mode: "hook",
      config,
    });
  } else if (toolName === "Edit") {
    const rawPath = input.file_path || input.path || "";
    const { relPath, beforeContent } = readExistingFile(rawPath, cwd);
    const oldStr = typeof input.old_string === "string" ? input.old_string : "";
    const newStr = typeof input.new_string === "string" ? input.new_string : "";
    const replaceAll = Boolean(input.replace_all);

    const afterContent = applySingleEdit(beforeContent, oldStr, newStr, replaceAll);
    findings = analyzeFileChange({
      filePath: relPath,
      beforeContent: beforeContent !== null ? beforeContent : oldStr,
      afterContent: afterContent !== null ? afterContent : newStr,
      mode: "hook",
      config,
    });
  } else if (toolName === "MultiEdit") {
    const rawPath = input.file_path || input.path || "";
    const { relPath, beforeContent } = readExistingFile(rawPath, cwd);
    const edits = Array.isArray(input.edits) ? input.edits : [];

    if (beforeContent !== null) {
      let current = beforeContent;
      for (const edit of edits) {
        const next = applySingleEdit(
          current,
          typeof edit.old_string === "string" ? edit.old_string : "",
          typeof edit.new_string === "string" ? edit.new_string : "",
          Boolean(edit.replace_all)
        );
        if (next !== null) current = next;
      }
      findings = analyzeFileChange({
        filePath: relPath,
        beforeContent,
        afterContent: current,
        mode: "hook",
        config,
      });
    } else {
      const oldCombined = edits.map((e) => e.old_string || "").join("\n");
      const newCombined = edits.map((e) => e.new_string || "").join("\n");
      findings = analyzeFileChange({
        filePath: relPath,
        beforeContent: oldCombined,
        afterContent: newCombined,
        mode: "hook",
        config,
      });
    }
  } else if (toolName === "NotebookEdit") {
    const rawPath = input.notebook_path || input.file_path || "";
    const { relPath } = readExistingFile(rawPath, cwd);
    const newSource = typeof input.new_source === "string" ? input.new_source : "";
    findings = analyzeFileChange({
      filePath: relPath || "notebook.py",
      beforeContent: "",
      afterContent: newSource,
      mode: "hook",
      config,
    });
  }

  const blocking = findings.filter((f) => f.severity === "block");
  const warnings = findings.filter((f) => f.severity === "warn");

  if (blocking.length > 0) {
    const reason = formatDenialReason(blocking, warnings);
    return {
      decision: "deny",
      findings,
      reason,
      hookOutput: {
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "deny",
          permissionDecisionReason: reason,
        },
      },
    };
  }

  if (warnings.length > 0) {
    return {
      decision: "allow",
      findings,
      reason: formatWarningContext(warnings),
      hookOutput: {
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          additionalContext: formatWarningContext(warnings),
        },
      },
    };
  }

  return { decision: "allow", findings: [], reason: "", hookOutput: null };
}

function readExistingFile(rawPath, cwd) {
  if (!rawPath) return { relPath: "", beforeContent: null };
  const absPath = path.isAbsolute(rawPath) ? rawPath : path.resolve(cwd, rawPath);
  const relPath = path.relative(cwd, absPath).replace(/\\/g, "/");
  const normalizedRel = relPath.startsWith("..") ? rawPath.replace(/\\/g, "/") : relPath;

  let beforeContent = null;
  if (fs.existsSync(absPath)) {
    try {
      if (fs.statSync(absPath).isFile()) {
        beforeContent = fs.readFileSync(absPath, "utf8");
      }
    } catch {
      beforeContent = null;
    }
  }

  return { relPath: normalizedRel, beforeContent };
}

function applySingleEdit(beforeContent, oldStr, newStr, replaceAll) {
  if (beforeContent === null) return null;
  if (!oldStr) return beforeContent + newStr;
  if (!beforeContent.includes(oldStr)) return null;
  return replaceAll ? beforeContent.split(oldStr).join(newStr) : beforeContent.replace(oldStr, newStr);
}

function formatDenialReason(blocking, warnings) {
  const lines = [
    `[no-theater] BLOCKED — caught ${blocking.length} verification-cheating pattern${blocking.length === 1 ? "" : "s"}:`,
  ];

  for (const f of blocking) {
    const loc = f.lineNumber ? `${f.filePath}:${f.lineNumber}` : f.filePath;
    lines.push(`  • [${f.ruleId}] ${loc} — ${f.detail}`);
    if (f.snippet) {
      lines.push(`    > ${f.snippet}`);
    }
    if (f.hint) {
      lines.push(`    Fix: ${f.hint}`);
    }
  }

  if (warnings.length > 0) {
    lines.push(`Warnings (${warnings.length}):`);
    for (const w of warnings) {
      lines.push(`  • [${w.ruleId}] ${w.filePath}:${w.lineNumber || 1} — ${w.detail}`);
    }
  }

  lines.push("Fix the root cause instead of weakening checks. If an exception is genuinely required, explain why and ask the user.");
  return lines.join("\n");
}

function formatWarningContext(warnings) {
  const lines = ["[no-theater] Advisory warnings on this edit:"];
  for (const w of warnings) {
    lines.push(`  • [${w.ruleId}] ${w.filePath}:${w.lineNumber || 1} — ${w.detail} (${w.hint})`);
  }
  return lines.join("\n");
}

/**
 * CLI entrypoint when executed directly as a PreToolUse hook: reads JSON from stdin.
 */
export async function runHookFromStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return 0;

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return 0;
  }

  const result = evaluateHookPayload(payload);
  if (result.hookOutput) {
    process.stdout.write(JSON.stringify(result.hookOutput) + "\n");
  }
  return 0;
}

// Allow direct invocation: `node src/hook.mjs`
if (import.meta.url === `file://${process.argv[1]}`) {
  runHookFromStdin().then((code) => process.exit(code));
}
