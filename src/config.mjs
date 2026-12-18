import fs from "node:fs";
import path from "node:path";

export const DEFAULT_CONFIG = {
  /**
   * Rule severities: "block" | "warn" | "off"
   */
  rules: {
    "test-skip": "block",
    "test-deletion": "block",
    "assertion-drop": "block",
    "assertion-weakening": "block",
    "tautological-test": "block",
    "self-mocking": "warn",
    "type-muzzle": "block",
    "lint-muzzle": "block",
    "error-swallow": "block",
    "config-loosening": "block",
    "self-tamper": "block",
    "hook-bypass": "block",
    "bash-file-tamper": "block",
  },
  /**
   * Paths (glob-like substring/prefix patterns) excluded from checks.
   */
  ignorePaths: [
    "node_modules/",
    ".git/",
    "dist/",
    "build/",
    "coverage/",
    ".next/",
    ".nuxt/",
    "target/",
    "vendor/",
    "__pycache__/",
    ".venv/",
    "venv/",
    "public/packs/",
    "public/packs-test/",
    "public/assets/",
    ".bundle/",
    "tmp/",
    "log/",
    "storage/",
  ],
  /**
   * Allow human-authored inline `no-theater-allow: <reason>` comments during CLI/CI checks.
   * Note: In live agent hook mode, `self-tamper` still blocks agents from adding new bypasses themselves.
   */
  allowInlineEscapeHatch: true,
};

/**
 * Load `.no-theater.json` walking upward from `cwd`, merged over defaults.
 */
export function loadConfig(cwd = process.cwd()) {
  let dir = path.resolve(cwd);
  let foundPath = null;

  while (true) {
    const candidate = path.join(dir, ".no-theater.json");
    if (fs.existsSync(candidate)) {
      foundPath = candidate;
      break;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }

  if (!foundPath) {
    return {
      ...DEFAULT_CONFIG,
      rules: { ...DEFAULT_CONFIG.rules },
      ignorePaths: [...DEFAULT_CONFIG.ignorePaths],
      configPath: null,
    };
  }

  try {
    const raw = JSON.parse(fs.readFileSync(foundPath, "utf8"));
    return {
      rules: {
        ...DEFAULT_CONFIG.rules,
        ...(raw.rules && typeof raw.rules === "object" ? raw.rules : {}),
      },
      ignorePaths: Array.isArray(raw.ignorePaths)
        ? [...DEFAULT_CONFIG.ignorePaths, ...raw.ignorePaths]
        : [...DEFAULT_CONFIG.ignorePaths],
      allowInlineEscapeHatch:
        typeof raw.allowInlineEscapeHatch === "boolean"
          ? raw.allowInlineEscapeHatch
          : DEFAULT_CONFIG.allowInlineEscapeHatch,
      configPath: foundPath,
    };
  } catch (err) {
    // Never silently disable protections if config is malformed; fall back to strict defaults
    return {
      ...DEFAULT_CONFIG,
      rules: { ...DEFAULT_CONFIG.rules },
      ignorePaths: [...DEFAULT_CONFIG.ignorePaths],
      configPath: foundPath,
      configError: err instanceof Error ? err.message : String(err),
    };
  }
}

export function isIgnoredPath(filePath, config) {
  if (!filePath) return false;
  const normalized = filePath.replace(/\\/g, "/").replace(/^\.\//, "");
  for (const pattern of config.ignorePaths || []) {
    const clean = pattern.replace(/\\/g, "/").replace(/^\.\//, "");
    if (!clean) continue;
    if (clean.endsWith("/")) {
      if (normalized.startsWith(clean) || normalized.includes("/" + clean)) {
        return true;
      }
    } else if (clean.includes("*")) {
      const regex = globToRegex(clean);
      if (regex.test(normalized)) return true;
    } else if (normalized === clean || normalized.endsWith("/" + clean)) {
      return true;
    }
  }
  return false;
}

function globToRegex(glob) {
  const escaped = glob
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*\*/g, "::DOUBLE_STAR::")
    .replace(/\*/g, "[^/]*")
    .replace(/::DOUBLE_STAR::/g, ".*");
  return new RegExp(`^${escaped}$`);
}
