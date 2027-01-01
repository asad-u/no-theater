import fs from "node:fs";
import path from "node:path";

export const PRESETS = {
  /**
   * Only zero-ambiguity hard cheats block; refactor-sensitive rules warn.
   * Ideal for trying no-theater on legacy or heavily refactored repos.
   */
  lite: {
    "test-skip": "block",
    "test-deletion": "warn",
    "assertion-drop": "warn",
    "assertion-weakening": "warn",
    "tautological-test": "block",
    "self-mocking": "warn",
    "type-muzzle": "warn",
    "lint-muzzle": "warn",
    "error-swallow": "block",
    "config-loosening": "warn",
    "self-tamper": "block",
    "hook-bypass": "block",
    "bash-file-tamper": "block",
  },
  /**
   * Default preset: blocks all core verification theater; warns on self-mocking.
   */
  balanced: {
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
   * Maximum enforcement: every rule (including self-mocking) blocks.
   */
  strict: {
    "test-skip": "block",
    "test-deletion": "block",
    "assertion-drop": "block",
    "assertion-weakening": "block",
    "tautological-test": "block",
    "self-mocking": "block",
    "type-muzzle": "block",
    "lint-muzzle": "block",
    "error-swallow": "block",
    "config-loosening": "block",
    "self-tamper": "block",
    "hook-bypass": "block",
    "bash-file-tamper": "block",
  },
};

export function resolvePresetRules(presetName) {
  if (!presetName) return PRESETS.balanced;
  const key = String(presetName).toLowerCase();
  return PRESETS[key] || PRESETS.balanced;
}

export const DEFAULT_CONFIG = {
  preset: "balanced",
  /**
   * Rule severities: "block" | "warn" | "off"
   */
  rules: { ...PRESETS.balanced },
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
 * Load `.no-theater.json` walking upward from `cwd`, merged over preset & defaults.
 * Optional `presetOverride` ("lite" | "balanced" | "strict") overrides the preset layer.
 */
export function loadConfig(cwd = process.cwd(), { presetOverride = null } = {}) {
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
    const activePreset = presetOverride && PRESETS[presetOverride] ? presetOverride : DEFAULT_CONFIG.preset;
    return {
      ...DEFAULT_CONFIG,
      preset: activePreset,
      rules: { ...resolvePresetRules(activePreset) },
      ignorePaths: [...DEFAULT_CONFIG.ignorePaths],
      configPath: null,
    };
  }

  try {
    const raw = JSON.parse(fs.readFileSync(foundPath, "utf8"));
    const configuredPreset =
      typeof raw.preset === "string" && PRESETS[raw.preset.toLowerCase()]
        ? raw.preset.toLowerCase()
        : DEFAULT_CONFIG.preset;
    const activePreset =
      presetOverride && PRESETS[presetOverride.toLowerCase()]
        ? presetOverride.toLowerCase()
        : configuredPreset;
    const baseRules = resolvePresetRules(activePreset);
    return {
      preset: activePreset,
      rules: {
        ...baseRules,
        ...(!presetOverride && raw.rules && typeof raw.rules === "object" ? raw.rules : {}),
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
    const activePreset = presetOverride && PRESETS[presetOverride] ? presetOverride : DEFAULT_CONFIG.preset;
    return {
      ...DEFAULT_CONFIG,
      preset: activePreset,
      rules: { ...resolvePresetRules(activePreset) },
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
