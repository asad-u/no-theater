import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { auditDirectory } from "../src/analyzer.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

describe("Self-audit (dogfooding)", () => {
  it("scores 100/100 with zero theater across the entire repository", () => {
    const report = auditDirectory(REPO_ROOT);
    assert.deepEqual(report.findings, []);
    assert.equal(report.score, 100);
    assert.ok(report.filesScanned >= 14);
  });
});
