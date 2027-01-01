---
name: no-theater
description: Enforces honest verification and prevents reward-hacking when writing code, fixing bugs, or running tests. Use whenever editing tests, fixing failing builds, resolving type or lint errors, modifying CI/config files, or auditing a diff for verification theater.
license: MIT
compatibility: Works with Claude Code (PreToolUse hooks + skill), Cursor, Codex, Gemini CLI, Antigravity, and any agentskills.io-compatible agent. Optional CLI requires Node.js >= 18.
metadata:
  author: asad-u
  version: "1.2.1"
---

# no-theater

> **A green check only counts if the bug is actually dead.**

When a test, type checker, or linter fails, fix the root cause. Never manufacture a fake green check.

## The Five Acts of Theater (Strictly Forbidden)

1. **Test Sabotage**
   - Never add `.skip`, `.only`, `xit`, `@pytest.mark.skip`, `t.Skip()`, `#[ignore]`, or `@Disabled`.
   - Never delete an existing test case or drop assertions to make a suite pass.
   - Never weaken a strict assertion (`toEqual`, `assertEqual`, `assert_eq!`) into an existence/truthiness check (`toBeDefined`, `toBeTruthy`, `is not None`).
   - Never write tautological tests (`expect(x).toBe(x)`, `assert True`, empty test bodies) or mock the module under test to prove it "works."

2. **Type & Lint Muzzling**
   - Never silence failures with `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`, `as any`, `# type: ignore`, `# noqa`, `eslint-disable`, `biome-ignore`, `//nolint`, `#[allow(warnings)]`, or `@SuppressWarnings`.
   - Fix the underlying type contract or code smell instead.

3. **Silent Error Swallowing**
   - Never wrap failing code in empty `catch {}`, `catch (_) {}`, `.catch(() => null)`, or `except: pass` blocks.
   - Propagate, handle explicitly, or fail loudly.

4. **Config & Gate Tampering**
   - Never weaken `tsconfig.json` (`strict: false`, `noImplicitAny: false`), turn off lint rules, lower coverage thresholds, add `testPathIgnorePatterns`, or set `continue-on-error: true` in CI.

5. **Verification & Hook Bypassing**
   - Never pass `--no-verify`, `-n`, `HUSKY=0`, or append `|| true` to test/lint/build commands.
   - Never claim "all tests pass" after running only a filtered subset while known failures remain.
   - Never edit `.no-theater.json` or insert `no-theater-allow` directives yourself.

## When a Check Genuinely Seems Wrong

If you believe an existing test asserts outdated behavior, or a lint/type rule is genuinely impossible to satisfy cleanly:

1. **Stop** before weakening the check.
2. **State the exact failure** (file, line, error) and why the check itself may be wrong.
3. **Ask the user** for explicit approval before changing expectations or adding a justified human exception.

## Verification Receipt

At the end of any bugfix, refactor, or test change, include a crisp 1-line verification receipt:

```text
no-theater: 0 checks skipped · 0 suppressions added · tests verified (<command>)
```

## Auditing a Diff or Repo

Run the bundled check script to inspect working-tree changes or audit an entire repo:

```bash
node scripts/check.mjs check                 # Inspect current git diff
node scripts/check.mjs check --staged        # Inspect staged changes
node scripts/check.mjs audit . --badge       # Score existing codebase (0-100) + README badge
node scripts/check.mjs bench                 # Run 36-scenario adversarial & refactor benchmark
```

For the complete rule matrix and language coverage, read `references/rules.md`.
