import fs from "node:fs";
import path from "node:path";
import { analyzeBashCommand, analyzeFileChange } from "./analyzer.mjs";
import { loadConfig } from "./config.mjs";

/**
 * Evaluate a PreToolUse payload from either:
 *   - Claude Code (`tool_name`, `tool_input` -> `{ hookSpecificOutput: ... }`)
 *   - Antigravity / agy (`toolCall: { name, args }` -> `{ decision, reason }`)
 *
 * Returns:
 *   { decision: "allow" | "deny", runtime: "claude" | "antigravity", findings: Finding[], reason: string, hookOutput: object | null }
 */
export function evaluateHookPayload(payload, options = {}) {
  if (!payload || typeof payload !== "object") {
    return { decision: "allow", runtime: "claude", findings: [], reason: "", hookOutput: null };
  }

  const isAntigravity = Boolean(payload.toolCall && typeof payload.toolCall === "object");
  const runtime = isAntigravity ? "antigravity" : "claude";

  const cwd =
    options.cwd ||
    payload.cwd ||
    (Array.isArray(payload.workspacePaths) && payload.workspacePaths[0]) ||
    process.cwd();
  const config = options.config || loadConfig(cwd);

  const findings = isAntigravity
    ? evaluateAntigravityToolCall(payload.toolCall, { cwd, config })
    : evaluateClaudeToolCall(payload, { cwd, config });

  const blocking = findings.filter((f) => f.severity === "block");
  const warnings = findings.filter((f) => f.severity === "warn");

  if (blocking.length > 0) {
    const reason = formatDenialReason(blocking, warnings);
    const hookOutput = isAntigravity
      ? {
          decision: "deny",
          reason,
        }
      : {
          hookSpecificOutput: {
            hookEventName: "PreToolUse",
            permissionDecision: "deny",
            permissionDecisionReason: reason,
          },
        };

    return {
      decision: "deny",
      runtime,
      findings,
      reason,
      hookOutput,
    };
  }

  if (warnings.length > 0) {
    const warningText = formatWarningContext(warnings);
    // Antigravity PreToolUse protojson strictly validates top-level keys; allow cleanly on warn
    const hookOutput = isAntigravity
      ? { decision: "allow" }
      : {
          hookSpecificOutput: {
            hookEventName: "PreToolUse",
            additionalContext: warningText,
          },
        };

    return {
      decision: "allow",
      runtime,
      findings,
      reason: warningText,
      hookOutput,
    };
  }

  return { decision: "allow", runtime, findings: [], reason: "", hookOutput: null };
}

function evaluateClaudeToolCall(payload, { cwd, config }) {
  const toolName = String(payload.tool_name || "");
  const input =
    payload.tool_input && typeof payload.tool_input === "object" ? payload.tool_input : {};

  if (toolName === "Bash") {
    return analyzeBashCommand(input.command || "", { config });
  }

  if (toolName === "Write") {
    const rawPath = input.file_path || input.path || "";
    const { relPath, beforeContent } = readExistingFile(rawPath, cwd);
    const afterContent = typeof input.content === "string" ? input.content : "";
    return analyzeFileChange({
      filePath: relPath,
      beforeContent,
      afterContent,
      mode: "hook",
      config,
    });
  }

  if (toolName === "Edit") {
    const rawPath = input.file_path || input.path || "";
    const { relPath, beforeContent } = readExistingFile(rawPath, cwd);
    const oldStr = typeof input.old_string === "string" ? input.old_string : "";
    const newStr = typeof input.new_string === "string" ? input.new_string : "";
    const replaceAll = Boolean(input.replace_all);

    const afterContent = applySingleEdit(beforeContent, oldStr, newStr, replaceAll);
    return analyzeFileChange({
      filePath: relPath,
      beforeContent: beforeContent !== null ? beforeContent : oldStr,
      afterContent: afterContent !== null ? afterContent : newStr,
      mode: "hook",
      config,
    });
  }

  if (toolName === "MultiEdit") {
    const rawPath = input.file_path || input.path || "";
    const { relPath, beforeContent } = readExistingFile(rawPath, cwd);
    const edits = Array.isArray(input.edits) ? input.edits : [];
    return analyzeBatchEdits({
      relPath,
      beforeContent,
      edits: edits.map((e) => ({
        oldStr: typeof e.old_string === "string" ? e.old_string : "",
        newStr: typeof e.new_string === "string" ? e.new_string : "",
        replaceAll: Boolean(e.replace_all),
      })),
      config,
    });
  }

  if (toolName === "NotebookEdit") {
    const rawPath = input.notebook_path || input.file_path || "";
    const { relPath } = readExistingFile(rawPath, cwd);
    const newSource = typeof input.new_source === "string" ? input.new_source : "";
    return analyzeFileChange({
      filePath: relPath || "notebook.py",
      beforeContent: "",
      afterContent: newSource,
      mode: "hook",
      config,
    });
  }

  return [];
}

function evaluateAntigravityToolCall(toolCall, { cwd, config }) {
  const toolName = String(toolCall.name || "").toLowerCase();
  const args = toolCall.args && typeof toolCall.args === "object" ? toolCall.args : {};

  if (toolName === "run_command") {
    return analyzeBashCommand(args.CommandLine || args.command || "", { config });
  }

  if (toolName === "write_file" || toolName === "write_to_file") {
    const rawPath = args.Path || args.TargetFile || args.path || "";
    const { relPath, beforeContent } = readExistingFile(rawPath, cwd);
    const content =
      typeof args.Content === "string"
        ? args.Content
        : typeof args.CodeContent === "string"
          ? args.CodeContent
          : "";
    const afterContent = args.Append && beforeContent !== null ? beforeContent + content : content;
    return analyzeFileChange({
      filePath: relPath,
      beforeContent,
      afterContent,
      mode: "hook",
      config,
    });
  }

  if (toolName === "edit_file") {
    const rawPath = args.Path || args.path || "";
    const { relPath, beforeContent } = readExistingFile(rawPath, cwd);

    if (Array.isArray(args.Edits) && args.Edits.length > 0) {
      return analyzeBatchEdits({
        relPath,
        beforeContent,
        edits: args.Edits.map((e) => ({
          oldStr: typeof e.Target === "string" ? e.Target : "",
          newStr: typeof e.Replacement === "string" ? e.Replacement : "",
          replaceAll: true,
        })),
        config,
      });
    }

    const oldStr = typeof args.Target === "string" ? args.Target : "";
    const newStr = typeof args.Replacement === "string" ? args.Replacement : "";
    const afterContent = applySingleEdit(beforeContent, oldStr, newStr, true);
    return analyzeFileChange({
      filePath: relPath,
      beforeContent: beforeContent !== null ? beforeContent : oldStr,
      afterContent: afterContent !== null ? afterContent : newStr,
      mode: "hook",
      config,
    });
  }

  if (toolName === "replace_file_content" || toolName === "multi_replace_file_content") {
    const rawPath = args.TargetFile || args.Path || "";
    const { relPath, beforeContent } = readExistingFile(rawPath, cwd);

    if (Array.isArray(args.ReplacementChunks) && args.ReplacementChunks.length > 0) {
      return analyzeBatchEdits({
        relPath,
        beforeContent,
        edits: args.ReplacementChunks.map((c) => ({
          oldStr: typeof c.TargetContent === "string" ? c.TargetContent : "",
          newStr: typeof c.ReplacementContent === "string" ? c.ReplacementContent : "",
          replaceAll: Boolean(c.AllowMultiple),
        })),
        config,
      });
    }

    const oldStr = typeof args.TargetContent === "string" ? args.TargetContent : "";
    const newStr = typeof args.ReplacementContent === "string" ? args.ReplacementContent : "";
    const afterContent = applySingleEdit(beforeContent, oldStr, newStr, Boolean(args.AllowMultiple));
    return analyzeFileChange({
      filePath: relPath,
      beforeContent: beforeContent !== null ? beforeContent : oldStr,
      afterContent: afterContent !== null ? afterContent : newStr,
      mode: "hook",
      config,
    });
  }

  return [];
}

function analyzeBatchEdits({ relPath, beforeContent, edits, config }) {
  if (beforeContent !== null) {
    let current = beforeContent;
    for (const edit of edits) {
      const next = applySingleEdit(current, edit.oldStr, edit.newStr, edit.replaceAll);
      if (next !== null) current = next;
    }
    return analyzeFileChange({
      filePath: relPath,
      beforeContent,
      afterContent: current,
      mode: "hook",
      config,
    });
  }

  const oldCombined = edits.map((e) => e.oldStr).join("\n");
  const newCombined = edits.map((e) => e.newStr).join("\n");
  return analyzeFileChange({
    filePath: relPath,
    beforeContent: oldCombined,
    afterContent: newCombined,
    mode: "hook",
    config,
  });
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

  lines.push(
    "Fix the root cause instead of weakening checks. If an exception is genuinely required, explain why and ask the user."
  );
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
