/**
 * Zero-dependency diff utilities:
 * 1. Line-level before/after diffing for PreToolUse Edit/Write payloads.
 * 2. Unified `git diff` parser for CLI / pre-commit / CI checks.
 */

/**
 * Compute added and removed lines between two text snapshots.
 * Uses prefix/suffix trimming + LCS for exact line attribution,
 * falling back to multiset line diff on very large edits (>2000 changed lines).
 */
export function computeLineDiff(beforeText = "", afterText = "") {
  const beforeLines = splitLines(beforeText);
  const afterLines = splitLines(afterText);

  if (beforeText === afterText) {
    return { addedLines: [], removedLines: [] };
  }

  let start = 0;
  const minLen = Math.min(beforeLines.length, afterLines.length);
  while (start < minLen && beforeLines[start] === afterLines[start]) {
    start++;
  }

  let beforeEnd = beforeLines.length - 1;
  let afterEnd = afterLines.length - 1;
  while (
    beforeEnd >= start &&
    afterEnd >= start &&
    beforeLines[beforeEnd] === afterLines[afterEnd]
  ) {
    beforeEnd--;
    afterEnd--;
  }

  const aSlice = beforeLines.slice(start, beforeEnd + 1);
  const bSlice = afterLines.slice(start, afterEnd + 1);

  if (aSlice.length === 0) {
    return {
      addedLines: bSlice.map((text, idx) => ({ lineNumber: start + idx + 1, text })),
      removedLines: [],
    };
  }
  if (bSlice.length === 0) {
    return {
      addedLines: [],
      removedLines: aSlice.map((text, idx) => ({ lineNumber: start + idx + 1, text })),
    };
  }

  // Exact LCS for normal edits (bounded memory: <= 2,000,000 cells)
  if (aSlice.length * bSlice.length <= 2_000_000) {
    return lcsDiff(aSlice, bSlice, start);
  }

  // Fast multiset fallback for huge file rewrites
  return multisetDiff(aSlice, bSlice, start);
}

function lcsDiff(a, b, offset) {
  const n = a.length;
  const m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));

  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const addedLines = [];
  const removedLines = [];
  let i = 0;
  let j = 0;

  while (i < n && j < m) {
    if (a[i] === b[j]) {
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      removedLines.push({ lineNumber: offset + i + 1, text: a[i] });
      i++;
    } else {
      addedLines.push({ lineNumber: offset + j + 1, text: b[j] });
      j++;
    }
  }

  while (i < n) {
    removedLines.push({ lineNumber: offset + i + 1, text: a[i] });
    i++;
  }
  while (j < m) {
    addedLines.push({ lineNumber: offset + j + 1, text: b[j] });
    j++;
  }

  return { addedLines, removedLines };
}

function multisetDiff(a, b, offset) {
  const aCounts = new Map();
  for (const line of a) aCounts.set(line, (aCounts.get(line) || 0) + 1);

  const bCounts = new Map();
  for (const line of b) bCounts.set(line, (bCounts.get(line) || 0) + 1);

  const removedLines = [];
  const aSeen = new Map();
  for (let i = 0; i < a.length; i++) {
    const line = a[i];
    const kept = bCounts.get(line) || 0;
    const seen = (aSeen.get(line) || 0) + 1;
    aSeen.set(line, seen);
    if (seen > kept) {
      removedLines.push({ lineNumber: offset + i + 1, text: line });
    }
  }

  const addedLines = [];
  const bSeen = new Map();
  for (let j = 0; j < b.length; j++) {
    const line = b[j];
    const kept = aCounts.get(line) || 0;
    const seen = (bSeen.get(line) || 0) + 1;
    bSeen.set(line, seen);
    if (seen > kept) {
      addedLines.push({ lineNumber: offset + j + 1, text: line });
    }
  }

  return { addedLines, removedLines };
}

/**
 * Parse a standard unified `git diff` string into per-file change objects.
 */
export function parseUnifiedDiff(diffText = "") {
  if (!diffText || !diffText.trim()) return [];

  const files = [];
  const lines = diffText.replace(/\r\n/g, "\n").split("\n");
  let current = null;
  let oldLine = 0;
  let newLine = 0;

  for (const line of lines) {
    if (line.startsWith("diff --git ")) {
      if (current) files.push(current);
      const match = line.match(/^diff --git (?:[abciow]\/)?(.+?) (?:[abciow]\/)?(.+)$/);
      current = {
        filePath: match ? unquoteGitPath(match[2]) : "",
        oldPath: match ? unquoteGitPath(match[1]) : "",
        status: "modified",
        addedLines: [],
        removedLines: [],
      };
      oldLine = 0;
      newLine = 0;
      continue;
    }

    if (!current) continue;

    if (line.startsWith("new file mode")) {
      current.status = "added";
      continue;
    }
    if (line.startsWith("deleted file mode")) {
      current.status = "deleted";
      continue;
    }
    if (line.startsWith("rename to ")) {
      current.status = "renamed";
      current.filePath = unquoteGitPath(line.slice("rename to ".length).trim());
      continue;
    }
    if (line.startsWith("+++ ") && line !== "+++ /dev/null") {
      const raw = line.slice(4).trim();
      const stripped = raw.replace(/^[abciow]\//, "");
      current.filePath = unquoteGitPath(stripped);
      continue;
    }
    if (line.startsWith("--- ") || line.startsWith("+++ ")) {
      continue;
    }

    const hunkMatch = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunkMatch) {
      oldLine = Number.parseInt(hunkMatch[1], 10);
      newLine = Number.parseInt(hunkMatch[2], 10);
      continue;
    }

    if (line.startsWith("+") && !line.startsWith("+++")) {
      current.addedLines.push({ lineNumber: newLine, text: line.slice(1) });
      newLine++;
    } else if (line.startsWith("-") && !line.startsWith("---")) {
      current.removedLines.push({ lineNumber: oldLine, text: line.slice(1) });
      oldLine++;
    } else if (line.startsWith(" ")) {
      oldLine++;
      newLine++;
    }
  }

  if (current) files.push(current);
  return files;
}

function splitLines(text) {
  if (!text) return [];
  return text.replace(/\r\n/g, "\n").split("\n");
}

function unquoteGitPath(p) {
  if (p.startsWith('"') && p.endsWith('"')) {
    return p.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, "\\");
  }
  return p;
}
