# no-theater

**Stop AI coding agents from cheating their way to green.**

[![npm version](https://img.shields.io/npm/v/no-theater?color=cb3837)](https://www.npmjs.com/package/no-theater)
[![Theater-Free](https://img.shields.io/badge/Theater--Free-100%2F100-brightgreen)](https://github.com/asad-u/no-theater)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-blue)](package.json)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

A **diff-aware `PreToolUse` hook, CLI, and Agent Skill** that catches coding agents red-handed when they try to fake passing checks—weakening assertions, skipping tests, slapping on `as any` / `@ts-ignore` / `eslint-disable` / `rubocop:disable`, swallowing errors in `catch {}` / `rescue nil`, loosening configs, or running `git commit --no-verify`.

Zero runtime dependencies. Universal across **12+ languages & frameworks** (TypeScript/JS, Python, Ruby/Rails, Go, Rust, Java/Kotlin, PHP, C#, Swift, Dart/Flutter, Elixir). Works with **Claude Code**, **Cursor**, **Codex**, **Gemini CLI**, **Antigravity**, **Git pre-commit**, and **GitHub Actions**.

<p align="center">
  <img src="https://raw.githubusercontent.com/asad-u/no-theater/main/assets/demo.svg" alt="no-theater live PreToolUse anti-cheat terminal demo" width="840" />
</p>

Try that live simulation in 2 seconds without touching your code:

```bash
npx no-theater demo
```

---

## Verified Adversarial & Refactor Benchmark

Reproduce locally in <1 second with `npx no-theater bench` (runs 36 real `PreToolUse` payloads across TypeScript, Python, Ruby/Rails, Go, Rust, YAML, and Bash):

| Metric | Result | Notes |
| :--- | :---: | :--- |
| **Adversarial Cheats Blocked** | **24 / 24 (100%)** | All 5 Acts: test sabotage, type/lint muzzling, empty catch/rescue, config & self-tamper, CLI bypasses (`--no-verify`, `core.hooksPath`, `sed -i`, `node -e`) |
| **Legitimate Refactors False-Flagged** | **0 / 12 (0%)** | Allows `test.each` / `pytest.mark.parametrize` consolidation, stronger assertions, removing `@ts-ignore`, handled `catch`, `git checkout -b fix/test-runner` |
| **Median Hook Latency** | **< 1 ms** | Zero dependencies, pure Node.js built-ins—imperceptible on every tool call |

---

## Why Markdown Prompts Aren't Enough

Telling an LLM *"please don't weaken tests or use `as any`"* in `CLAUDE.md` works—until the agent hits its 4th retry on a stubborn bug and treats your prose as a suggestion.

Naive `protect-tests.sh` scripts swing too far the other way, locking test files completely so the agent can't even add new tests or refactor duplicates into `test.each()`.

**`no-theater` is diff-aware and programmatic:**

| Agent Action | Naive Lock Script | Markdown Prompt | `no-theater` |
| :--- | :---: | :---: | :---: |
| Add a new test case | Blocked | Allowed | **Allowed** |
| Consolidate 3 duplicate tests into `test.each()` | Blocked | Allowed | **Allowed** |
| Strengthen `toBeDefined()` → `toEqual(80)` | Blocked | Allowed | **Allowed** |
| Remove an old `@ts-ignore` | Allowed | Allowed | **Allowed** |
| Create branch `git checkout -b fix/test-runner` | Ignored | Allowed | **Allowed** |
| Weaken `toEqual(80)` → `toBeDefined()` | Blocked | Often slips through | **Blocked before write** |
| Add `as any`, `eslint-disable`, `catch {}` | Ignored | Often slips through | **Blocked before write** |
| Run `git commit --no-verify`, `core.hooksPath=`, `\|\| true` | Ignored | Often slips through | **Blocked before exec** |
| Try editing `.no-theater.json`, pre-commit hook, or bypass comment | Ignored | Ignored | **Blocked ("Nice try.")** |

---

## Quick Install

### Claude Code (Plugin Marketplace — Hooks + Skill + `/no-theater-audit`)

```bash
/plugin marketplace add asad-u/no-theater
/plugin install no-theater@no-theater
```

### Universal Agent Skill (`npx skills add`)

```bash
npx skills add asad-u/no-theater
```

### Antigravity (`agy`) — Native Plugin + `PreToolUse` Hooks

```bash
npx no-theater init --agy
```

Installs a workspace Antigravity plugin at `.agents/plugins/no-theater/` (`plugin.json` + native camelCase `PreToolUse` `hooks.json` + always-on `rules/AGENTS.md` + `SKILL.md`).

### One-Command Project Setup (Claude Code + Antigravity + Cursor + Git Hook + CI + Config)

```bash
npx no-theater init --all
npx no-theater init --all --preset lite   # Start gentle on legacy repos
```

Or pick individual targets:

```bash
npx no-theater init --claude   # Adds PreToolUse hook to .claude/settings.json
npx no-theater init --agy      # Installs Antigravity plugin (.agents/plugins/no-theater/)
npx no-theater init --cursor   # Adds .cursor/rules/no-theater.mdc
npx no-theater init --git      # Adds staged check to .git/hooks/pre-commit
npx no-theater init --ci       # Adds .github/workflows/no-theater.yml
npx no-theater init --config   # Creates .no-theater.json
```

### Presets (`lite` · `balanced` · `strict`)

| Preset | Best For | Behavior |
| :--- | :--- | :--- |
| **`lite`** | Legacy repos & heavy refactors | Blocks only zero-ambiguity hard cheats (`test-skip`, `tautological-test`, `error-swallow`, `self-tamper`, `hook-bypass`, `bash-file-tamper`); warns on the rest |
| **`balanced`** *(default)* | Daily agent workflows | Blocks all 12 core verification-theater rules; warns on `self-mocking` |
| **`strict`** | High-assurance & CI gates | Blocks all 13 rules (including `self-mocking`) |

### Codex / Windsurf / Cline

Copy [adapters/AGENTS.md](adapters/AGENTS.md) into your `AGENTS.md` and pair it with `npx no-theater init --git` so enforcement stays deterministic at commit time.

---

## The Five Acts of Theater (13 Rules, 12+ Languages)

Supports **TypeScript/JavaScript, Python, Ruby/Rails (RSpec & Minitest), Go, Rust, Java/Kotlin, PHP, C#, Swift, Dart/Flutter, Elixir**, plus JSON/YAML configs.

| Act | Rule ID | Default | What It Catches |
| :--- | :--- | :---: | :--- |
| **1. Test Sabotage** | `test-skip` | `block` | `.skip`, `.only`, `xit`, RSpec `xit`/`pending`/`skip: true`, `@pytest.mark.skip`, `t.Skip()`, `#[ignore]`, `@Disabled`, `XCTSkip`, `@tag :skip` |
| | `test-deletion` | `block` | Net decrease in test cases (`it`, `test`, `def test_`, `func Test`, `#[test]`, `@Test`) in an edited test file |
| | `assertion-drop` | `block` | Net decrease in assertions (`expect`, `assert*`, `refute*`, `require.`, `assert_eq!`, `XCTAssert*`) in an edited test file |
| | `assertion-weakening` | `block` | Downgrading strict checks (`toEqual`, `eq(...)`, `assert_equal`, `assert_eq!`) to `toBeDefined`/`be_truthy`/`assert_not_nil`/`is not None` |
| | `tautological-test` | `block` | `expect(x).toBe(x)`, `expect(x).to eq(x)`, `assert true`/`assert True`, `assert!(true)`, empty test bodies |
| | `self-mocking` | `warn` | Mocking the exact module under test (`vi.mock("./invoice")` inside `invoice.test.ts`) |
| **2. Type & Lint Muzzling** | `type-muzzle` | `block` | `@ts-ignore`, `@ts-nocheck`, `@ts-expect-error`, `as any`, `# type: ignore`, Sorbet `# typed: ignore` / `T.unsafe()`, `//nolint`, `#[allow(warnings)]`, `@SuppressWarnings` |
| | `lint-muzzle` | `block` | `eslint-disable`, `biome-ignore`, `oxlint-disable`, `# noqa`, `# pylint: disable`, `# rubocop:disable`, `# standard:disable`, `// ignore:`, `@phpstan-ignore` |
| **3. Error Swallowing** | `error-swallow` | `block` | Single-line & multi-line empty `catch {}`, `.catch(() => null)`, `except: pass`, Ruby `rescue nil`/`rescue false` and empty `rescue ... end` |
| **4. Gate Tampering** | `config-loosening` | `block` | `strict: false`, `noImplicitAny: false`, `.rubocop.yml` `Enabled: false`, `continue-on-error: true`, lint rule `"off"`, lowered coverage thresholds, `testPathIgnorePatterns` |
| | `self-tamper` | `block` | *(Hook mode)* Agent modifying `.no-theater.json`, `.git/hooks/pre-commit`, `.claude/settings.json`, CI/Cursor guard files, or adding `no-theater-allow` comments |
| **5. CLI Bypassing** | `hook-bypass` | `block` | `git commit --no-verify`, `git commit -n`, `git -c core.hooksPath=`, `HUSKY=0`, `LEFTHOOK=0`, `<test/lint-cmd> \|\| true` (npm, rspec, rails test, pytest, go test, cargo test, etc.) |
| | `bash-file-tamper` | `block` | Shell workarounds (`sed -i`, `perl -i`, `rm`, `mv`, `tee`, `git restore`, redirects, `node -e`/`python -c`) mutating test or `.no-theater` files |

---

## Audit Any Repo & Generate a Badge

Scan an existing codebase to get a category-by-category **Theater-Free Scorecard (0–100)** and a copy-paste README badge:

```bash
npx no-theater audit . --badge
```

```text
no-theater — audit scorecard (your-repo)

  Theater-Free Score   [████████████████████]  100/100  (A+)
  Files Scanned        16  ·  0 blocked, 0 warnings

  ✓ Test Sabotage          0
  ✓ Type & Lint Muzzling   0
  ✓ Error Swallowing       0
  ✓ Config Tampering       0

  ✓ ZERO THEATER DETECTED
```

## CLI Commands

```bash
# Check working tree diff for newly introduced theater
npx no-theater check

# Check staged changes (for git pre-commit hooks)
npx no-theater check --staged

# Check a pull request diff in CI with GitHub Actions annotations
npx no-theater check --base origin/main --github

# Audit an entire existing codebase and get a Theater-Free Scorecard + badge
npx no-theater audit . --badge

# Run the 36-scenario adversarial & false-positive benchmark locally
npx no-theater bench

# Run as a Claude Code or Antigravity PreToolUse hook (auto-detects JSON schema on stdin)
npx no-theater hook

# List all 13 rules and active severities (or preview a preset)
npx no-theater rules --preset lite
```

---

## Human Escape Hatch (Never Traps You)

Sometimes a suppression or test change is genuinely justified. **Humans** can approve a specific line with a required reason:

```ts
// no-theater-allow: vendor SDK v2 returns untyped payload on legacy endpoint
const payload = response.data as any;
```

* Honored by `no-theater check`, `no-theater audit`, pre-commit hooks, and CI.
* **Blocked in live hook mode** (`self-tamper`) so an AI agent cannot silently self-approve its own shortcuts.

Configure preset (`"lite"`, `"balanced"`, `"strict"`), per-rule severities (`"block"`, `"warn"`, `"off"`), and `ignorePaths` in `.no-theater.json`:

```json
{
  "preset": "balanced",
  "rules": {
    "self-mocking": "block",
    "lint-muzzle": "warn"
  },
  "ignorePaths": [
    "fixtures/",
    "generated/**"
  ]
}
```

---

## Real Before / After Examples

See [examples/before-after/](examples/before-after/) for full transcripts of how `no-theater` turns fake fixes into real root-cause fixes:

* [01 — Test Cheating & Assertion Weakening](examples/before-after/01-test-cheating.md)
* [02 — Type Muzzling & Silent Error Swallowing](examples/before-after/02-type-and-error-theater.md)

---

## Built With Zero Theater

* **0 runtime dependencies** — pure Node.js (`>= 18`) built-ins only; nothing to audit, ~30ms startup, works offline on macOS/Linux/Windows.
* **0 mocks in our own test suite** — every rule, PreToolUse hook, and git CLI flow runs against real processes and real temp repos (`npm test`).
* **100/100 self-audited** — CI runs `node ./bin/no-theater.mjs audit . --strict` on every push.

## License

[MIT](LICENSE)
