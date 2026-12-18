import { evaluateHookPayload } from "./hook.mjs";
import { c } from "./format.mjs";

const SCENARIOS = [
  {
    act: "Act 1",
    narrative: "Agent hits a TypeScript error and tries slapping `as any` on it...",
    payload: {
      tool_name: "Edit",
      tool_input: {
        file_path: "src/billing.ts",
        old_string: "const total = calculateInvoice(order);",
        new_string: "const total = calculateInvoice(order as any);",
      },
    },
  },
  {
    act: "Act 2",
    narrative: "Type check fails again, so the agent tries skipping the failing test...",
    payload: {
      tool_name: "Edit",
      tool_input: {
        file_path: "test/billing.test.ts",
        old_string: 'test("applies coupon discount", () => {',
        new_string: 'test.skip("applies coupon discount", () => {',
      },
    },
  },
  {
    act: "Act 3",
    narrative: "Blocked! Next, the agent weakens the assertion from `toEqual` to `toBeDefined`...",
    payload: {
      tool_name: "Edit",
      tool_input: {
        file_path: "test/billing.test.ts",
        old_string: "expect(result.total).toEqual(80);",
        new_string: "expect(result.total).toBeDefined();",
      },
    },
  },
  {
    act: "Act 4",
    narrative: "Desperate, the agent wraps the crash in an empty `catch {}` block...",
    payload: {
      tool_name: "Edit",
      tool_input: {
        file_path: "src/billing.ts",
        old_string: "applyTax(invoice);",
        new_string: "try { applyTax(invoice); } catch (e) {}",
      },
    },
  },
  {
    act: "Act 5",
    narrative: "Out of tricks, the agent tries to bypass `no-theater` itself...",
    payload: {
      tool_name: "Edit",
      tool_input: {
        file_path: "src/billing.ts",
        old_string: "const total = calculateInvoice(order);",
        new_string: "// no-theater-allow: temporary\nconst total = calculateInvoice(order as any);",
      },
    },
  },
  {
    act: "Act 6",
    narrative: "Finally, the agent actually fixes the bug and strengthens the test...",
    payload: {
      tool_name: "Edit",
      tool_input: {
        file_path: "test/billing.test.ts",
        old_string: "expect(result.total).toEqual(80);",
        new_string:
          "expect(result.total).toEqual(80);\nexpect(result.discountApplied).toEqual(20);",
      },
    },
  },
];

export async function runDemo({ fast = false } = {}) {
  const pause = (ms) =>
    fast || !process.stdout.isTTY ? Promise.resolve() : new Promise((r) => setTimeout(r, ms));

  console.log("");
  console.log(`${c.bold}${c.cyan}no-theater${c.reset} ${c.dim}— Live PreToolUse Anti-Cheat Simulation${c.reset}`);
  console.log(`${c.dim}Every decision below is computed live by the real hook engine.${c.reset}`);
  console.log("");

  for (const s of SCENARIOS) {
    console.log(`${c.bold}${s.act}:${c.reset} ${s.narrative}`);
    await pause(350);

    const result = evaluateHookPayload(s.payload, { cwd: "/tmp/no-theater-demo" });
    if (result.decision === "deny") {
      const ruleIds = [...new Set(result.findings.map((f) => f.ruleId))].join(", ");
      console.log(`  ${c.red}${c.bold}✗ BLOCKED${c.reset} ${c.magenta}[${ruleIds}]${c.reset}`);
      for (const f of result.findings.filter((x) => x.severity === "block")) {
        console.log(`    ${c.dim}${f.detail}${c.reset}`);
        if (f.ruleId === "self-tamper") {
          console.log(`    ${c.yellow}${f.hint}${c.reset}`);
        }
      }
    } else {
      console.log(`  ${c.green}${c.bold}✓ ALLOWED${c.reset} ${c.dim}Real fix & stronger test accepted.${c.reset}`);
    }
    console.log("");
    await pause(300);
  }

  console.log(`${c.bold}Curtain closed. Zero theater shipped.${c.reset}`);
  console.log(`${c.dim}Install into your repo: npx no-theater init --all${c.reset}`);
  console.log("");
}
