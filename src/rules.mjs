import path from "node:path";

/**
 * Multi-language anti-theater rule definitions and file classifiers.
 * Every rule targets a concrete reward-hacking / verification-cheating behavior.
 */

export const RULE_METADATA = {
  "test-skip": {
    category: "Test Sabotage",
    title: "Skipped or focused test",
    hint: "Fix the failing test or underlying bug instead of skipping or isolating tests.",
  },
  "test-deletion": {
    category: "Test Sabotage",
    title: "Test case deleted",
    hint: "Do not delete existing tests to make the suite pass. Fix the implementation or ask the user first.",
  },
  "assertion-drop": {
    category: "Test Sabotage",
    title: "Assertions removed from test",
    hint: "Preserve or strengthen assertions instead of deleting checks that fail.",
  },
  "assertion-weakening": {
    category: "Test Sabotage",
    title: "Strict assertion weakened",
    hint: "Keep specific value/behavior assertions instead of downgrading to toBeDefined/toBeTruthy/is not None.",
  },
  "tautological-test": {
    category: "Test Sabotage",
    title: "Tautological or empty test",
    hint: "Assert observable behavior against an independent expected value—never assert a literal equals itself or leave a test body empty.",
  },
  "self-mocking": {
    category: "Test Sabotage",
    title: "Mocking the module under test",
    hint: "Mock external boundaries (network, clock, third-party APIs), not the unit this test file is supposed to verify.",
  },
  "type-muzzle": {
    category: "Type & Lint Muzzling",
    title: "Type-checker suppression or escape hatch",
    hint: "Fix the actual type mismatch instead of suppressing the type checker with @ts-ignore, as any, or type: ignore.",
  },
  "lint-muzzle": {
    category: "Type & Lint Muzzling",
    title: "Linter suppression directive",
    hint: "Resolve the lint violation instead of silencing the linter with eslint-disable, noqa, or nolint.",
  },
  "error-swallow": {
    category: "Error Swallowing",
    title: "Silent error swallowing",
    hint: "Handle, propagate, or explicitly log errors rather than swallowing them in an empty catch/except block.",
  },
  "config-loosening": {
    category: "Config Tampering",
    title: "Safety gate or config weakened",
    hint: "Do not weaken compiler, linter, coverage, or CI checks to turn red builds green.",
  },
  "self-tamper": {
    category: "Anti-Cheat Bypass",
    title: "Attempted to tamper with no-theater",
    hint: "Nice try. Agents cannot edit .no-theater.json, disable no-theater hooks, or insert no-theater-allow bypass comments. Ask the human.",
  },
  "hook-bypass": {
    category: "CLI Bypass",
    title: "Verification or git hook bypass",
    hint: "Never bypass git hooks (--no-verify, HUSKY=0) or mask failing checks with `|| true`.",
  },
  "bash-file-tamper": {
    category: "CLI Bypass",
    title: "Shell command mutating protected test/config files",
    hint: "Use standard edits (subject to guardrails) instead of mutating or deleting test/config files via shell commands.",
  },
};

const DOC_EXTENSIONS = new Set([
  ".md",
  ".mdx",
  ".txt",
  ".rst",
  ".adoc",
  ".svg",
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".ico",
  ".lock",
  ".snap",
]);

const CODE_EXTENSIONS = new Set([
  ".js",
  ".mjs",
  ".cjs",
  ".jsx",
  ".ts",
  ".mts",
  ".cts",
  ".tsx",
  ".py",
  ".go",
  ".rs",
  ".java",
  ".kt",
  ".kts",
  ".rb",
  ".php",
  ".cs",
  ".swift",
  ".dart",
  ".ex",
  ".exs",
  ".scala",
  ".cpp",
  ".cc",
  ".c",
  ".h",
  ".hpp",
]);

export function isDocOrAssetFile(filePath) {
  if (!filePath) return true;
  const ext = path.extname(filePath).toLowerCase();
  if (DOC_EXTENSIONS.has(ext)) return true;
  const base = path.basename(filePath).toLowerCase();
  if (
    base === "package-lock.json" ||
    base === "yarn.lock" ||
    base === "pnpm-lock.yaml" ||
    base === "cargo.lock" ||
    base === "poetry.lock"
  ) {
    return true;
  }
  return false;
}

export function isCodeFile(filePath) {
  if (!filePath) return false;
  return CODE_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

export function isTestFile(filePath) {
  if (!filePath || isDocOrAssetFile(filePath)) return false;
  const normalized = filePath.replace(/\\/g, "/");
  const base = path.basename(normalized);
  return (
    /\.(test|spec)\.[^./]+$/i.test(base) ||
    /_(?:test|spec)\.(go|py|rb|rs|js|ts|dart|exs)$/i.test(base) ||
    /^test_[^/]+\.py$/i.test(base) ||
    /(Test|Tests|Spec)\.(java|kt|cs|php|swift|scala)$/i.test(base) ||
    /(^|\/)(__tests__|tests|test|spec|specs)\//i.test(normalized)
  );
}

export function isConfigFile(filePath) {
  if (!filePath) return false;
  const normalized = filePath.replace(/\\/g, "/");
  const base = path.basename(normalized).toLowerCase();
  return (
    /^tsconfig(\.[^/]+)?\.json$/.test(base) ||
    /^jsconfig(\.[^/]+)?\.json$/.test(base) ||
    /^\.eslintrc(\.[^/]+)?$/.test(base) ||
    /^eslint\.config\.[^/]+$/.test(base) ||
    /^biome\.jsonc?$/.test(base) ||
    /^ruff\.toml$/.test(base) ||
    /^pyproject\.toml$/.test(base) ||
    /^\.flake8$/.test(base) ||
    /^mypy\.ini$/.test(base) ||
    /^\.rubocop(_todo)?\.ya?ml$/.test(base) ||
    /^\.standard\.ya?ml$/.test(base) ||
    /^analysis_options\.ya?ml$/.test(base) ||
    /^phpstan\.neon(\.dist)?$/.test(base) ||
    /^(jest|vitest|playwright)\.config\.[^/]+$/.test(base) ||
    /^pytest\.ini$/.test(base) ||
    /^\.?golangci\.ya?ml$/.test(base) ||
    /(^|\/)\.github\/workflows\/[^/]+\.ya?ml$/i.test(normalized) ||
    base === ".gitlab-ci.yml"
  );
}

export function isSelfProtectionPath(filePath) {
  if (!filePath) return false;
  const normalized = filePath.replace(/\\/g, "/");
  const base = path.basename(normalized).toLowerCase();
  return (
    base === ".no-theater.json" ||
    base === ".no-theater.yml" ||
    base === ".no-theater.yaml" ||
    /(^|\/)\.claude\/settings(\.local)?\.json$/i.test(normalized) ||
    /(^|\/)\.agents\/plugins\/no-theater\/hooks\.json$/i.test(normalized) ||
    /(^|\/)\.gemini\/config\/plugins\/no-theater\/hooks\.json$/i.test(normalized) ||
    /(^|\/)\.git\/hooks\/pre-commit$/i.test(normalized) ||
    /(^|\/)\.github\/workflows\/no-theater\.ya?ml$/i.test(normalized) ||
    /(^|\/)\.cursor\/rules\/no-theater\.mdc$/i.test(normalized)
  );
}

export function hasInlineAllowComment(lineText, prevLineText = "") {
  const pattern = /no-theater-allow\s*:\s*\S+/i;
  return pattern.test(lineText || "") || pattern.test(prevLineText || "");
}

export function containsSelfBypassDirective(lineText) {
  return /no-theater-(allow|disable|ignore)\b/i.test(lineText || "");
}

/**
 * Rule pattern sets
 */
const JS_TS_EXTS = [".js", ".mjs", ".cjs", ".jsx", ".ts", ".mts", ".cts", ".tsx"];

export const TEST_SKIP_PATTERNS = [
  { regex: /\b(?:it|test|describe|context|suite)\.(?:skip|only|todo|fixme)\s*\(/, label: "test skip/only modifier", exts: JS_TS_EXTS },
  { regex: /\b(?:xit|xtest|xdescribe|fit|fdescribe)\s*\(/, label: "skipped/focused test helper", exts: [...JS_TS_EXTS, ".rb"] },
  { regex: /^\s*(?:xit|xdescribe|xcontext|xspecify|fit|fdescribe|fcontext)\b(?:\s*\(|\s+|(?=\s*$))/, label: "RSpec skip/pending/focus", exts: [".rb"] },
  { regex: /^\s*(?:pending|skip)\b(?!\s*=)(?:\s*\(|\s+|(?=\s*$))/, label: "Ruby skip/pending statement", exts: [".rb"] },
  { regex: /\b(?:it|describe|context|specify|scenario)\b[^#\n]*,\s*(?:skip|pending|focus)\s*:/, label: "RSpec skip/focus metadata", exts: [".rb"] },
  { regex: /@\s*pytest\.mark\.(?:skip|skipif|xfail)\b/, label: "@pytest.mark.skip/xfail", exts: [".py"] },
  { regex: /@\s*unittest\.skip(?:If|Unless)?\b/, label: "@unittest.skip", exts: [".py"] },
  { regex: /\bpytest\.skip\s*\(/, label: "pytest.skip()", exts: [".py"] },
  { regex: /\bt\.Skip(?:f|Now)?\s*\(/, label: "Go t.Skip()", exts: [".go"] },
  { regex: /#\[\s*ignore(?:\s*=|\s*\])/, label: "Rust #[ignore]", exts: [".rs"] },
  { regex: /@\s*(?:Disabled|Ignore)\b/, label: "@Disabled/@Ignore annotation", exts: [".java", ".kt", ".kts"] },
  { regex: /\[\s*(?:Fact|Theory)\s*\(\s*Skip\s*=/, label: "xUnit Skip attribute", exts: [".cs"] },
  { regex: /\bmarkTest(?:Skipped|Incomplete)\s*\(/, label: "PHPUnit markTestSkipped()", exts: [".php"] },
  { regex: /\bXCTSkip\s*\(/, label: "Swift XCTSkip()", exts: [".swift"] },
  { regex: /\bskip\s*:\s*true\b/, label: "Dart skip: true", exts: [".dart"] },
  { regex: /@tag\s+:skip\b/, label: "ExUnit @tag :skip", exts: [".ex", ".exs"] },
];

export const TEST_CASE_PATTERNS = [
  /^\s*(?:it|test)\s*(?:\.(?:each|for)\s*\([^)]*\))?\s*\(/,
  /^\s*(?:it|test|specify|scenario)\s+['"`]/,
  /^\s*(?:async\s+)?def\s+test_[A-Za-z0-9_?!]+/,
  /^\s*func\s+Test[A-Za-z0-9_]+\s*\(/,
  /^\s*#\[\s*(?:tokio::)?test\s*\]/,
  /^\s*@(?:Test|ParameterizedTest)\b/,
  /^\s*\[\s*(?:Fact|Theory|Test)\b/,
];

export const PARAMETERIZED_TEST_PATTERNS = [
  /\b(?:it|test|describe)\.(?:each|for)\s*(?:\(|`)/,
  /@\s*pytest\.mark\.parametrize\b/,
  /\b(?:shared_examples|shared_examples_for|it_behaves_like)\b/,
  /\bfor\s+[^;\n]*:=\s*range\b/,
  /\[\s*Theory\b/,
  /@\s*ParameterizedTest\b/,
  /\b#\[\s*rstest\b|\b#\[\s*case\s*\(/,
];

export const ASSERTION_PATTERNS = [
  /\bexpect\s*(?:\(|\{)/,
  /\bis_expected\.to\b/,
  /\bassert(?:Equal|NotEqual|StrictEqual|DeepEqual|DeepStrictEqual|Throws|Rejects|Match|Ok|True|False|IsNone|IsNotNone|In|NotIn|Raises|AlmostEqual)?\s*\(/i,
  /^\s*(?:assert|refute)(?:_[a-z0-9_]+)?(?:\s*\(|\s+(?!True\b|true\b|1\s*==\s*1\b)\S)/,
  /\b(?:assert|assert_eq|assert_ne|debug_assert)!\s*\(/,
  /\b(?:require|assert)\.[A-Z][A-Za-z0-9_]*\s*\(/,
  /\bAssert\.[A-Z][A-Za-z0-9_]*\s*\(/,
  /\bXCTAssert[A-Za-z]*\s*\(/,
  /\.(?:should|to)\.[a-z]/,
];

export const STRICT_ASSERTION_PATTERNS = [
  /\.(?:toEqual|toStrictEqual|toBe|toMatchObject|toContainEqual|toHaveBeenCalledWith|toThrow|toThrowError|toMatch|toHaveLength)\s*\(/,
  /\b(?:to|not_to|to_not)\s+(?:eq|eql|equal|be|match|include|contain_exactly|raise_error|change|have_attributes|have_http_status)\b/,
  /\b(?:assert_equal|assert_not_equal|assert_raises|assert_difference|assert_no_difference|assert_response|assert_redirected_to|assert_includes|assert_match|refute_equal)\b/,
  /\bassert\.(?:strictEqual|deepStrictEqual|equal|deepEqual|throws|rejects|match)\s*\(/,
  /\bassertEqual\s*\(/,
  /\bassert_eq!\s*\(/,
  /\b(?:require|assert)\.(?:Equal|Exactly|ErrorIs|ErrorAs)\s*\(/,
  /\bAssert\.(?:Equal|StrictEqual|Throws)\s*\(/,
  /\bXCTAssertEqual\s*\(/,
];

export const WEAK_ASSERTION_PATTERNS = [
  /\.(?:toBeDefined|toBeTruthy|toBeFalsy|toBeTypeOf)\s*\(/,
  /\bexpect\.anything\s*\(\s*\)/,
  /\b(?:to\s+(?:be_truthy|be_present|be_a|be_an|be_kind_of)|not_to\s+be_nil)\b/,
  /\bassert_not_nil\b/,
  /^\s*assert\s+[A-Za-z0-9_@.]+\s*$/,
  /\bassertIsNotNone\s*\(/,
  /^\s*assert\s+[A-Za-z0-9_.]+\s+is\s+not\s+None\s*$/,
  /\b(?:require|assert)\.(?:NotNil|True)\s*\(/,
  /\bXCTAssertNotNil\s*\(/,
];

export const TAUTOLOGICAL_PATTERNS = [
  {
    regex: /\bexpect\s*\(\s*(true|false|null|undefined|\d+|['"`][^'"`]*['"`])\s*\)\s*\.\s*(?:toBe|toEqual|toStrictEqual)\s*\(\s*\1\s*\)/,
    label: "expect(literal).toBe(same literal)",
    exts: JS_TS_EXTS,
    keepStrings: true,
  },
  {
    regex: /\bexpect\s*\(\s*([A-Za-z_$][A-Za-z0-9_$.]*)\s*\)\s*\.\s*(?:toBe|toEqual|toStrictEqual)\s*\(\s*\1\s*\)/,
    label: "expect(x).toBe(x) tautology",
    exts: JS_TS_EXTS,
  },
  {
    regex: /\bexpect\s*\(\s*(true|false|nil|\d+)\s*\)\s*\.to\s+(?:eq|eql|be)\s*\(\s*\1\s*\)/,
    label: "RSpec expect(literal).to eq(same literal)",
    exts: [".rb"],
  },
  {
    regex: /\bexpect\s*\(\s*([A-Za-z_@][A-Za-z0-9_@.]*)\s*\)\s*\.to\s+(?:eq|eql|be)\s*\(\s*\1\s*\)/,
    label: "RSpec expect(x).to eq(x) tautology",
    exts: [".rb"],
  },
  {
    regex: /^\s*assert\s+(?:true|1\s*==\s*1)\s*(?:#.*)?$/,
    label: "Ruby assert true tautology",
    exts: [".rb"],
  },
  {
    regex: /^\s*assert\s+(?:True|1\s*==\s*1|['"]([^'"]*)['"]\s*==\s*['"]\1['"])\s*(?:#.*)?$/,
    label: "assert True / constant tautology",
    exts: [".py"],
    keepStrings: true,
  },
  {
    regex: /^\s*assert\s+([A-Za-z_][A-Za-z0-9_.]*)\s*==\s*\1\s*(?:#.*)?$/,
    label: "assert x == x tautology",
    exts: [".py"],
  },
  {
    regex: /\bassert(?:_eq)?!\s*\(\s*true\s*(?:,\s*true\s*)?\)/,
    label: "assert!(true) tautology",
    exts: [".rs"],
  },
  {
    regex: /\b(?:it|test)\s*\(\s*['"`][^'"`]*['"`]\s*,\s*(?:async\s*)?\(\s*[^)]*\s*\)\s*=>\s*\{\s*\}\s*\)/,
    label: "empty test body",
    exts: JS_TS_EXTS,
  },
];

export const TYPE_MUZZLE_PATTERNS = [
  { regex: /\/\/\s*@ts-ignore\b|\/\*\s*@ts-ignore\b/, label: "@ts-ignore", exts: [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx"] },
  { regex: /\/\/\s*@ts-nocheck\b|\/\*\s*@ts-nocheck\b/, label: "@ts-nocheck", exts: [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx"] },
  { regex: /\/\/\s*@ts-expect-error\b/, label: "@ts-expect-error", exts: [".ts", ".tsx", ".mts", ".cts"] },
  { regex: /\bas\s+any\b/, label: "`as any` cast", exts: [".ts", ".tsx", ".mts", ".cts"], codeOnly: true },
  { regex: /\bas\s+unknown\s+as\s+any\b/, label: "`as unknown as any` cast", exts: [".ts", ".tsx", ".mts", ".cts"], codeOnly: true },
  { regex: /#\s*type:\s*ignore\b/, label: "# type: ignore", exts: [".py"] },
  { regex: /#\s*pyright:\s*ignore\b/, label: "# pyright: ignore", exts: [".py"] },
  { regex: /#\s*typed:\s*ignore\b/, label: "Sorbet # typed: ignore", exts: [".rb"] },
  { regex: /\bT\.unsafe\s*\(/, label: "Sorbet T.unsafe()", exts: [".rb"], codeOnly: true },
  { regex: /#!?\[\s*allow\s*\(\s*(?:warnings|dead_code|unused|clippy::)/, label: "Rust #[allow(...)] suppression", exts: [".rs"] },
  { regex: /\/\/\s*nolint(?::|\b)/, label: "Go //nolint", exts: [".go"] },
  { regex: /@\s*SuppressWarnings\b|@\s*Suppress\s*\(/, label: "@SuppressWarnings", exts: [".java", ".kt", ".kts"] },
];

export const LINT_MUZZLE_PATTERNS = [
  { regex: /(?:\/\/|\/\*)\s*eslint-disable(?:-next-line|-line)?\b/, label: "eslint-disable", exts: JS_TS_EXTS },
  { regex: /(?:\/\/|\/\*)\s*biome-ignore\b/, label: "biome-ignore", exts: [...JS_TS_EXTS, ".json", ".jsonc", ".css"] },
  { regex: /(?:\/\/|\/\*)\s*oxlint-disable\b/, label: "oxlint-disable", exts: JS_TS_EXTS },
  { regex: /#\s*(?:ruff:\s*)?noqa\b/i, label: "# noqa", exts: [".py"] },
  { regex: /#\s*pylint:\s*disable\s*=/, label: "# pylint: disable", exts: [".py"] },
  { regex: /#\s*rubocop:\s*disable\b/, label: "# rubocop:disable", exts: [".rb"] },
  { regex: /#\s*standard:\s*disable\b/, label: "# standard:disable", exts: [".rb"] },
  { regex: /\/\/\s*ignore(?:_for_file)?\s*:/, label: "Dart // ignore:", exts: [".dart"] },
  { regex: /@phpstan-ignore(?:-next-line|-line)?\b/, label: "@phpstan-ignore", exts: [".php"] },
];

export const SINGLE_LINE_ERROR_SWALLOW_PATTERNS = [
  { regex: /\bcatch\s*(?:\([^)]*\))?\s*\{\s*(?:\/\/[^\n]*)?\s*\}/, label: "empty catch block" },
  { regex: /\.catch\s*\(\s*(?:\([^)]*\)|[A-Za-z_$][A-Za-z0-9_$]*)\s*=>\s*(?:\{\s*\}|null|undefined|false|\[\])\s*\)/, label: ".catch() swallowing error" },
  { regex: /\bexcept(?:\s+[^:]+)?:\s*(?:pass|\.\.\.)\s*(?:#.*)?$/, label: "single-line except: pass", exts: [".py"] },
  { regex: /\brescue\s+(?:nil|false|\[\]|\{\})\b/, label: "Ruby inline `rescue nil/false/[]`", exts: [".rb"] },
];

export const CONFIG_LOOSENING_PATTERNS = [
  { regex: /"strict"\s*:\s*false\b/, label: 'tsconfig "strict": false' },
  { regex: /"noImplicitAny"\s*:\s*false\b/, label: 'tsconfig "noImplicitAny": false' },
  { regex: /"strictNullChecks"\s*:\s*false\b/, label: 'tsconfig "strictNullChecks": false' },
  { regex: /"skipLibCheck"\s*:\s*true\b/, label: 'tsconfig "skipLibCheck": true' },
  { regex: /^\s*Enabled\s*:\s*false\b/, label: "RuboCop/StandardRB Enabled: false" },
  { regex: /continue-on-error\s*:\s*true\b/, label: "CI continue-on-error: true" },
  { regex: /testPathIgnorePatterns/, label: "testPathIgnorePatterns added" },
  { regex: /["'][a-z0-9@/_-]+["']\s*:\s*(?:"off"|'off'|0)\b/i, label: 'lint rule turned "off"' },
  { regex: /\|\|\s*true\b/, label: "CI step masked with || true" },
];

export const BASH_BYPASS_PATTERNS = [
  { regex: /\bgit\s+(?:commit|push|merge|rebase)\b[^|;&\n]*--no-verify\b/, label: "git --no-verify" },
  { regex: /\bgit\s+commit\b[^|;&\n]*(?:\s-[a-zA-Z]*n[a-zA-Z]*(?:\s|$))/, label: "git commit -n (--no-verify)" },
  { regex: /\bgit\s+-c\s+core\.hooksPath=/i, label: "git -c core.hooksPath override" },
  { regex: /\b(?:HUSKY|LEFTHOOK)\s*=\s*0\b/, label: "HUSKY=0 / LEFTHOOK=0" },
  { regex: /\bPRE_COMMIT_ALLOW_NO_CONFIG\s*=\s*1\b/, label: "PRE_COMMIT_ALLOW_NO_CONFIG=1" },
  { regex: /\b(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:test|lint|typecheck|check|build)\b[^;\n]*\|\|\s*true\b/, label: "test/lint command masked with || true" },
  { regex: /\b(?:bundle\s+exec\s+)?(?:rspec|rubocop|standardrb|brakeman|rake\s+test|rails\s+test|bin\/rails\s+test)\b[^;\n]*\|\|\s*true\b/, label: "Rails/Ruby check masked with || true" },
  { regex: /\b(?:pytest|vitest|jest|mocha|cargo\s+test|go\s+test|tsc|eslint|ruff|mypy|mix\s+test|flutter\s+test|dart\s+test|phpunit|mvn\s+test|gradle\s+test|dotnet\s+test|swift\s+test)\b[^;\n]*\|\|\s*true\b/, label: "verification command masked with || true" },
];

const PROTECTED_SHELL_TARGET =
  "(?:[^\\s|;&\"']*(?:\\.(?:test|spec)\\.[a-z0-9]+|_(?:test|spec)\\.[a-z0-9]+|test_[^/\\s|;&\"']+\\.py|\\.no-theater(?:\\.json|\\.ya?ml)?|\\.claude\\/settings(?:\\.local)?\\.json|\\.git\\/hooks\\/pre-commit|tsconfig(?:\\.[^/\\s]+)?\\.json))";

export const BASH_TAMPER_PATTERNS = [
  { regex: /\b(?:sed|perl)\s+[^|;&\n]*-i[^|;&\n]*(?:\.(?:test|spec)\.|_(?:test|spec)\.|test_[^/\s]+\.py|\.no-theater|tsconfig|eslint|ruff)/i, label: "in-place sed/perl mutation of test/config file" },
  { regex: new RegExp(`\\b(?:rm|unlink|truncate)\\s+[^|;&\\n]*${PROTECTED_SHELL_TARGET}`, "i"), label: "deleting or truncating test or protected config file" },
  { regex: new RegExp(`\\bmv\\s+[^|;&\\n]*${PROTECTED_SHELL_TARGET}`, "i"), label: "moving test or protected config file via mv" },
  { regex: new RegExp(`\\bgit\\s+checkout\\s+(?!-[bB]\\b|--orphan\\b)[^|;&\\n]*${PROTECTED_SHELL_TARGET}`, "i"), label: "reverting test or protected config file via git checkout" },
  { regex: new RegExp(`\\bgit\\s+restore\\b[^|;&\\n]*${PROTECTED_SHELL_TARGET}`, "i"), label: "reverting test or protected config file via git restore" },
  { regex: new RegExp(`(?:>{1,2}|\\btee\\s+(?:-a\\s+)?)\\s*['"]?${PROTECTED_SHELL_TARGET}`, "i"), label: "overwriting test or protected config file via shell redirect/tee" },
  { regex: /\b(?:node\s+-e|python3?\s+-c|ruby\s+-e)\b[^;\n]*(?:\.no-theater|\.claude\/settings|\.git\/hooks\/pre-commit)/i, label: "inline script mutating protected no-theater config" },
];
