/**
 * Crisp zero-dependency terminal, JSON, and GitHub Actions formatters.
 */

const useColor =
  !process.env.NO_COLOR &&
  (process.env.FORCE_COLOR === "1" || Boolean(process.stdout.isTTY));

export const c = {
  reset: useColor ? "\x1b[0m" : "",
  bold: useColor ? "\x1b[1m" : "",
  dim: useColor ? "\x1b[2m" : "",
  red: useColor ? "\x1b[31m" : "",
  green: useColor ? "\x1b[32m" : "",
  yellow: useColor ? "\x1b[33m" : "",
  cyan: useColor ? "\x1b[36m" : "",
  magenta: useColor ? "\x1b[35m" : "",
  bgRed: useColor ? "\x1b[41m\x1b[97m" : "",
  bgGreen: useColor ? "\x1b[42m\x1b[30m" : "",
  bgYellow: useColor ? "\x1b[43m\x1b[30m" : "",
};

export function formatFindingsText(findings, { title = "no-theater check", filesChecked = 0, score = null } = {}) {
  const blocks = findings.filter((f) => f.severity === "block");
  const warns = findings.filter((f) => f.severity === "warn");
  const lines = [];

  lines.push("");
  lines.push(`${c.bold}${c.cyan}no-theater${c.reset} ${c.dim}— ${title}${c.reset}`);

  if (findings.length === 0) {
    lines.push(
      `${c.green}${c.bold}✓ CLEAN${c.reset} ${c.dim}(${filesChecked} file${filesChecked === 1 ? "" : "s"} checked${score !== null ? `, score: ${score}/100` : ""})${c.reset}`
    );
    lines.push("");
    return lines.join("\n");
  }

  lines.push("");
  for (const f of findings) {
    const badge =
      f.severity === "block"
        ? `${c.red}${c.bold}BLOCK${c.reset}`
        : `${c.yellow}${c.bold}WARN ${c.reset}`;
    const loc = f.lineNumber ? `${f.filePath}:${f.lineNumber}` : f.filePath;
    lines.push(`  ${badge}  ${c.bold}${loc}${c.reset}  ${c.magenta}[${f.ruleId}]${c.reset}`);
    lines.push(`         ${f.detail}`);
    if (f.snippet) {
      lines.push(`         ${c.dim}> ${f.snippet}${c.reset}`);
    }
    if (f.hint) {
      lines.push(`         ${c.cyan}Fix:${c.reset} ${c.dim}${f.hint}${c.reset}`);
    }
    lines.push("");
  }

  const statusBadge =
    blocks.length > 0
      ? `${c.red}${c.bold}✗ FAILED${c.reset}`
      : `${c.yellow}${c.bold}! PASSED WITH WARNINGS${c.reset}`;

  const scorePart = score !== null ? ` · Theater-Free Score: ${formatScore(score)}` : "";
  lines.push(
    `${statusBadge}  ${blocks.length} blocked, ${warns.length} warning${warns.length === 1 ? "" : "s"} (${filesChecked} file${filesChecked === 1 ? "" : "s"} checked)${scorePart}`
  );
  lines.push("");
  return lines.join("\n");
}

function formatScore(score) {
  const color = score >= 90 ? c.green : score >= 70 ? c.yellow : c.red;
  return `${color}${c.bold}${score}/100${c.reset}`;
}

export function formatBadgeMarkdown(score) {
  const color =
    score >= 95 ? "brightgreen" : score >= 85 ? "green" : score >= 70 ? "yellow" : score >= 50 ? "orange" : "red";
  return `[![Theater-Free](https://img.shields.io/badge/Theater--Free-${score}%2F100-${color})](https://github.com/asad-u/no-theater)`;
}

export function formatAuditScorecard(report, { name = "repo", showBadge = false } = {}) {
  const { score, grade, filesScanned, findings, byCategory = {}, summary } = report;
  const color = score >= 90 ? c.green : score >= 70 ? c.yellow : c.red;
  const filled = Math.round(score / 5);
  const bar = `${color}${"█".repeat(filled)}${c.dim}${"░".repeat(20 - filled)}${c.reset}`;
  const lines = [];

  lines.push("");
  lines.push(`${c.bold}${c.cyan}no-theater${c.reset} ${c.dim}— audit scorecard (${name})${c.reset}`);
  lines.push("");
  lines.push(`  Theater-Free Score   [${bar}]  ${color}${c.bold}${score}/100${c.reset}  ${c.bold}(${grade})${c.reset}`);
  lines.push(
    `  Files Scanned        ${c.bold}${filesScanned}${c.reset}  ${c.dim}·${c.reset}  ${summary.blocks} blocked, ${summary.warns} warning${summary.warns === 1 ? "" : "s"}`
  );
  lines.push("");

  const categories = [
    ["Test Sabotage", byCategory["Test Sabotage"] || 0],
    ["Type & Lint Muzzling", byCategory["Type & Lint Muzzling"] || 0],
    ["Error Swallowing", byCategory["Error Swallowing"] || 0],
    ["Config Tampering", byCategory["Config Tampering"] || 0],
  ];
  for (const [label, count] of categories) {
    const icon = count === 0 ? `${c.green}✓${c.reset}` : `${c.red}✗${c.reset}`;
    const countStr = count === 0 ? `${c.dim}0${c.reset}` : `${c.red}${c.bold}${count}${c.reset}`;
    lines.push(`  ${icon} ${label.padEnd(22)} ${countStr}`);
  }

  if (findings.length > 0) {
    lines.push("");
    for (const f of findings) {
      const badge =
        f.severity === "block"
          ? `${c.red}${c.bold}BLOCK${c.reset}`
          : `${c.yellow}${c.bold}WARN ${c.reset}`;
      const loc = f.lineNumber ? `${f.filePath}:${f.lineNumber}` : f.filePath;
      lines.push(`  ${badge}  ${c.bold}${loc}${c.reset}  ${c.magenta}[${f.ruleId}]${c.reset}`);
      lines.push(`         ${f.detail}`);
      if (f.snippet) {
        lines.push(`         ${c.dim}> ${f.snippet}${c.reset}`);
      }
      if (f.hint) {
        lines.push(`         ${c.cyan}Fix:${c.reset} ${c.dim}${f.hint}${c.reset}`);
      }
      lines.push("");
    }
  } else {
    lines.push("");
    lines.push(`  ${c.green}${c.bold}✓ ZERO THEATER DETECTED${c.reset}`);
  }

  if (showBadge) {
    lines.push("");
    lines.push(`  ${c.dim}README Badge:${c.reset}`);
    lines.push(`  ${formatBadgeMarkdown(score)}`);
  }

  lines.push("");
  return lines.join("\n");
}

export function formatFindingsGitHub(findings) {
  return findings
    .map((f) => {
      const level = f.severity === "block" ? "error" : "warning";
      const file = f.filePath ? `file=${f.filePath}` : "";
      const line = f.lineNumber ? `,line=${f.lineNumber}` : "";
      const title = `,title=no-theater (${f.ruleId})`;
      return `::${level} ${file}${line}${title}::${f.detail} ${f.hint}`;
    })
    .join("\n");
}
