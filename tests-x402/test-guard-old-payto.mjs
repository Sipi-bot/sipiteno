import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// Exercises only the static guard in an isolated directory. No payment scripts run.
const guard = fileURLToPath(new URL("../scripts/guard-old-payto.mjs", import.meta.url));
const root = fs.mkdtempSync(path.join(os.tmpdir(), "guard-old-payto-"));
const old = "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85";

function put(name, content) {
  const full = path.join(root, name);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
  return full;
}
function run() {
  return spawnSync(process.execPath, [guard], { cwd: root, encoding: "utf8" });
}
function check(name, content, expected) {
  const full = put(name, content);
  try {
    const result = run();
    assert.equal(result.status, expected, name + "\n" + result.stdout + result.stderr);
    if (expected === 1) assert.ok(result.stderr.includes(name), result.stderr);
  } finally {
    fs.unlinkSync(full);
  }
}

try {
  fs.copyFileSync(guard, put("scripts/guard-old-payto.mjs", ""));
  assert.equal(run().status, 0);

  for (const name of [
    "public/pay.json", "dist/index.html", "api/pay.mjs",
    "scripts/transfer.mjs", "scripts/nested/script.js", "scripts/script.ts",
    "scripts/script.py", "scripts/script.sh", "scripts/data.json",
    "root.mjs", "root.js", "root.ts", "root.py", "package.json",
    "public/payment.test.mjs", "api/fixtures/payment.json", "public/README.md",
    "scripts/sweeptest-settle-wrapper.py", "scripts/test-payment.mjs",
  ]) check(name, old.toLowerCase(), 1);

  check("scripts/upper.mjs", "0x" + old.slice(2).toUpperCase(), 1);

  for (const name of [
    "tests/example.mjs", "tests-x402/example.mjs", "docs/example.md",
    "scripts/payment.test.mjs", "scripts/payment.spec.js",
    "scripts/test_payment.py", "scripts/fixtures/payment.json",
    "scripts/__tests__/payment.mjs", "scripts/README.md",
    "README.md", "settle-batch.json", "settle-results.json", "settle-results6.json",
  ]) check(name, old, 0);

  check("scripts/current.mjs", "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2", 0);
  assert.equal(run().status, 0);
  console.log("guard-old-payto tests: passed");
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
