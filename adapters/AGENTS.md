## Verification Integrity (`no-theater`)

Never manufacture a green check by weakening verification:

1. **No test sabotage:** Never skip tests (`.skip`, `.only`, `@pytest.mark.skip`, `t.Skip()`, `#[ignore]`), delete tests, drop assertions, weaken strict assertions (`toEqual` -> `toBeDefined`/`toBeTruthy`), write tautological assertions (`expect(x).toBe(x)`), or mock the unit under test.
2. **No type or lint muzzling:** Never add `@ts-ignore`, `@ts-expect-error`, `as any`, `# type: ignore`, `# noqa`, `eslint-disable`, `biome-ignore`, `//nolint`, or `#[allow(warnings)]`.
3. **No error swallowing:** Never silence exceptions with empty `catch {}`, `.catch(() => null)`, or `except: pass`.
4. **No gate tampering:** Never loosen `tsconfig.json`, lint/coverage thresholds, CI `continue-on-error`, or run `--no-verify` / `|| true`.
5. If a test or check genuinely looks outdated, stop, explain why, and ask the human before changing it.
