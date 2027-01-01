// Tests for scripts/paid-call-proof.mjs (three-check rule).
// Run: node tests-x402/test-paid-call-proof.mjs
// Uses a freshly generated throwaway key only; no real secrets.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { buildReport, BASE_USDC_DOMAIN, TRANSFER_WITH_AUTHORIZATION } from "../scripts/paid-call-proof.mjs";

const NOT_PROVEN = "Not proven";
const account = privateKeyToAccount(generatePrivateKey());
const MESSAGE = `Paid-Call Proof evidence for ${account.address} at test-run`;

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
  return e;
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
