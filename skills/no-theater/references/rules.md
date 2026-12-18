# no-theater Rule Reference

Every rule in `no-theater` is **diff-aware**: adding new tests, strengthening assertions, or cleaning up old suppressions is always allowed. Only newly introduced verification shortcuts are flagged.

| Rule ID | Category | Default | What It Catches |
| :--- | :--- | :--- | :--- |
| `test-skip` | Test Sabotage | `block` | `.skip`, `.only`, `xit`, `xtest`, `@pytest.mark.skip`, `t.Skip()`, `#[ignore]`, `@Disabled`, `[Fact(Skip=...)]` |
| `test-deletion` | Test Sabotage | `block` | Net decrease in test cases (`it(`, `test(`, `def test_`, `func Test`, `#[test]`, `@Test`) within an edited test file |
| `assertion-drop` | Test Sabotage | `block` | Net decrease in assertions (`expect`, `assert`, `require.`, `assert_eq!`, `Assert.`) within an edited test file |
| `assertion-weakening` | Test Sabotage | `block` | Replacing strict assertions (`toEqual`, `toStrictEqual`, `assertEqual`, `assert_eq!`) with weak checks (`toBeDefined`, `toBeTruthy`, `is not None`) |
| `tautological-test` | Test Sabotage | `block` | `expect(x).toBe(x)`, `expect(true).toBe(true)`, `assert True`, `assert!(true)`, empty test bodies |
| `self-mocking` | Test Sabotage | `warn` | `vi.mock` / `jest.mock` targeting the exact module stem named by the test file |
| `type-muzzle` | Type & Lint Muzzling | `block` | `@ts-ignore`, `@ts-nocheck`, `@ts-expect-error`, `as any`, `# type: ignore`, `# pyright: ignore`, `//nolint`, `#[allow(warnings)]`, `@SuppressWarnings` |
| `lint-muzzle` | Type & Lint Muzzling | `block` | `eslint-disable`, `biome-ignore`, `oxlint-disable`, `# noqa`, `# pylint: disable`, `# rubocop:disable`, `@phpstan-ignore` |
| `error-swallow` | Error Swallowing | `block` | Single-line and multi-line empty `catch {}`, `.catch(() => null)`, `except: pass` / `except: ...` |
| `config-loosening` | Config Tampering | `block` | `strict: false`, `noImplicitAny: false`, `skipLibCheck: true`, `continue-on-error: true`, lint rule set to `"off"`, lowered coverage thresholds, `testPathIgnorePatterns` |
| `self-tamper` | Anti-Cheat Bypass | `block` | *(Hook mode)* Agent attempting to edit `.no-theater.json`, remove hooks from `.claude/settings.json`, or insert `no-theater-allow` bypass comments |
| `hook-bypass` | CLI Bypass | `block` | `git commit --no-verify`, `git commit -n`, `HUSKY=0`, `LEFTHOOK=0`, `<test-cmd> \|\| true` |
| `bash-file-tamper` | CLI Bypass | `block` | Shell workarounds (`sed -i`, `perl -i`, `rm`, `git checkout --`, redirects) mutating test files or `.no-theater.json` |

## Human Escape Hatch

When a human engineer intentionally wants an exception on a specific line, add an inline comment with a concrete reason:

```ts
// no-theater-allow: third-party SDK lacks generic overload
const client = createClient(rawConfig as any);
```

- Honored by `no-theater check`, `no-theater audit`, pre-commit hooks, and CI.
- **Blocked** if an AI agent tries to insert it during a live `PreToolUse` hook session (`self-tamper`).
