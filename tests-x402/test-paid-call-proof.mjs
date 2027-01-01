// Tests for scripts/paid-call-proof.mjs (three-check rule).
// Run: node tests-x402/test-paid-call-proof.mjs
// Uses a freshly generated throwaway key only; no real secrets.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { buildReport, BASE_USDC_DOMAIN, TRANSFER_WITH_AUTHORIZATION } from "../scripts/paid-call-proof.mjs";
import { parseJsonNoDuplicates } from "../scripts/json-strict-parse.mjs";

const NOT_PROVEN = "Not proven";
const account = privateKeyToAccount(generatePrivateKey());
const REQUEST_HASH = "sha256:" + "a1".repeat(32);
const RESPONSE_HASH = "0x" + "b2".repeat(32);
const MESSAGE = `Paid-Call Proof evidence for ${account.address} at test-run; request hash: ${REQUEST_HASH}; response hash: ${RESPONSE_HASH}`;

async function baseEvidence(overrides = {}) {
  const signature = await account.signMessage({ message: MESSAGE });
  return {
    reviewerVerdict: "PASS",
    identity: {
      wallet: account.address,
      type: "eip191",
      message: MESSAGE,
      signature,
      reviewerVerified: true,
    },
    authority: {
      grantedCapUsd: "5.00",
      amountUsd: "0.05",
      route: "https://example.test/api/quote",
      reviewerVerified: true,
    },
    call: {
      payer: account.address,
      route: "https://example.test/api/quote",
      amountUsd: "0.05",
      requestHash: REQUEST_HASH,
      responseHash: RESPONSE_HASH,
    },
    humanApproval: {
      recordReference: "approval-log#2027-01-01-acme-route-quote",
      reviewerVerified: true,
    },
    ...overrides,
  };
}

const cases = [];
const t = async (name, fn) => cases.push([name, fn]);

// Missing field -> Not proven
await t("missing identity -> Not proven", async () => {
  const e = await baseEvidence();
  delete e.identity;
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("missing authority -> Not proven", async () => {
  const e = await baseEvidence();
  delete e.authority;
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("missing human approval -> Not proven", async () => {
  const e = await baseEvidence();
  delete e.humanApproval;
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("missing wallet -> Not proven", async () => {
  const e = await baseEvidence();
  e.identity.wallet = "";
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("missing signature -> Not proven", async () => {
  const e = await baseEvidence();
  e.identity.signature = "";
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("missing approval record reference -> Not proven", async () => {
  const e = await baseEvidence();
  e.humanApproval.recordReference = "";
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("missing cap -> Not proven", async () => {
  const e = await baseEvidence();
  e.authority.grantedCapUsd = "";
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});

// Unverifiable -> Not proven
await t("wrong wallet recovers from signature -> Not proven", async () => {
  const e = await baseEvidence();
  e.identity.wallet = "0x000000000000000000000000000000000000dEaD";
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("tampered signature -> Not proven", async () => {
  const e = await baseEvidence();
  const sig = e.identity.signature;
  e.identity.signature = sig.slice(0, -2) + (sig.endsWith("a") ? "b" : "a");
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("identity reviewerVerified false -> Not proven", async () => {
  const e = await baseEvidence();
  e.identity.reviewerVerified = false;
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("identity reviewerVerified 'unknown' -> Not proven", async () => {
  const e = await baseEvidence();
  e.identity.reviewerVerified = "unknown";
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("authority reviewerVerified false -> Not proven", async () => {
  const e = await baseEvidence();
  e.authority.reviewerVerified = false;
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("approval reviewerVerified false -> Not proven", async () => {
  const e = await baseEvidence();
  e.humanApproval.reviewerVerified = false;
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("placeholder approval reference -> Not proven", async () => {
  const e = await baseEvidence();
  e.humanApproval.recordReference = "PLACEHOLDER";
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});

// Out of scope -> Not proven
await t("amount exceeds cap -> Not proven", async () => {
  const e = await baseEvidence();
  e.call.amountUsd = "9.00";
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("paid amount differs from authorized amount -> Not proven", async () => {
  const e = await baseEvidence();
  e.authority.amountUsd = "0.10";
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("route differs -> Not proven", async () => {
  const e = await baseEvidence();
  e.call.route = "https://example.test/api/other";
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});

// All present -> existing verdict preserved
await t("all three checks pass -> existing PASS preserved", async () => {
  const e = await baseEvidence();
  assert.equal((await buildReport(e)).verdict, "PASS");
});
await t("all checks pass -> FAIL preserved", async () => {
  const e = await baseEvidence({ reviewerVerdict: "FAIL" });
  assert.equal((await buildReport(e)).verdict, "FAIL");
});
await t("all checks pass -> 'unable to check' preserved", async () => {
  const e = await baseEvidence({ reviewerVerdict: "unable to check" });
  assert.equal((await buildReport(e)).verdict, "unable to check");
});
await t("missing existing verdict -> Not proven", async () => {
  const e = await baseEvidence();
  delete e.reviewerVerdict;
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});

const invalidCases = [
  ["missing authorized amount", (e) => delete e.authority.amountUsd],
  ["missing authorized route", (e) => delete e.authority.route],
  ["missing signed message", (e) => delete e.identity.message],
  ["missing recorded payer", (e) => delete e.call.payer],
  ["different recorded payer", (e) => { e.call.payer = "0x000000000000000000000000000000000000dEaD"; }],
  ["missing paid amount", (e) => delete e.call.amountUsd],
  ["missing called route", (e) => delete e.call.route],
  ["infinite cap", (e) => { e.authority.grantedCapUsd = "Infinity"; }],
  ["boolean amount", (e) => { e.authority.amountUsd = false; e.call.amountUsd = 0; }],
  ["array amount", (e) => { e.authority.amountUsd = []; e.call.amountUsd = 0; }],
  ["object approval reference", (e) => { e.humanApproval.recordReference = {}; }],
  ["unfilled approval placeholder", (e) => { e.humanApproval.recordReference = "<approval record>"; }],
  ["string approval verification", (e) => { e.humanApproval.reviewerVerified = "true"; }],
  ["unsupported signature type", (e) => { e.identity.type = "other"; }],
  ["paid amount over cap", (e) => { e.authority.grantedCapUsd = "0.01"; }],
];
for (const [name, change] of invalidCases) {
  await t(name + " -> Not proven", async () => {
    const e = await baseEvidence();
    change(e);
    const r = await buildReport(e);
    assert.equal(r.verdict, NOT_PROVEN);
    assert.ok(r.report.includes("- Verdict: **Not proven**"));
  });
}
await t("empty evidence -> Not proven", async () => {
  const template = JSON.parse(readFileSync(new URL("../docs/paid-call-proof/evidence-template.json", import.meta.url), "utf8"));
  for (const e of [null, {}, [], template]) assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});

async function typedEvidence() {
  const e = await baseEvidence();
  const authorization = {
    from: account.address,
    to: "0x000000000000000000000000000000000000bEEF",
    value: "50000",
    validAfter: "0",
    validBefore: "2000000000",
    nonce: "0x" + "11".repeat(32),
  };
  e.identity = {
    wallet: account.address,
    type: "base-usdc-eip3009",
    authorization,
    signature: await account.signTypedData({
      domain: BASE_USDC_DOMAIN,
      types: TRANSFER_WITH_AUTHORIZATION,
      primaryType: "TransferWithAuthorization",
      message: { ...authorization, value: 50000n, validAfter: 0n, validBefore: 2000000000n },
    }),
    reviewerVerified: true,
  };
  // Independent record of the call, bound to the signature.
  e.call.payTo = authorization.to;
  e.call.at = "1800000000";
  e.call.nonce = authorization.nonce;
  return e;
}

// Re-sign the (possibly mutated) EIP-3009 authorization with the correct
// paying wallet and reviewerVerified true, so a failure means the binding
// check caught the bad data, not a wrong signer.
async function resignTyped(e) {
  e.identity.reviewerVerified = true;
  const a = e.identity.authorization;
  e.identity.signature = await account.signTypedData({
    domain: BASE_USDC_DOMAIN,
    types: TRANSFER_WITH_AUTHORIZATION,
    primaryType: "TransferWithAuthorization",
    message: {
      from: a.from,
      to: a.to,
      value: BigInt(a.value),
      validAfter: BigInt(a.validAfter),
      validBefore: BigInt(a.validBefore),
      nonce: a.nonce,
    },
  });
  return e;
}

// Flip a 65-byte r||s||v signature to the high-s form (s = N - s, recovery
// parity inverted). Syntactically valid; rejected only by the low-s rule.
function highS(signature) {
  const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
  const HALF = N / 2n;
  const r = BigInt("0x" + signature.slice(2, 66));
  let s = BigInt("0x" + signature.slice(66, 130));
  const v = BigInt("0x" + signature.slice(130, 132));
  if (s <= HALF) s = N - s;
  const yParity = v >= 27n ? v - 27n : v;
  const newV = ((1n - yParity) + 27n).toString(16).padStart(2, "0");
  return "0x" + r.toString(16).padStart(64, "0") + s.toString(16).padStart(64, "0") + newV;
}
await t("Base USDC x402 payment signature -> existing verdict preserved", async () => {
  const e = await typedEvidence();
  const r = await buildReport(e);
  assert.equal(r.verdict, "PASS");
  assert.ok(r.report.includes("Call stayed inside the granted scope: yes"));
});
await t("tampered Base USDC authorization -> Not proven", async () => {
  const e = await typedEvidence();
  e.identity.authorization.value = "50001";
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});

await t("all checks pass and Not-proven section absent, citation present", async () => {
  const e = await baseEvidence();
  const r = await buildReport(e);
  assert.ok(r.report.includes("South Korea FSC AI-agent pilot"));
  assert.ok(r.report.includes("https://fsc.go.kr/eng/pr010101/88498"));
  assert.ok(!r.report.includes("Why the verdict is Not proven"));
  const template = readFileSync(new URL("../docs/paid-call-proof/report-template.md", import.meta.url), "utf8");
  assert.ok(template.toLowerCase().includes("re-read the relevant x402 catalogs live"));
});

// --- Signature-to-call binding (all signed with the correct paying wallet,
// reviewerVerified true; only the binding rule catches them) ---

const RETIRED = "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85";
const OTHER_RECIPIENT = "0x000000000000000000000000000000000000c0de";

await t("EIP-3009 different recipient -> Not proven", async () => {
  const e = await typedEvidence();
  e.identity.authorization.to = OTHER_RECIPIENT;
  await resignTyped(e);
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("EIP-3009 retired wallet as authorized recipient -> Not proven", async () => {
  const e = await typedEvidence();
  e.identity.authorization.to = RETIRED;
  await resignTyped(e);
  const r = await buildReport(e);
  assert.equal(r.verdict, NOT_PROVEN);
  assert.ok(!r.report.includes("e30f9cf88d8aa89b7265685318a7ab085d8e4b85"));
  assert.ok(!r.report.includes("e30f9cf88d8Aa89b7265685318a7ab085D8e4b85"));
});
await t("EIP-3009 retired wallet, call.payTo also retired -> Not proven", async () => {
  const e = await typedEvidence();
  e.identity.authorization.to = RETIRED;
  e.call.payTo = RETIRED;
  await resignTyped(e);
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("EIP-3009 expired (validBefore=1) -> Not proven", async () => {
  const e = await typedEvidence();
  e.identity.authorization.validBefore = "1";
  await resignTyped(e);
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("EIP-3009 not yet valid (validAfter in 2096) -> Not proven", async () => {
  const e = await typedEvidence();
  e.identity.authorization.validAfter = "3985171200"; // 2096
  e.identity.authorization.validBefore = "4000000000";
  await resignTyped(e);
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("EIP-3009 nonce reused from another call -> Not proven", async () => {
  const e = await typedEvidence();
  e.call.nonce = "0x" + "22".repeat(32);
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("EIP-191 message 'gm' -> Not proven", async () => {
  const e = await baseEvidence();
  e.identity.message = "gm";
  e.identity.signature = await account.signMessage({ message: "gm" });
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("EIP-191 message for unrelated site -> Not proven", async () => {
  const e = await baseEvidence();
  e.identity.message = "Approve login to unrelated-site.example nonce 7";
  e.identity.signature = await account.signMessage({ message: e.identity.message });
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});

// --- Missing binding fields ---
await t("missing call.requestHash -> Not proven", async () => {
  const e = await baseEvidence();
  delete e.call.requestHash;
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("missing call.responseHash -> Not proven", async () => {
  const e = await baseEvidence();
  delete e.call.responseHash;
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("trivial recorded hash value -> Not proven", async () => {
  const e = await baseEvidence();
  e.call.requestHash = "0x00";
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("hash embedded in a longer hex run does not match -> Not proven", async () => {
  const e = await baseEvidence();
  e.call.requestHash = "ff" + "a1".repeat(32);
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("missing call.payTo -> Not proven", async () => {
  const e = await typedEvidence();
  delete e.call.payTo;
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("missing call.at -> Not proven", async () => {
  const e = await typedEvidence();
  delete e.call.at;
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("invalid call.at date -> Not proven", async () => {
  const e = await typedEvidence();
  e.call.at = "not-a-date";
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("ISO 8601 without Z or offset -> Not proven", async () => {
  const e = await typedEvidence();
  e.call.at = "2027-01-01T00:00:00";
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("neither nonce nor tx hash binds the call -> Not proven", async () => {
  const e = await typedEvidence();
  delete e.call.nonce;
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});

// --- Case-insensitive recipient and valid time formats ---
await t("case-insensitive recipient match -> PASS", async () => {
  const e = await typedEvidence();
  e.call.payTo = "0x000000000000000000000000000000000000beef";
  assert.equal((await buildReport(e)).verdict, "PASS");
});
await t("ISO 8601 with Z accepted -> PASS", async () => {
  const e = await typedEvidence();
  e.call.at = "2027-01-09T07:20:00Z"; // 1800000000
  assert.equal((await buildReport(e)).verdict, "PASS");
});
await t("ISO 8601 with explicit offset accepted -> PASS", async () => {
  const e = await typedEvidence();
  e.call.at = "2027-01-09T09:20:00+02:00"; // 1800000000
  assert.equal((await buildReport(e)).verdict, "PASS");
});
await t("Unix seconds as number accepted -> PASS", async () => {
  const e = await typedEvidence();
  e.call.at = 1800000000;
  assert.equal((await buildReport(e)).verdict, "PASS");
});

// --- Strict time boundaries ---
await t("call.at equals validAfter -> Not proven", async () => {
  const e = await typedEvidence();
  e.call.at = "0";
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("call.at equals validBefore -> Not proven", async () => {
  const e = await typedEvidence();
  e.call.at = "2000000000";
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("call.at just after validBefore -> Not proven", async () => {
  const e = await typedEvidence();
  e.call.at = "2000000001";
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});

// --- Transaction-hash binding ---
await t("tx hash binding with no recorded nonce -> PASS", async () => {
  const e = await typedEvidence();
  delete e.call.nonce;
  e.call.txHash = "0x" + "ab".repeat(32);
  e.identity.txHash = "0x" + "ab".repeat(32);
  assert.equal((await buildReport(e)).verdict, "PASS");
});
await t("differing transaction hashes -> Not proven", async () => {
  const e = await typedEvidence();
  delete e.call.nonce;
  e.call.txHash = "0x" + "ab".repeat(32);
  e.identity.txHash = "0x" + "cd".repeat(32);
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("recorded nonce differs rejects even when tx hash matches -> Not proven", async () => {
  const e = await typedEvidence();
  e.call.nonce = "0x" + "22".repeat(32);
  e.call.txHash = "0x" + "ab".repeat(32);
  e.identity.txHash = "0x" + "ab".repeat(32);
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("empty optional fields count as absent -> Not proven", async () => {
  const e = await typedEvidence();
  e.call.nonce = "";
  e.call.txHash = "";
  e.identity.txHash = "";
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});

// --- High-s rejection ---
await t("EIP-191 high-s signature -> Not proven", async () => {
  const e = await baseEvidence();
  e.identity.signature = highS(e.identity.signature);
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("EIP-3009 high-s signature -> Not proven", async () => {
  const e = await typedEvidence();
  e.identity.signature = highS(e.identity.signature);
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});

// --- Reviewer verdict whitelist ---
await t("reviewerVerdict 'FSC compliant PASS' -> Not proven", async () => {
  const e = await baseEvidence();
  e.reviewerVerdict = "FSC compliant PASS";
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});

// --- Duplicate-key detecting JSON parser ---
await t("parser: duplicate top-level key rejected", () => {
  assert.throws(() => parseJsonNoDuplicates('{"reviewerVerdict":"FAIL","reviewerVerdict":"PASS"}'), /duplicate key/);
});
await t("parser: duplicate nested key rejected", () => {
  assert.throws(() => parseJsonNoDuplicates('{"identity":{"wallet":"x","wallet":"y"}}'), /duplicate key/);
});
await t("parser: escaped-equivalent keys rejected", () => {
  assert.throws(() => parseJsonNoDuplicates('{"a":1,"\\u0061":2}'), /duplicate key/);
});
await t("parser: same key in different objects allowed", () => {
  const v = parseJsonNoDuplicates('{"a":{"wallet":"x"},"b":{"wallet":"y"}}');
  assert.equal(v.a.wallet, "x");
  assert.equal(v.b.wallet, "y");
});
await t("parser: reviewerVerdict FAIL then PASS rejected", () => {
  assert.throws(
    () => parseJsonNoDuplicates('{"reviewerVerdict":"FAIL","identity":{},"reviewerVerdict":"PASS"}'),
    /duplicate key/
  );
});
await t("parser: valid JSON round-trips like JSON.parse", () => {
  const text = '{"a":[1,2.5,{"b":null,"c":[true,false,"d"]}],"e":"f\\"g"}';
  assert.deepEqual(parseJsonNoDuplicates(text), JSON.parse(text));
});
await t("CLI: duplicate keys print 'Not proven: ...' and exit 2", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pcp-cli-"));
  const file = path.join(dir, "evidence.json");
  fs.writeFileSync(file, '{"reviewerVerdict":"FAIL","reviewerVerdict":"PASS"}');
  try {
    const r = spawnSync(process.execPath, [new URL("../scripts/paid-call-proof.mjs", import.meta.url).pathname, file], { encoding: "utf8" });
    assert.equal(r.status, 2);
    assert.ok(r.stderr.includes("Not proven:"));
    assert.ok(r.stderr.includes("duplicate key"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

await t("EIP-191 bare request and response digests -> PASS", async () => {
  const e = await baseEvidence();
  e.call.requestHash = "a1".repeat(32);
  e.call.responseHash = "b2".repeat(32);
  e.identity.message = "request hash: " + e.call.requestHash + " response hash: " + e.call.responseHash;
  e.identity.signature = await account.signMessage({ message: e.identity.message });
  assert.equal((await buildReport(e)).verdict, "PASS");
});
await t("EIP-191 digest inside a longer hex string -> Not proven", async () => {
  for (const prefix of ["0", "ff", "0xff"]) {
    const e = await baseEvidence();
    e.call.requestHash = "a1".repeat(32);
    e.identity.message = "request hash: " + prefix + e.call.requestHash + "; response hash: " + e.call.responseHash;
    e.identity.signature = await account.signMessage({ message: e.identity.message });
    assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
  }
});
await t("EIP-191 message missing either recorded hash -> Not proven", async () => {
  for (const message of [REQUEST_HASH, RESPONSE_HASH]) {
    const e = await baseEvidence();
    e.identity.message = "evidence " + message;
    e.identity.signature = await account.signMessage({ message: e.identity.message });
    assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
  }
});
await t("EIP-3009 zero recipient -> Not proven", async () => {
  const e = await typedEvidence();
  e.identity.authorization.to = "0x" + "0".repeat(40);
  e.call.payTo = e.identity.authorization.to;
  await resignTyped(e);
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("EIP-3009 malformed recorded identifiers -> Not proven", async () => {
  for (const bad of [123, false, "invalid"]) {
    const e = await typedEvidence();
    e.call.nonce = bad;
    e.call.txHash = "0x" + "ab".repeat(32);
    e.identity.txHash = e.call.txHash;
    assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
  }
  const e = await typedEvidence();
  delete e.call.nonce;
  e.call.txHash = "invalid";
  e.identity.txHash = "invalid";
  assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
});
await t("EIP-3009 missing signed validity or recorded binding fields -> Not proven", async () => {
  for (const field of ["to", "validAfter", "validBefore", "nonce"]) {
    const e = await typedEvidence();
    delete e.identity.authorization[field];
    assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
  }
  for (const bad of ["2027-02-30T00:00:00Z", 1e30, null]) {
    const e = await typedEvidence();
    e.call.at = bad;
    assert.equal((await buildReport(e)).verdict, NOT_PROVEN);
  }
});
await t("high-s signatures report the high-s rejection", async () => {
  for (const e of [await baseEvidence(), await typedEvidence()]) {
    e.identity.signature = highS(e.identity.signature);
    const r = await buildReport(e);
    assert.equal(r.verdict, NOT_PROVEN);
    assert.ok(r.reasons.some((reason) => reason.includes("low-s signature is required")));
  }
});
await t("disallowed reviewer verdict is not copied into the report", async () => {
  for (const verdict of ["FSC compliant PASS", "pass", ["PASS"], 1, null]) {
    const e = await baseEvidence({ reviewerVerdict: verdict });
    const r = await buildReport(e);
    assert.equal(r.verdict, NOT_PROVEN);
    assert.ok(!r.report.includes("FSC compliant PASS"));
  }
});
await t("parser: nested duplicate in array rejected and __proto__ kept as data", () => {
  assert.throws(() => parseJsonNoDuplicates('[{"a":1,"a":2}]'), /duplicate key/);
  const v = parseJsonNoDuplicates('{"__proto__":{"x":1}}');
  assert.equal(Object.getPrototypeOf(v), Object.prototype);
  assert.ok(Object.hasOwn(v, "__proto__"));
});

async function signedMessageEvidence(message, changes = {}) {
  const e = await baseEvidence();
  Object.assign(e.call, changes);
  e.identity.message = message;
  e.identity.signature = await account.signMessage({ message });
  return e;
}
const labeled = (request, response) => "request hash: " + request + "; response hash: " + response;
await t("EIP-191 explicitly labeled hashes in reverse order and on separate lines -> PASS", async () => {
  const message = ["Response hash: " + RESPONSE_HASH, "Request hash: " + REQUEST_HASH].join(String.fromCharCode(13, 10));
  assert.equal((await buildReport(await signedMessageEvidence(message))).verdict, "PASS");
});
await t("EIP-191 swapped request and response labels -> Not proven", async () => {
  const message = labeled(RESPONSE_HASH, REQUEST_HASH);
  assert.equal((await buildReport(await signedMessageEvidence(message))).verdict, NOT_PROVEN);
});
await t("EIP-191 all-zero request or response hashes -> Not proven", async () => {
  for (const length of [64, 96, 128]) {
    for (const prefix of ["", "0x", "sha256:", "sha512:", "keccak256:"]) {
      for (const field of ["requestHash", "responseHash"]) {
        const changes = { requestHash: REQUEST_HASH, responseHash: RESPONSE_HASH, [field]: prefix + "0".repeat(length) };
        const result = await buildReport(await signedMessageEvidence(labeled(changes.requestHash, changes.responseHash), changes));
        assert.equal(result.verdict, NOT_PROVEN);
        assert.ok(result.reasons.some((reason) => reason.includes("all-zero hash")));
      }
    }
  }
});
await t("EIP-191 missing or incorrect hash labels -> Not proven", async () => {
  for (const message of [
    REQUEST_HASH + " " + RESPONSE_HASH,
    "request hash: " + REQUEST_HASH + "; " + RESPONSE_HASH,
    REQUEST_HASH + "; response hash: " + RESPONSE_HASH,
    "request hash " + REQUEST_HASH + "; response hash " + RESPONSE_HASH,
    "request=" + REQUEST_HASH + " response=" + RESPONSE_HASH,
    "previous-" + labeled(REQUEST_HASH, RESPONSE_HASH),
    labeled(REQUEST_HASH + "ff", RESPONSE_HASH),
    labeled(REQUEST_HASH + "_suffix", RESPONSE_HASH),
    labeled("unrelated " + REQUEST_HASH, RESPONSE_HASH),
  ]) {
    assert.equal((await buildReport(await signedMessageEvidence(message))).verdict, NOT_PROVEN, message);
  }
});
await t("EIP-191 duplicate hash labels -> Not proven", async () => {
  for (const extra of [
    "request hash: " + REQUEST_HASH,
    "response hash: " + REQUEST_HASH,
    "REQUEST HASH: " + RESPONSE_HASH,
  ]) {
    const message = labeled(REQUEST_HASH, RESPONSE_HASH) + "; " + extra;
    assert.equal((await buildReport(await signedMessageEvidence(message))).verdict, NOT_PROVEN);
  }
});
await t("generated reports and both templates state the limits of the script", async () => {
  const statement = "This script checks that the evidence is internally consistent; a human reviewer checks it against the source records (receipt or call log).";
  for (const e of [await baseEvidence(), await typedEvidence(), await baseEvidence({ reviewerVerdict: "FAIL" }), {}, null]) {
    const { report } = await buildReport(e);
    assert.ok(report.includes(statement));
  }
  for (const name of ["report-template.md", "evidence-template.json"]) {
    const content = readFileSync(new URL("../docs/paid-call-proof/" + name, import.meta.url), "utf8");
    assert.ok(content.includes(statement), name);
  }
});

let pass = 0;
for (const [name, fn] of cases) {
  try {
    await fn();
    pass += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    console.error(err && err.message ? err.message : err);
    process.exitCode = 1;
  }
}
console.log(`\n${pass}/${cases.length} tests passed`);
if (process.exitCode) throw new Error("test failures");
