---
description: Audit the current diff or repository for AI verification theater (skipped/weakened tests, type/lint muzzling, silent error swallowing, config tampering).
---

Run a strict anti-theater audit on the workspace:

1. Check the current diff with `npx --yes no-theater check` (or `node "${CLAUDE_PLUGIN_ROOT}/bin/no-theater.mjs" check` if installed as a plugin).
2. If the working tree is clean, run `audit` on the repository (`audit .`) to report existing verification theater and compute the Theater-Free Score.
3. For every finding reported:
   - Quote the exact `file:line` and rule ID.
   - Explain the underlying bug or missing guarantee being hidden.
   - Propose (or implement, if asked) the real root-cause fix—never a suppression, skip, or weaker assertion.
