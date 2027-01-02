import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

// Exercises only the static guard in an isolated directory. No payment scripts run.
const guard = fileURLToPath(new URL("../scripts/guard-old-payto.mjs", import.meta.url));
const root = fs.mkdtempSync(path.join(os.tmpdir(), "guard-old-payto-"));
// The retired payTo is parsed from the guard script itself - the guard is the
// single place that names the address it must flag. (A previous edit replaced
// this constant with the current payTo 0xD9F5...d6c343cD83e1B35D5ae4039A1213cB9c3ef2,
// which made every expectation below impossible: the guard correctly ignores
// the current wallet.)
const guardSource = fs.readFileSync(guard, "utf8");
const retiredMatch = guardSource.match(/const OLD = "([0-9a-fA-F]{40})"/);
if (!retiredMatch) throw new Error("could not parse retired payTo from guard-old-payto.mjs");
const old = "0x" + retiredMatch[1];
assert.equal(old.toLowerCase(), "0xe30f9cf88d8aa89b7265685318a7ab085d8e4b85", "guard must target the retired wallet");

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

  // Narrow exception: the exact RETIRED_PAYTO constant line in
  // scripts/paid-call-proof.mjs is ignored once; nothing else is.
  const exemptLine = 'const RETIRED_PAYTO = "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85";';
  check("scripts/paid-call-proof.mjs", exemptLine, 0);
  check("scripts/paid-call-proof.mjs", exemptLine + " " + old, 1);
  check("scripts/paid-call-proof.mjs", exemptLine + "\n" + exemptLine, 1);
  check("scripts/paid-call-proof.mjs", old, 1);
  check("scripts/paid-call-proof.mjs", "const R2 = \"0x" + old.slice(2) + "\";", 1);

  // Only exact paths are exempt. Test-like and fixture-like names are scanned.
  for (const name of [
    "x.test.mjs", "x.spec.js", "test_x.py", "x_test.py",
    "scripts/payment.test.mjs", "scripts/payment.spec.js",
    "scripts/test_payment.py", "scripts/fixtures/payment.json",
    "scripts/__tests__/payment.mjs", "scripts/README.md",
    "public/pay.json", "public/payment.test.mjs", "public/fixtures/payment.json",
    "public/README.md", "public/settle-batch.json",
    "api/pay.mjs", "api/payment.test.mjs", "api/fixtures/payment.json",
    "api/tests/payment.mjs", "api/guard-old-payto.mjs",
    "dist/fixtures/payment.js", "dist/scripts/guard-old-payto.mjs",
  ]) check(name, old, 1);

  const bare = old.slice(2);
  const padded = "000000000000000000000000" + bare;
  const a = old.slice(0, 12), b = bare.slice(10, 25), c = bare.slice(25);
  const bt = String.fromCharCode(96);
  const bs = String.fromCharCode(92);
  const q3 = String.fromCharCode(34).repeat(3);
  const formats = {
    "bare": bare,
    "bare uppercase": bare.toUpperCase(),
    "ABI-padded": padded,
    "ABI calldata": "0x23b872dd" + "0".repeat(64) + padded.toUpperCase() + "0".repeat(63) + "1",
    "concatenated": "const x = '" + a + "' + '" + b + c + "';",
    "multiline concatenation": 'const x = "' + a + '" +' + "\n" + '  "' + b + '" +' + "\r\n" + "  '" + c + "';",
    "implicit newline adjacency": "x = (\n  '" + a + "'\n  '" + b + "'\n  '" + c + "'\n)",
    "Python implicit adjacency": "x = '" + a + "' '" + b + c + "'",
    "template literals": "const x = " + bt + a + bt + " + " + bt + b + c + bt + ";",
    "triple-quoted": "x = " + q3 + a + q3 + " +\n" + q3 + b + c + q3,
    "line continuation": "const x = '" + a + bs + "\n" + b + c + "';",
    "split ABI-padded": "x = '0x000000000000000000000000" + bare.slice(0, 8) + "' + '" + bare.slice(8) + "'",
  };
  for (const name of ["scripts/seeded.mjs", "seeded.mjs", "public/seeded.js", "api/seeded.mjs", "dist/seeded.js"]) {
    for (const [label, content] of Object.entries(formats)) {
      const full = put(name, content);
      try {
        const result = run();
        assert.equal(result.status, 1, label + " in " + name + "\n" + result.stdout + result.stderr);
        assert.ok(result.stderr.includes(name), label + ": " + result.stderr);
      } finally {
        fs.unlinkSync(full);
      }
    }
  }

  for (const name of [
    "tests/example.mjs", "tests-x402/example.mjs", "docs/example.md",
    "README.md", "settle-batch.json", "settle-results.json", "settle-results6.json",
  ]) check(name, old, 0);

  // chmod does not stop root from reading, so root uses an injected EACCES.
  const isRoot = typeof process.getuid === "function" && process.getuid() === 0;
  const preloadDir = fs.mkdtempSync(path.join(os.tmpdir(), "guard-old-payto-preload-"));
  try {
    const preload = path.join(preloadDir, "eacces.mjs");
    fs.writeFileSync(preload, [
      "import fs from 'node:fs';",
      "for (const method of ['readFileSync', 'readdirSync']) {",
      "  const original = fs[method];",
      "  fs[method] = function(file, ...args) {",
      "    if (String(file) === process.env.GUARD_TEST_UNREADABLE) {",
      "      const err = new Error('EACCES: permission denied'); err.code = 'EACCES'; throw err;",
      "    }",
      "    return original.call(this, file, ...args);",
      "  };",
      "}",
    ].join("\n"));

    const unreadable = [
      ["public/unreadable.json", false],
      ["api/unreadable.mjs", false],
      ["dist/unreadable.html", false],
      ["scripts/unreadable.mjs", false],
      ["unreadable.mjs", false],
      ["public/unreadable-dir", true],
      ["scripts/unreadable-dir", true],
    ];
    for (const [name, directory] of unreadable) {
      const full = directory ? path.join(root, name) : put(name, "clean");
      if (directory) fs.mkdirSync(full, { recursive: true });
      try {
        if (!isRoot) fs.chmodSync(full, 0o000);
        const args = isRoot ? ["--import", pathToFileURL(preload).href, guard] : [guard];
        const result = spawnSync(process.execPath, args, {
          cwd: root,
          encoding: "utf8",
          env: { ...process.env, GUARD_TEST_UNREADABLE: full },
        });
        assert.equal(result.status, 1, name + "\n" + result.stdout + result.stderr);
        assert.ok(result.stderr.includes("could not read"), result.stderr);
        assert.ok(result.stderr.includes(name), result.stderr);
      } finally {
        fs.chmodSync(full, directory ? 0o755 : 0o644);
        fs.rmSync(full, { recursive: true, force: true });
      }
    }
  } finally {
    fs.rmSync(preloadDir, { recursive: true, force: true });
  }

  check("scripts/current.mjs", "const x = '0xD9F5d6c343cD83e1B35' + 'D5ae4039A1213cB9c3ef2';", 0);
  assert.equal(run().status, 0);
  console.log("guard-old-payto tests: passed");
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
