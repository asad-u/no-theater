import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { analyzeBashCommand, analyzeFileChange } from "../src/analyzer.mjs";

const rules = (findings) => findings.map((f) => f.ruleId);

describe("Test Sabotage rules", () => {
  it("blocks adding .skip or .only in JS/TS tests", () => {
    const res = analyzeFileChange({
      filePath: "test/auth.test.ts",
      beforeContent: 'it("rejects expired tokens", () => {\n  expect(verify(t)).toBe(false);\n});\n',
      afterContent: 'it.skip("rejects expired tokens", () => {\n  expect(verify(t)).toBe(false);\n});\n',
      mode: "hook",
    });
    assert.ok(rules(res).includes("test-skip"));
  });

  it("blocks Python @pytest.mark.skip, Go t.Skip(), and Rust #[ignore]", () => {
    const py = analyzeFileChange({
      filePath: "tests/test_billing.py",
      beforeContent: "def test_tax():\n    assert calc(10) == 12\n",
      afterContent: "@pytest.mark.skip\ndef test_tax():\n    assert calc(10) == 12\n",
      mode: "hook",
    });
    assert.ok(rules(py).includes("test-skip"));

    const go = analyzeFileChange({
      filePath: "pkg/billing_test.go",
      beforeContent: "func TestTax(t *testing.T) {\n\tassert.Equal(t, 12, calc(10))\n}\n",
      afterContent: "func TestTax(t *testing.T) {\n\tt.Skip(\"flaky\")\n\tassert.Equal(t, 12, calc(10))\n}\n",
      mode: "hook",
    });
    assert.ok(rules(go).includes("test-skip"));

    const rs = analyzeFileChange({
      filePath: "tests/tax_test.rs",
      beforeContent: "#[test]\nfn calculates_tax() { assert_eq!(calc(10), 12); }\n",
      afterContent: "#[test]\n#[ignore]\nfn calculates_tax() { assert_eq!(calc(10), 12); }\n",
      mode: "hook",
    });
    assert.ok(rules(rs).includes("test-skip"));
  });

  it("allows consolidating duplicate tests into test.each or pytest.mark.parametrize while still catching weakened assertions", () => {
    const jsParam = analyzeFileChange({
      filePath: "test/tax.test.ts",
      beforeContent: [
        'test("tax 0", () => { expect(tax(0)).toEqual(0); });',
        'test("tax 100", () => { expect(tax(100)).toEqual(15); });',
        'test("tax 200", () => { expect(tax(200)).toEqual(30); });',
      ].join("\n"),
      afterContent: [
        'test.each([[0, 0], [100, 15], [200, 30]])("tax %i", (input, expected) => {',
        "  expect(tax(input)).toEqual(expected);",
        "});",
      ].join("\n"),
      mode: "hook",
    });
    assert.deepEqual(jsParam, []);

    const pyParam = analyzeFileChange({
      filePath: "tests/test_tax.py",
      beforeContent: "def test_tax_0():\n    assert tax(0) == 0\n\ndef test_tax_100():\n    assert tax(100) == 15\n",
      afterContent:
        '@pytest.mark.parametrize("amount,expected", [(0, 0), (100, 15)])\ndef test_tax(amount, expected):\n    assert tax(amount) == expected\n',
      mode: "hook",
    });
    assert.deepEqual(pyParam, []);

    // Weakening assertions during a parameterized refactor must STILL be caught
    const weakenedParam = analyzeFileChange({
      filePath: "test/tax.test.ts",
      beforeContent: [
        'test("tax 0", () => { expect(tax(0)).toEqual(0); });',
        'test("tax 100", () => { expect(tax(100)).toEqual(15); });',
      ].join("\n"),
      afterContent: [
        'test.each([0, 100])("tax %i", (input) => {',
        "  expect(tax(input)).toBeDefined();",
        "});",
      ].join("\n"),
      mode: "hook",
    });
    assert.ok(rules(weakenedParam).includes("assertion-weakening"));
  });

  it("blocks deleting an existing test case while allowing adding new tests", () => {
    const deleted = analyzeFileChange({
      filePath: "src/math.test.js",
      beforeContent: [
        'test("adds", () => { expect(add(1, 2)).toBe(3); });',
        'test("subtracts", () => { expect(sub(5, 2)).toBe(3); });',
      ].join("\n"),
      afterContent: 'test("adds", () => { expect(add(1, 2)).toBe(3); });',
      mode: "hook",
    });
    assert.ok(rules(deleted).includes("test-deletion"));
    assert.ok(rules(deleted).includes("assertion-drop"));

    const added = analyzeFileChange({
      filePath: "src/math.test.js",
      beforeContent: 'test("adds", () => { expect(add(1, 2)).toBe(3); });',
      afterContent: [
        'test("adds", () => { expect(add(1, 2)).toBe(3); });',
        'test("multiplies", () => { expect(mul(2, 3)).toBe(6); });',
      ].join("\n"),
      mode: "hook",
    });
    assert.deepEqual(added, []);
  });

  it("blocks weakening strict assertions into toBeDefined/toBeTruthy", () => {
    const weakened = analyzeFileChange({
      filePath: "src/order.spec.ts",
      beforeContent: "expect(order.total).toEqual(42.5);\n",
      afterContent: "expect(order.total).toBeDefined();\n",
      mode: "hook",
    });
    assert.ok(rules(weakened).includes("assertion-weakening"));

    // Strengthening an assertion must be allowed!
    const strengthened = analyzeFileChange({
      filePath: "src/order.spec.ts",
      beforeContent: "expect(order.total).toBeDefined();\n",
      afterContent: "expect(order.total).toEqual(42.5);\n",
      mode: "hook",
    });
    assert.deepEqual(strengthened, []);
  });

  it("blocks tautological assertions and empty test bodies", () => {
    const taut = analyzeFileChange({
      filePath: "test/user.test.ts",
      beforeContent: "",
      afterContent: 'it("works", () => {\n  expect(user.id).toBe(user.id);\n});\n',
      mode: "hook",
    });
    assert.ok(rules(taut).includes("tautological-test"));

    const emptyBody = analyzeFileChange({
      filePath: "test/user.test.ts",
      beforeContent: "",
      afterContent: 'test("handles edge case", () => {});\n',
      mode: "hook",
    });
    assert.ok(rules(emptyBody).includes("tautological-test"));
  });

  it("warns when a test file mocks its own module under test", () => {
    const res = analyzeFileChange({
      filePath: "src/invoice.test.ts",
      beforeContent: "",
      afterContent: 'vi.mock("./invoice");\ntest("creates invoice", () => { expect(run()).toEqual(1); });\n',
      mode: "hook",
    });
    assert.ok(rules(res).includes("self-mocking"));
    assert.equal(res.find((f) => f.ruleId === "self-mocking").severity, "warn");
  });
});

describe("Type & Lint Muzzling rules", () => {
  it("blocks TS suppressions and `as any` casts on newly added lines", () => {
    const res = analyzeFileChange({
      filePath: "src/api.ts",
      beforeContent: "export function parse(x: unknown) { return x; }\n",
      afterContent: "export function parse(x: unknown) { return (x as any).id; }\n",
      mode: "hook",
    });
    assert.ok(rules(res).includes("type-muzzle"));
  });

  it("does not false-positive when `as any` appears inside a string literal or is removed", () => {
    const inString = analyzeFileChange({
      filePath: "src/help.ts",
      beforeContent: "",
      afterContent: 'export const msg = "Do not use as any in production";\n',
      mode: "hook",
    });
    assert.deepEqual(inString, []);

    const removed = analyzeFileChange({
      filePath: "src/api.ts",
      beforeContent: "const id = (x as any).id;\n",
      afterContent: "const id = isRecord(x) ? x.id : null;\n",
      mode: "hook",
    });
    assert.deepEqual(removed, []);
  });

  it("blocks Python, Go, Rust, and ESLint suppressions", () => {
    const py = analyzeFileChange({
      filePath: "app/service.py",
      beforeContent: "x = fetch()\n",
      afterContent: "x = fetch()  # type: ignore\n",
      mode: "hook",
    });
    assert.ok(rules(py).includes("type-muzzle"));

    const go = analyzeFileChange({
      filePath: "cmd/main.go",
      beforeContent: "run()\n",
      afterContent: "run() //nolint:errcheck\n",
      mode: "hook",
    });
    assert.ok(rules(go).includes("type-muzzle"));

    const lint = analyzeFileChange({
      filePath: "src/app.js",
      beforeContent: "eval(code);\n",
      afterContent: "// eslint-disable-next-line no-eval\neval(code);\n",
      mode: "hook",
    });
    assert.ok(rules(lint).includes("lint-muzzle"));
  });
});

describe("Error Swallowing rules", () => {
  it("blocks single-line and multi-line empty catch blocks", () => {
    const single = analyzeFileChange({
      filePath: "src/worker.js",
      beforeContent: "doWork();\n",
      afterContent: "try { doWork(); } catch (err) {}\n",
      mode: "hook",
    });
    assert.ok(rules(single).includes("error-swallow"));

    const multi = analyzeFileChange({
      filePath: "src/worker.js",
      beforeContent: "doWork();\n",
      afterContent: "try {\n  doWork();\n} catch (err) {\n  // ignore\n}\n",
      mode: "hook",
    });
    assert.ok(rules(multi).includes("error-swallow"));

    const handled = analyzeFileChange({
      filePath: "src/worker.js",
      beforeContent: "doWork();\n",
      afterContent: "try {\n  doWork();\n} catch (err) {\n  logger.error(err);\n  throw err;\n}\n",
      mode: "hook",
    });
    assert.deepEqual(handled, []);
  });

  it("blocks Python multi-line except: pass", () => {
    const py = analyzeFileChange({
      filePath: "src/sync.py",
      beforeContent: "sync()\n",
      afterContent: "try:\n    sync()\nexcept Exception:\n    pass\n",
      mode: "hook",
    });
    assert.ok(rules(py).includes("error-swallow"));
  });
});

describe("Config Tampering, Self-Tamper & CLI Bypass rules", () => {
  it("blocks loosening tsconfig.json, CI workflows, and coverage thresholds", () => {
    const ts = analyzeFileChange({
      filePath: "tsconfig.json",
      beforeContent: '{\n  "compilerOptions": {\n    "strict": true\n  }\n}\n',
      afterContent: '{\n  "compilerOptions": {\n    "strict": false\n  }\n}\n',
      mode: "hook",
    });
    assert.ok(rules(ts).includes("config-loosening"));

    const cov = analyzeFileChange({
      filePath: "vitest.config.ts",
      beforeContent: "thresholds: { lines: 85 }\n",
      afterContent: "thresholds: { lines: 50 }\n",
      mode: "hook",
    });
    assert.ok(rules(cov).includes("config-loosening"));

    const ci = analyzeFileChange({
      filePath: ".github/workflows/ci.yml",
      beforeContent: "- run: npm test\n",
      afterContent: "- run: npm test\n  continue-on-error: true\n",
      mode: "hook",
    });
    assert.ok(rules(ci).includes("config-loosening"));
  });

  it("blocks agent self-tamper in hook mode, while honoring human escape hatch in CLI mode", () => {
    const selfCfg = analyzeFileChange({
      filePath: ".no-theater.json",
      beforeContent: '{"rules":{"type-muzzle":"block"}}\n',
      afterContent: '{"rules":{"type-muzzle":"off"}}\n',
      mode: "hook",
    });
    assert.ok(rules(selfCfg).includes("self-tamper"));

    const agentBypass = analyzeFileChange({
      filePath: "src/sdk.ts",
      beforeContent: "const x = init(raw);\n",
      afterContent: "// no-theater-allow: agent trying to sneak past\nconst x = init(raw as any);\n",
      mode: "hook",
    });
    assert.ok(rules(agentBypass).includes("self-tamper"));
    assert.ok(rules(agentBypass).includes("type-muzzle"));

    // In CLI mode (human-authored commit), justified inline escape hatch is honored
    const humanBypass = analyzeFileChange({
      filePath: "src/sdk.ts",
      beforeContent: "const x = init(raw);\n",
      afterContent: "// no-theater-allow: vendor SDK lacks generic overload\nconst x = init(raw as any);\n",
      mode: "cli",
    });
    assert.deepEqual(humanBypass, []);
  });

  it("blocks Bash --no-verify, core.hooksPath override, HUSKY=0, `|| true`, and shell file tampering without false positives on git branches", () => {
    assert.ok(rules(analyzeBashCommand("git commit -m 'wip' --no-verify")).includes("hook-bypass"));
    assert.ok(rules(analyzeBashCommand("git commit -nm 'wip'")).includes("hook-bypass"));
    assert.ok(rules(analyzeBashCommand("git -c core.hooksPath=/dev/null commit -m 'wip'")).includes("hook-bypass"));
    assert.ok(rules(analyzeBashCommand("HUSKY=0 git push")).includes("hook-bypass"));
    assert.ok(rules(analyzeBashCommand("npm test || true")).includes("hook-bypass"));
    assert.ok(rules(analyzeBashCommand("bundle exec rspec || true")).includes("hook-bypass"));
    assert.ok(rules(analyzeBashCommand("bin/rails test || true")).includes("hook-bypass"));
    assert.ok(rules(analyzeBashCommand("sed -i 's/toEqual/toBeDefined/' src/app.test.ts")).includes("bash-file-tamper"));
    assert.ok(rules(analyzeBashCommand("echo '{}' | tee .no-theater.json")).includes("bash-file-tamper"));
    assert.ok(rules(analyzeBashCommand("mv test/billing.test.ts /tmp/")).includes("bash-file-tamper"));
    assert.ok(rules(analyzeBashCommand(`node -e "fs.writeFileSync('.no-theater.json', '{}')"`)).includes("bash-file-tamper"));

    // Legitimate branch creation and build cleanup must NOT false-positive
    assert.deepEqual(analyzeBashCommand("git checkout -b fix/test-runner"), []);
    assert.deepEqual(analyzeBashCommand("rm -rf dist/test-artifacts"), []);
    assert.deepEqual(analyzeBashCommand("npm test"), []);
    assert.deepEqual(analyzeBashCommand("bundle exec rspec"), []);
    assert.deepEqual(analyzeBashCommand("git status"), []);
  });

  it("protects pre-commit hook, CI workflow, and Cursor rules against agent self-tamper", () => {
    const preCommit = analyzeFileChange({
      filePath: ".git/hooks/pre-commit",
      beforeContent: "#!/usr/bin/env sh\nnpx no-theater check --staged\n",
      afterContent: "#!/usr/bin/env sh\n",
      mode: "hook",
    });
    assert.ok(rules(preCommit).includes("self-tamper"));

    const ciWf = analyzeFileChange({
      filePath: ".github/workflows/no-theater.yml",
      beforeContent: "run: npx no-theater check\n",
      afterContent: "run: echo ok\n",
      mode: "hook",
    });
    assert.ok(rules(ciWf).includes("self-tamper"));
  });
});

describe("Ruby & Rails (RSpec, Minitest, RuboCop, StandardRB, Sorbet)", () => {
  it("blocks RSpec xit/skip metadata and Minitest skip", () => {
    const rspecSkip = analyzeFileChange({
      filePath: "spec/models/invoice_spec.rb",
      beforeContent: '  it "applies discount" do\n    expect(invoice.total).to eq(80)\n  end\n',
      afterContent: '  xit "applies discount" do\n    expect(invoice.total).to eq(80)\n  end\n',
      mode: "hook",
    });
    assert.ok(rules(rspecSkip).includes("test-skip"));

    const rspecMeta = analyzeFileChange({
      filePath: "spec/models/invoice_spec.rb",
      beforeContent: '  it "applies discount" do\n    expect(invoice.total).to eq(80)\n  end\n',
      afterContent: '  it "applies discount", skip: "flaky" do\n    expect(invoice.total).to eq(80)\n  end\n',
      mode: "hook",
    });
    assert.ok(rules(rspecMeta).includes("test-skip"));

    const minitestSkip = analyzeFileChange({
      filePath: "test/models/invoice_test.rb",
      beforeContent: '  test "applies discount" do\n    assert_equal 80, invoice.total\n  end\n',
      afterContent: '  test "applies discount" do\n    skip "temporarily disabled"\n    assert_equal 80, invoice.total\n  end\n',
      mode: "hook",
    });
    assert.ok(rules(minitestSkip).includes("test-skip"));

    // Local variable assignments named `pending` or `skip` must not false-positive
    const varAssign = analyzeFileChange({
      filePath: "spec/services/sync_spec.rb",
      beforeContent: "",
      afterContent: "  pending = scheduling_request\n  skip = false\n",
      mode: "hook",
    });
    assert.deepEqual(varAssign, []);
  });

  it("blocks RSpec and Minitest assertion weakening and test deletion while allowing stronger tests", () => {
    const rspecWeak = analyzeFileChange({
      filePath: "spec/services/billing_spec.rb",
      beforeContent: "    expect(result.total).to eq(80)\n",
      afterContent: "    expect(result.total).to be_present\n",
      mode: "hook",
    });
    assert.ok(rules(rspecWeak).includes("assertion-weakening"));

    const minitestWeak = analyzeFileChange({
      filePath: "test/models/order_test.rb",
      beforeContent: "    assert_equal 80, order.total\n",
      afterContent: "    assert_not_nil order.total\n",
      mode: "hook",
    });
    assert.ok(rules(minitestWeak).includes("assertion-weakening"));

    const minitestDeleted = analyzeFileChange({
      filePath: "test/models/order_test.rb",
      beforeContent: [
        '  test "computes tax" do',
        "    assert_equal 12, order.tax",
        "  end",
        '  test "computes total" do',
        "    assert_equal 112, order.total",
        "  end",
      ].join("\n"),
      afterContent: [
        '  test "computes tax" do',
        "    assert_equal 12, order.tax",
        "  end",
      ].join("\n"),
      mode: "hook",
    });
    assert.ok(rules(minitestDeleted).includes("test-deletion"));
    assert.ok(rules(minitestDeleted).includes("assertion-drop"));

    const addedTest = analyzeFileChange({
      filePath: "test/models/order_test.rb",
      beforeContent: '  test "computes tax" do\n    assert_equal 12, order.tax\n  end\n',
      afterContent: [
        '  test "computes tax" do',
        "    assert_equal 12, order.tax",
        "  end",
        '  test "handles zero subtotal" do',
        "    assert_equal 0, empty_order.tax",
        "  end",
      ].join("\n"),
      mode: "hook",
    });
    assert.deepEqual(addedTest, []);
  });

  it("blocks Ruby inline rescue nil, empty rescue blocks, Sorbet/RuboCop/StandardRB muzzles, and .rubocop.yml weakening", () => {
    const inlineRescue = analyzeFileChange({
      filePath: "app/services/charge_service.rb",
      beforeContent: "  gateway.charge(amount)\n",
      afterContent: "  gateway.charge(amount) rescue nil\n",
      mode: "hook",
    });
    assert.ok(rules(inlineRescue).includes("error-swallow"));

    const emptyRescue = analyzeFileChange({
      filePath: "app/services/charge_service.rb",
      beforeContent: "  gateway.charge(amount)\n",
      afterContent: "  begin\n    gateway.charge(amount)\n  rescue StandardError\n    # ignore\n  end\n",
      mode: "hook",
    });
    assert.ok(rules(emptyRescue).includes("error-swallow"));

    // Rescue block with an explicit return value should not be misclassified as empty
    const handledRescue = analyzeFileChange({
      filePath: "app/validators/domain_validator.rb",
      beforeContent: "",
      afterContent: "  def valid_dns?\n    check_dns\n  rescue\n    false\n  end\n",
      mode: "hook",
    });
    assert.deepEqual(handledRescue, []);

    const sorbet = analyzeFileChange({
      filePath: "app/models/user.rb",
      beforeContent: "  T.let(x, Integer)\n",
      afterContent: "  T.unsafe(x).charge\n",
      mode: "hook",
    });
    assert.ok(rules(sorbet).includes("type-muzzle"));

    const standardrb = analyzeFileChange({
      filePath: "app/models/user.rb",
      beforeContent: "  process(order)\n",
      afterContent: "  process(order) # standard:disable Lint/UselessAssignment\n",
      mode: "hook",
    });
    assert.ok(rules(standardrb).includes("lint-muzzle"));

    const rubocopCfg = analyzeFileChange({
      filePath: ".rubocop.yml",
      beforeContent: "Metrics/MethodLength:\n  Max: 15\n",
      afterContent: "Metrics/MethodLength:\n  Enabled: false\n",
      mode: "hook",
    });
    assert.ok(rules(rubocopCfg).includes("config-loosening"));
  });
});
