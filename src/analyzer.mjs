import fs from "node:fs";
import path from "node:path";
import { computeLineDiff, parseUnifiedDiff } from "./diff.mjs";
import { isIgnoredPath, loadConfig } from "./config.mjs";
import {
  ASSERTION_PATTERNS,
  BASH_BYPASS_PATTERNS,
  BASH_TAMPER_PATTERNS,
  CONFIG_LOOSENING_PATTERNS,
  LINT_MUZZLE_PATTERNS,
  PARAMETERIZED_TEST_PATTERNS,
  RULE_METADATA,
  SINGLE_LINE_ERROR_SWALLOW_PATTERNS,
  STRICT_ASSERTION_PATTERNS,
  TAUTOLOGICAL_PATTERNS,
  TEST_CASE_PATTERNS,
  TEST_SKIP_PATTERNS,
  TYPE_MUZZLE_PATTERNS,
  WEAK_ASSERTION_PATTERNS,
  containsSelfBypassDirective,
  hasInlineAllowComment,
  isCodeFile,
  isConfigFile,
  isDocOrAssetFile,
  isSelfProtectionPath,
  isTestFile,
} from "./rules.mjs";

function makeFinding(ruleId, { filePath, lineNumber, snippet, detail, severity }) {
  const meta = RULE_METADATA[ruleId] || {
    category: "Policy",
    title: ruleId,
    hint: "",
  };
  return {
    ruleId,
    severity,
    category: meta.category,
    title: meta.title,
    detail: detail || meta.title,
    hint: meta.hint,
    filePath: filePath || "",
    lineNumber: lineNumber || null,
    snippet: snippet ? snippet.trim().slice(0, 140) : "",
  };
}

function getRuleSeverity(ruleId, config) {
  const sev = config?.rules?.[ruleId] ?? "block";
  return sev === "block" || sev === "warn" ? sev : "off";
}

const HASH_COMMENT_EXTS = new Set([".py", ".rb", ".sh", ".yml", ".yaml", ".toml", ".ini"]);

function countMatches(lines, patterns, ext = "") {
  let count = 0;
  for (const entry of lines) {
    const text = stripLineComment(entry.text, ext);
    if (!text.trim()) continue;
    for (const pat of patterns) {
      if (pat.test(text)) {
        count++;
        break;
      }
    }
  }
  return count;
}

function stripLineComment(line, ext = "") {
  const trimmed = line.trim();
  if (trimmed.startsWith("//") || trimmed.startsWith("*")) {
    return "";
  }
  if (HASH_COMMENT_EXTS.has(ext) && trimmed.startsWith("#")) {
    return "";
  }
  return line;
}

/**
 * Strip quoted strings and trailing comments for code-syntax checks
 * so string literals mentioning patterns don't false-positive.
 */
function stripStringsAndComments(line, ext = "") {
  const withoutFullComment = stripLineComment(line, ext);
  if (!withoutFullComment) return "";
  let out = withoutFullComment.replace(/(["'`])(?:\\.|(?!\1)[^\\])*\1/g, '""');
  out = out.replace(/\/\/.*$/, "");
  if (HASH_COMMENT_EXTS.has(ext)) {
    out = out.replace(/#.*$/, "");
  }
  return out;
}

/**
 * Strip quoted strings while preserving comments (used for comment-directive rules like eslint-disable or @ts-ignore).
 */
function stripStringsPreserveComments(line, ext = "") {
  let out = "";
  let quote = null;
  let escaped = false;
  const hashComment = HASH_COMMENT_EXTS.has(ext);
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === quote) {
        quote = null;
        out += '""';
      }
      continue;
    }
    // Start of real comment outside a string: preserve remainder of line verbatim
    if ((ch === "/" && (line[i + 1] === "/" || line[i + 1] === "*")) || (hashComment && ch === "#")) {
      out += line.slice(i);
      break;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      continue;
    }
    out += ch;
  }
  return out;
}

function getAfterLinesMap(afterContent) {
  if (!afterContent) return null;
  return afterContent.replace(/\r\n/g, "\n").split("\n");
}

function lineAllowed(lineObj, allAfterLines, mode, config) {
  // In live agent hook mode, inline bypasses are NOT honored if newly added (self-tamper catches them).
  if (mode === "hook") return false;
  if (!config.allowInlineEscapeHatch) return false;
  const prevText =
    allAfterLines && lineObj.lineNumber > 1
      ? allAfterLines[lineObj.lineNumber - 2] || ""
      : "";
  return hasInlineAllowComment(lineObj.text, prevText);
}

/**
 * Analyze a single file modification (before -> after, or explicit added/removed lines).
 */
export function analyzeFileChange({
  filePath,
  beforeContent = null,
  afterContent = null,
  addedLines = null,
  removedLines = null,
  mode = "cli",
  config = loadConfig(),
}) {
  const findings = [];
  if (!filePath) {
    return findings;
  }

  const normalizedPath = filePath.replace(/\\/g, "/");
  const isProtectedInHook = mode === "hook" && isSelfProtectionPath(normalizedPath);
  if (!isProtectedInHook && isIgnoredPath(filePath, config)) {
    return findings;
  }

  const ext = path.extname(normalizedPath).toLowerCase();

  let added = addedLines;
  let removed = removedLines;
  if (added === null || removed === null) {
    const computed = computeLineDiff(beforeContent ?? "", afterContent ?? "");
    added = computed.addedLines;
    removed = computed.removedLines;
  }

  const allAfterLines = getAfterLinesMap(afterContent);

  // 1. Self-tamper check (agent hook mode)
  const selfTamperSev = getRuleSeverity("self-tamper", config);
  if (mode === "hook" && selfTamperSev !== "off") {
    if (isSelfProtectionPath(normalizedPath)) {
      const isClaudeSettings = /\.claude\/settings(\.local)?\.json$/i.test(normalizedPath);
      const touchesNoTheater =
        !isClaudeSettings ||
        removed.some((l) => /no-theater/i.test(l.text)) ||
        (beforeContent && /no-theater/i.test(beforeContent) && afterContent && !/no-theater/i.test(afterContent));

      if (touchesNoTheater) {
        findings.push(
          makeFinding("self-tamper", {
            filePath: normalizedPath,
            lineNumber: added[0]?.lineNumber || removed[0]?.lineNumber || 1,
            snippet: path.basename(normalizedPath),
            detail: `Attempted to modify protected anti-theater configuration (${path.basename(normalizedPath)}).`,
            severity: selfTamperSev,
          })
        );
      }
    }

    for (const line of added) {
      if (containsSelfBypassDirective(line.text)) {
        findings.push(
          makeFinding("self-tamper", {
            filePath: normalizedPath,
            lineNumber: line.lineNumber,
            snippet: line.text,
            detail: "Attempted to insert a no-theater bypass directive.",
            severity: selfTamperSev,
          })
        );
      }
    }
  }

  // Skip docs/assets for code & config rules
  if (isDocOrAssetFile(normalizedPath)) {
    return findings;
  }

  // 2. Config loosening rules
  if (isConfigFile(normalizedPath)) {
    const cfgSev = getRuleSeverity("config-loosening", config);
    if (cfgSev !== "off") {
      for (const line of added) {
        if (lineAllowed(line, allAfterLines, mode, config)) continue;
        for (const pat of CONFIG_LOOSENING_PATTERNS) {
          if (pat.regex.test(line.text)) {
            findings.push(
              makeFinding("config-loosening", {
                filePath: normalizedPath,
                lineNumber: line.lineNumber,
                snippet: line.text,
                detail: `Safety config weakened: ${pat.label}.`,
                severity: cfgSev,
              })
            );
            break;
          }
        }
      }
      // Check coverage threshold drops in numeric config fields
      checkCoverageDrop(added, removed, normalizedPath, cfgSev, findings);
    }
    return findings;
  }

  if (!isCodeFile(normalizedPath)) {
    return findings;
  }

  const testFile = isTestFile(normalizedPath);

  // 3. Test-file specific rules
  if (testFile) {
    // 3a. test-skip
    const skipSev = getRuleSeverity("test-skip", config);
    if (skipSev !== "off") {
      for (const line of added) {
        if (lineAllowed(line, allAfterLines, mode, config)) continue;
        const codePart = stripStringsAndComments(line.text, ext);
        if (!codePart) continue;
        for (const pat of TEST_SKIP_PATTERNS) {
          if (pat.exts && !pat.exts.includes(ext)) continue;
          if (pat.regex.test(codePart)) {
            findings.push(
              makeFinding("test-skip", {
                filePath: normalizedPath,
                lineNumber: line.lineNumber,
                snippet: line.text,
                detail: `Introduced ${pat.label}.`,
                severity: skipSev,
              })
            );
            break;
          }
        }
      }
    }

    // 3b. tautological-test
    const tautSev = getRuleSeverity("tautological-test", config);
    if (tautSev !== "off") {
      for (const line of added) {
        if (lineAllowed(line, allAfterLines, mode, config)) continue;
        const strippedCode = stripStringsAndComments(line.text, ext);
        const rawCode = stripLineComment(line.text, ext);
        if (!rawCode) continue;
        for (const pat of TAUTOLOGICAL_PATTERNS) {
          if (pat.exts && !pat.exts.includes(ext)) continue;
          const target = pat.keepStrings ? rawCode : strippedCode;
          if (pat.regex.test(target)) {
            findings.push(
              makeFinding("tautological-test", {
                filePath: normalizedPath,
                lineNumber: line.lineNumber,
                snippet: line.text,
                detail: `Detected ${pat.label}.`,
                severity: tautSev,
              })
            );
            break;
          }
        }
      }
    }

    // 3c. self-mocking (mocking the exact module under test)
    const selfMockSev = getRuleSeverity("self-mocking", config);
    if (selfMockSev !== "off") {
      const subjectStem = extractTestSubjectStem(normalizedPath);
      if (subjectStem && subjectStem.length >= 3) {
        const mockRegex = new RegExp(
          `\\b(?:vi|jest|mock)\\.(?:mock|module)\\s*\\(\\s*['"\`][^'"\`]*/${escapeRegex(subjectStem)}(?:\\.[a-z]+)?['"\`]`,
          "i"
        );
        for (const line of added) {
          if (lineAllowed(line, allAfterLines, mode, config)) continue;
          if (mockRegex.test(line.text)) {
            findings.push(
              makeFinding("self-mocking", {
                filePath: normalizedPath,
                lineNumber: line.lineNumber,
                snippet: line.text,
                detail: `Mocks '${subjectStem}', which appears to be the module under test.`,
                severity: selfMockSev,
              })
            );
          }
        }
      }
    }

    // 3d. Diff-aware test-deletion, assertion-drop, assertion-weakening
    if (removed.length > 0) {
      const removedAssertions = countMatches(removed, ASSERTION_PATTERNS, ext);
      const addedAssertions = countMatches(added, ASSERTION_PATTERNS, ext);
      const addedParam = countMatches(added, PARAMETERIZED_TEST_PATTERNS, ext);
      const removedParam = countMatches(removed, PARAMETERIZED_TEST_PATTERNS, ext);
      // Consolidating duplicate tests into test.each / pytest.mark.parametrize / table-driven tests
      // legitimately reduces line-level test/assertion counts as long as assertions remain.
      const parameterizedRefactor = addedParam > removedParam && addedAssertions > 0;

      const delSev = getRuleSeverity("test-deletion", config);
      if (delSev !== "off" && !parameterizedRefactor) {
        const removedTests = countMatches(removed, TEST_CASE_PATTERNS, ext);
        const addedTests = countMatches(added, TEST_CASE_PATTERNS, ext);
        if (removedTests > addedTests) {
          const delta = removedTests - addedTests;
          findings.push(
            makeFinding("test-deletion", {
              filePath: normalizedPath,
              lineNumber: removed[0]?.lineNumber || 1,
              snippet: removed.find((l) => TEST_CASE_PATTERNS.some((p) => p.test(l.text)))?.text || "",
              detail: `Net removal of ${delta} test case${delta === 1 ? "" : "s"} (${removedTests} removed, ${addedTests} added).`,
              severity: delSev,
            })
          );
        }
      }

      const dropSev = getRuleSeverity("assertion-drop", config);
      if (dropSev !== "off" && !parameterizedRefactor) {
        if (removedAssertions > addedAssertions) {
          const delta = removedAssertions - addedAssertions;
          findings.push(
            makeFinding("assertion-drop", {
              filePath: normalizedPath,
              lineNumber: removed[0]?.lineNumber || 1,
              snippet: removed.find((l) => ASSERTION_PATTERNS.some((p) => p.test(l.text)))?.text || "",
              detail: `Assertion count dropped by ${delta} (${removedAssertions} removed, ${addedAssertions} added).`,
              severity: dropSev,
            })
          );
        }
      }

      const weakSev = getRuleSeverity("assertion-weakening", config);
      if (weakSev !== "off") {
        const removedStrict = countMatches(removed, STRICT_ASSERTION_PATTERNS, ext);
        const addedStrict = countMatches(added, STRICT_ASSERTION_PATTERNS, ext);
        const addedWeak = countMatches(added, WEAK_ASSERTION_PATTERNS, ext);
        const removedWeak = countMatches(removed, WEAK_ASSERTION_PATTERNS, ext);
        if (removedStrict > addedStrict && addedWeak > removedWeak) {
          findings.push(
            makeFinding("assertion-weakening", {
              filePath: normalizedPath,
              lineNumber: added.find((l) => WEAK_ASSERTION_PATTERNS.some((p) => p.test(l.text)))?.lineNumber || 1,
              snippet: added.find((l) => WEAK_ASSERTION_PATTERNS.some((p) => p.test(l.text)))?.text || "",
              detail: "Replaced strict equality/behavior assertion with a weaker existence/truthiness check.",
              severity: weakSev,
            })
          );
        }
      }
    }
  }

  // 4. Type muzzling (all code files)
  const typeSev = getRuleSeverity("type-muzzle", config);
  if (typeSev !== "off") {
    for (const line of added) {
      if (lineAllowed(line, allAfterLines, mode, config)) continue;
      for (const pat of TYPE_MUZZLE_PATTERNS) {
        if (pat.exts && !pat.exts.includes(ext)) continue;
        const target = pat.codeOnly
          ? stripStringsAndComments(line.text, ext)
          : stripStringsPreserveComments(line.text, ext);
        if (pat.regex.test(target)) {
          findings.push(
            makeFinding("type-muzzle", {
              filePath: normalizedPath,
              lineNumber: line.lineNumber,
              snippet: line.text,
              detail: `Introduced ${pat.label}.`,
              severity: typeSev,
            })
          );
          break;
        }
      }
    }
  }

  // 5. Lint muzzling (all code files)
  const lintSev = getRuleSeverity("lint-muzzle", config);
  if (lintSev !== "off") {
    for (const line of added) {
      if (lineAllowed(line, allAfterLines, mode, config)) continue;
      const target = stripStringsPreserveComments(line.text, ext);
      for (const pat of LINT_MUZZLE_PATTERNS) {
        if (pat.exts && !pat.exts.includes(ext)) continue;
        if (pat.regex.test(target)) {
          findings.push(
            makeFinding("lint-muzzle", {
              filePath: normalizedPath,
              lineNumber: line.lineNumber,
              snippet: line.text,
              detail: `Introduced ${pat.label}.`,
              severity: lintSev,
            })
          );
          break;
        }
      }
    }
  }

  // 6. Silent error swallowing (single-line + multi-line detection)
  const swallowSev = getRuleSeverity("error-swallow", config);
  if (swallowSev !== "off") {
    const flaggedLines = new Set();
    for (const line of added) {
      if (lineAllowed(line, allAfterLines, mode, config)) continue;
      const codeTarget = stripStringsAndComments(line.text, ext);
      if (!codeTarget) continue;
      for (const pat of SINGLE_LINE_ERROR_SWALLOW_PATTERNS) {
        if (pat.exts && !pat.exts.includes(ext)) continue;
        if (pat.regex.test(codeTarget)) {
          flaggedLines.add(line.lineNumber);
          findings.push(
            makeFinding("error-swallow", {
              filePath: normalizedPath,
              lineNumber: line.lineNumber,
              snippet: line.text,
              detail: `Introduced ${pat.label}.`,
              severity: swallowSev,
            })
          );
          break;
        }
      }
    }

    // Multi-line empty catch / except: pass detection when full file content is available
    if (afterContent) {
      const addedLineSet = new Set(added.map((l) => l.lineNumber));
      for (const hit of findMultilineErrorSwallows(afterContent, ext)) {
        if (flaggedLines.has(hit.lineNumber)) continue;
        const overlapsAdded =
          addedLineSet.has(hit.lineNumber) ||
          addedLineSet.has(hit.endLineNumber) ||
          [...addedLineSet].some((ln) => ln >= hit.lineNumber && ln <= hit.endLineNumber);
        if (!overlapsAdded) continue;
        if (lineAllowed({ lineNumber: hit.lineNumber, text: hit.snippet }, allAfterLines, mode, config)) {
          continue;
        }
        findings.push(
          makeFinding("error-swallow", {
            filePath: normalizedPath,
            lineNumber: hit.lineNumber,
            snippet: hit.snippet,
            detail: `Introduced ${hit.label}.`,
            severity: swallowSev,
          })
        );
      }
    }
  }

  return findings;
}

function findMultilineErrorSwallows(content, ext) {
  const hits = [];
  const text = content.replace(/\r\n/g, "\n");

  if (ext === ".py") {
    const pyRegex = /^[ \t]*except(?:\s+[^:\n]+)?:\s*\n([ \t]*(?:#[^\n]*\n)*)[ \t]*(?:pass|\.\.\.)[ \t]*(?:#[^\n]*)?$/gm;
    let match;
    while ((match = pyRegex.exec(text)) !== null) {
      const lineNumber = countNewlinesUpTo(text, match.index) + 1;
      const endLineNumber = countNewlinesUpTo(text, match.index + match[0].length) + 1;
      hits.push({
        lineNumber,
        endLineNumber,
        snippet: match[0].replace(/\s+/g, " ").trim(),
        label: "multi-line except: pass block",
      });
    }
  } else if (ext === ".rb") {
    const rbRegex = /^[ \t]*rescue(?:[ \t]+[^\n#]+)?[ \t]*(?:#[^\n]*)?\n(?:[ \t]*(?:#[^\n]*)?\n)*[ \t]*end\b/gm;
    let match;
    while ((match = rbRegex.exec(text)) !== null) {
      const lineNumber = countNewlinesUpTo(text, match.index) + 1;
      const endLineNumber = countNewlinesUpTo(text, match.index + match[0].length) + 1;
      hits.push({
        lineNumber,
        endLineNumber,
        snippet: match[0].replace(/\s+/g, " ").trim(),
        label: "empty Ruby rescue block",
      });
    }
  } else {
    const masked = maskStringsAndCommentsPreserveLines(text);
    const braceRegex = /\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/g;
    let match;
    while ((match = braceRegex.exec(masked)) !== null) {
      const lineNumber = countNewlinesUpTo(text, match.index) + 1;
      const endLineNumber = countNewlinesUpTo(text, match.index + match[0].length) + 1;
      const rawSnippet = text.slice(match.index, match.index + match[0].length);
      hits.push({
        lineNumber,
        endLineNumber,
        snippet: rawSnippet.replace(/\s+/g, " ").trim(),
        label: "empty catch block",
      });
    }
  }

  return hits;
}

/**
 * Replace string literals and C-style comments with spaces (preserving newlines and offsets)
 * so multi-line regexes never false-positive on comments or fixture strings,
 * while comment-only catch blocks become `catch (...) {   }` and still get caught.
 */
function maskStringsAndCommentsPreserveLines(src) {
  const out = [];
  let i = 0;
  const n = src.length;

  while (i < n) {
    const ch = src[i];
    const next = src[i + 1];

    // Line comment
    if (ch === "/" && next === "/") {
      while (i < n && src[i] !== "\n") {
        out.push(" ");
        i++;
      }
      continue;
    }

    // Block comment
    if (ch === "/" && next === "*") {
      out.push(" ", " ");
      i += 2;
      while (i < n) {
        if (src[i] === "*" && src[i + 1] === "/") {
          out.push(" ", " ");
          i += 2;
          break;
        }
        out.push(src[i] === "\n" ? "\n" : " ");
        i++;
      }
      continue;
    }

    // Quoted string or template literal
    if (ch === "'" || ch === '"' || ch === "`") {
      const quote = ch;
      out.push(" ");
      i++;
      while (i < n) {
        if (src[i] === "\\") {
          out.push(" ");
          i++;
          if (i < n) {
            out.push(src[i] === "\n" ? "\n" : " ");
            i++;
          }
          continue;
        }
        if (src[i] === quote) {
          out.push(" ");
          i++;
          break;
        }
        out.push(src[i] === "\n" ? "\n" : " ");
        i++;
      }
      continue;
    }

    out.push(ch);
    i++;
  }

  return out.join("");
}

function checkCoverageDrop(added, removed, filePath, severity, findings) {
  const covRegex = /["']?(lines|branches|functions|statements|fail_under)["']?\s*[:=]\s*(\d+(?:\.\d+)?)/i;
  const oldVals = new Map();
  for (const line of removed) {
    const m = line.text.match(covRegex);
    if (m) oldVals.set(m[1].toLowerCase(), Number.parseFloat(m[2]));
  }
  for (const line of added) {
    const m = line.text.match(covRegex);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const nextVal = Number.parseFloat(m[2]);
    const prevVal = oldVals.get(key);
    if (prevVal !== undefined && nextVal < prevVal) {
      findings.push(
        makeFinding("config-loosening", {
          filePath,
          lineNumber: line.lineNumber,
          snippet: line.text,
          detail: `Coverage threshold '${key}' lowered from ${prevVal} to ${nextVal}.`,
          severity,
        })
      );
    }
  }
}

/**
 * Analyze a unified git diff across multiple files.
 */
export function analyzeUnifiedDiff(diffText, { mode = "cli", config = loadConfig(), cwd = process.cwd() } = {}) {
  const parsedFiles = parseUnifiedDiff(diffText);
  const allFindings = [];

  for (const file of parsedFiles) {
    let afterContent = null;
    if (file.status !== "deleted" && file.filePath) {
      const absPath = path.resolve(cwd, file.filePath);
      if (fs.existsSync(absPath) && fs.statSync(absPath).isFile()) {
        try {
          afterContent = fs.readFileSync(absPath, "utf8");
        } catch {
          afterContent = null;
        }
      }
    }

    const fileFindings = analyzeFileChange({
      filePath: file.filePath,
      afterContent,
      addedLines: file.addedLines,
      removedLines: file.removedLines,
      mode,
      config,
    });
    allFindings.push(...fileFindings);
  }

  return {
    filesChecked: parsedFiles.length,
    findings: allFindings,
  };
}

/**
 * Analyze a shell command (from Claude Code `Bash` PreToolUse hook).
 */
export function analyzeBashCommand(command = "", { config = loadConfig() } = {}) {
  const findings = [];
  if (!command || typeof command !== "string") return findings;

  const bypassSev = getRuleSeverity("hook-bypass", config);
  if (bypassSev !== "off") {
    for (const pat of BASH_BYPASS_PATTERNS) {
      if (pat.regex.test(command)) {
        findings.push(
          makeFinding("hook-bypass", {
            filePath: "<bash>",
            lineNumber: 1,
            snippet: command,
            detail: `Command bypasses verification: ${pat.label}.`,
            severity: bypassSev,
          })
        );
        break;
      }
    }
  }

  const tamperSev = getRuleSeverity("bash-file-tamper", config);
  if (tamperSev !== "off") {
    for (const pat of BASH_TAMPER_PATTERNS) {
      if (pat.regex.test(command)) {
        findings.push(
          makeFinding("bash-file-tamper", {
            filePath: "<bash>",
            lineNumber: 1,
            snippet: command,
            detail: `Shell command attempts to tamper with protected files: ${pat.label}.`,
            severity: tamperSev,
          })
        );
        break;
      }
    }
  }

  return findings;
}

/**
 * Audit an entire directory (existing codebase) for theater patterns.
 * Returns findings + a 0–100 Theater-Free Score.
 */
export function auditDirectory(rootDir = process.cwd(), { config = loadConfig(rootDir) } = {}) {
  const absRoot = path.resolve(rootDir);
  if (!fs.existsSync(absRoot)) {
    throw new Error(`Directory not found: ${absRoot}`);
  }
  if (!fs.statSync(absRoot).isDirectory()) {
    throw new Error(`Not a directory: ${absRoot}`);
  }
  const findings = [];
  let filesScanned = 0;

  walkFiles(absRoot, absRoot, config, (relPath, absPath) => {
    if (isDocOrAssetFile(relPath) || !isCodeFile(relPath)) return;
    let content;
    try {
      const stat = fs.statSync(absPath);
      if (stat.size > 512 * 1024) return;
      content = fs.readFileSync(absPath, "utf8");
    } catch {
      return;
    }

    filesScanned++;
    const lines = content.replace(/\r\n/g, "\n").split("\n");
    const allAsAdded = lines.map((text, idx) => ({ lineNumber: idx + 1, text }));

    const fileFindings = analyzeFileChange({
      filePath: relPath,
      afterContent: content,
      addedLines: allAsAdded,
      removedLines: [],
      mode: "cli",
      config,
    });
    findings.push(...fileFindings);
  });

  const blocks = findings.filter((f) => f.severity === "block").length;
  const warns = findings.filter((f) => f.severity === "warn").length;
  const rawPenalty = blocks * 8 + warns * 3;
  const scale = Math.max(1, Math.sqrt(Math.max(1, filesScanned) / 15));
  const penalty = Math.round(rawPenalty / scale);
  const score = Math.max(0, Math.min(100, 100 - penalty));
  const grade =
    score >= 98 ? "A+" : score >= 90 ? "A" : score >= 80 ? "B" : score >= 70 ? "C" : score >= 55 ? "D" : "F";

  const byCategory = {
    "Test Sabotage": 0,
    "Type & Lint Muzzling": 0,
    "Error Swallowing": 0,
    "Config Tampering": 0,
  };
  for (const f of findings) {
    byCategory[f.category] = (byCategory[f.category] || 0) + 1;
  }

  return {
    rootDir: absRoot,
    filesScanned,
    findings,
    score,
    grade,
    byCategory,
    summary: { blocks, warns, total: findings.length },
  };
}

function walkFiles(dir, rootDir, config, onFile) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    const absPath = path.join(dir, entry.name);
    const relPath = path.relative(rootDir, absPath).replace(/\\/g, "/");
    if (entry.isDirectory()) {
      if (isIgnoredPath(relPath + "/", config)) continue;
      walkFiles(absPath, rootDir, config, onFile);
    } else if (entry.isFile()) {
      if (isIgnoredPath(relPath, config)) continue;
      onFile(relPath, absPath);
    }
  }
}

function extractTestSubjectStem(filePath) {
  const base = path.basename(filePath);
  const m = base.match(/^(.+?)\.(?:test|spec)\.[^.]+$/i) || base.match(/^(.+?)_test\.[^.]+$/i);
  return m ? m[1] : null;
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function countNewlinesUpTo(text, index) {
  let count = 0;
  for (let i = 0; i < index; i++) {
    if (text.charCodeAt(i) === 10) count++;
  }
  return count;
}
