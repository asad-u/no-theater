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
