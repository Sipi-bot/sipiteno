#!/usr/bin/env node
// Paid-Call Proof report generator (manual review aid).
// The three-check rule is modeled on South Korea FSC AI-agent pilot
// (https://fsc.go.kr/eng/pr010101/88498).
//
// Usage: node scripts/paid-call-proof.mjs evidence.json [--out report.md]
// Input format: docs/paid-call-proof/evidence-template.json
// The script verifies the wallet signature offline. The reviewer checks the
// actual call, the authority grant and the human approval record.

import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { recoverMessageAddress, recoverTypedDataAddress } from "viem";

const NOT_PROVEN = "Not proven";
const BASE_USDC_DOMAIN = {
  name: "USD Coin",
  version: "2",
  chainId: 8453,
  verifyingContract: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
};
export const TRANSFER_WITH_AUTHORIZATION = {
  TransferWithAuthorization: [
    { name: "from", type: "address" },
    { name: "to", type: "address" },
    { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" },
    { name: "validBefore", type: "uint256" },
    { name: "nonce", type: "bytes32" },
  ],
};
export { BASE_USDC_DOMAIN };

function text(v) {
  if (typeof v !== "string") return false;
  const s = v.trim();
  if (!s) return false;
  if (/^(tbd|todo|n\/?a|none|null|unknown|unverified|placeholder|pending|see later|-+|not provided)$/i.test(s)) return false;
  if (/^<[^>]*>$/.test(s) || /^\[[^\]]*\]$/.test(s) || /^\{\{.*\}\}$/.test(s)) return false;
  return true;
}
const obj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const address = (v) => typeof v === "string" && /^0x[0-9a-fA-F]{40}$/.test(v) && !/^0x0{40}$/.test(v);
const same = (a, b) => address(a) && address(b) && a.toLowerCase() === b.toLowerCase();

// Exact decimal USD amounts, up to 18 fractional digits.
function amount(v) {
  if (typeof v === "number") {
    if (!Number.isFinite(v) || v < 0) return null;
    v = String(v);
  }
  if (typeof v !== "string" || !/^(0|[1-9]\d{0,17})(\.\d{1,18})?$/.test(v)) return null;
  const [whole, fraction = ""] = v.split(".");
  return BigInt(whole) * 10n ** 18n + BigInt(fraction.padEnd(18, "0"));
}

function uint(v) {
  if (typeof v === "string" && /^(0|[1-9]\d{0,77})$/.test(v)) return BigInt(v);
  if (typeof v === "number" && Number.isSafeInteger(v) && v >= 0) return BigInt(v);
  throw new Error("invalid integer");
}

async function checkIdentity(identity, call) {
  if (!obj(identity)) return "agent identity evidence is missing";
  if (!address(identity.wallet)) return "agent identity: paying wallet is missing or not a valid address";
  if (typeof identity.signature !== "string" || !/^0x[0-9a-fA-F]{130}$/.test(identity.signature)) {
    return "agent identity: signature is missing or malformed";
  }
  if (!obj(call) || !same(call.payer, identity.wallet)) {
    return "agent identity: the recorded payer of the call is missing or differs from the signing wallet";
  }
  if (identity.reviewerVerified !== true) {
    return "agent identity: reviewer verification that the signature belongs to this call is missing or false";
  }
  try {
    let recovered;
    if (identity.type === "base-usdc-eip3009") {
      const a = identity.authorization;
      if (!obj(a) || !same(a.from, identity.wallet) || !address(a.to) ||
          typeof a.nonce !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(a.nonce)) {
        return "agent identity: Base USDC authorization is missing or does not match the paying wallet";
      }
      const value = uint(a.value);
      recovered = await recoverTypedDataAddress({
        domain: BASE_USDC_DOMAIN,
        types: TRANSFER_WITH_AUTHORIZATION,
        primaryType: "TransferWithAuthorization",
        message: { from: a.from, to: a.to, value, validAfter: uint(a.validAfter), validBefore: uint(a.validBefore), nonce: a.nonce },
        signature: identity.signature,
      });
      const paid = amount(call.amountUsd);
      if (paid === null || value * 10n ** 12n !== paid) {
        return "agent identity: signed Base USDC amount differs from the recorded paid amount";
      }
    } else if (identity.type === "eip191") {
      if (!text(identity.message)) return "agent identity: signed message is missing";
      recovered = await recoverMessageAddress({ message: identity.message, signature: identity.signature });
    } else {
      return "agent identity: signature type is missing or unsupported";
    }
    if (!same(recovered, identity.wallet)) return "agent identity: signature does not recover to the paying wallet";
  } catch {
    return "agent identity: signature or signed data could not be verified";
  }
  return null;
}

function checkAuthority(authority, call) {
  if (!obj(authority)) return "authority scope evidence is missing";
  const cap = amount(authority.grantedCapUsd);
  const authorized = amount(authority.amountUsd);
  if (cap === null || cap <= 0n) return "authority scope: granted cap is missing or invalid";
  if (authorized === null) return "authority scope: authorized amount is missing or invalid";
  if (!text(authority.route)) return "authority scope: authorized route is missing";
  if (authority.reviewerVerified !== true) return "authority scope: reviewer verification of the grant record is missing or false";
  if (!obj(call)) return "call evidence is missing";
  if (!text(call.route)) return "call evidence: route is missing";
  const paid = amount(call.amountUsd);
  if (paid === null) return "call evidence: paid amount is missing or invalid";
  if (paid > cap || authorized > cap) return "out of scope: amount exceeds the granted cap";
  if (paid !== authorized) return "out of scope: paid amount differs from the authorized amount";
  if (call.route.trim() !== authority.route.trim()) return "out of scope: called route differs from the authorized route";
  return null;
}

function checkApproval(approval) {
  if (!obj(approval)) return "final user approval evidence is missing";
  if (!text(approval.recordReference)) return "final user approval: human approval record reference is missing";
  if (approval.reviewerVerified !== true) return "final user approval: reviewer verification of the human approval record is missing or false";
  return null;
}

function show(v) {
  if (typeof v !== "string" && typeof v !== "number") return "not provided";
  if (v === "") return "not provided";
  return String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/[\r\n\u2028\u2029]+/g, " ");
}

export async function buildReport(input) {
  const e = obj(input) ? input : {};
  const identity = obj(e.identity) ? e.identity : {};
  const authority = obj(e.authority) ? e.authority : {};
  const call = obj(e.call) ? e.call : {};
  const approval = obj(e.humanApproval) ? e.humanApproval : {};

  const identityFail = await checkIdentity(e.identity, e.call);
  const authorityFail = checkAuthority(e.authority, e.call);
  const approvalFail = checkApproval(e.humanApproval);
  const reasons = [identityFail, authorityFail, approvalFail].filter(Boolean);
  if (!reasons.length && !text(e.reviewerVerdict)) reasons.push("reviewer verdict is missing");
  const verdict = reasons.length ? NOT_PROVEN : e.reviewerVerdict;

  const scope = authorityFail
    ? (authorityFail.startsWith("out of scope") ? "no" : "not established")
    : "yes";
  const lines = [
    "# Paid-Call Proof report",
    "",
    `- Route: ${show(call.route)}`,
    `- Generated: ${new Date().toISOString()}`,
    `- Verdict: **${show(verdict)}**`,
    "",
    "## Three required checks (modeled on South Korea FSC AI-agent pilot, https://fsc.go.kr/eng/pr010101/88498)",
    "",
    "### 1. Agent identity",
    `- Paying wallet: ${show(identity.wallet)}`,
    `- Recorded payer of the call: ${show(call.payer)}`,
    `- Signature type: ${show(identity.type)}`,
    `- Signed data: ${identity.type === "base-usdc-eip3009" ? (obj(identity.authorization) ? show(JSON.stringify(identity.authorization)) : "not provided") : show(identity.message)}`,
    `- Signature: ${show(identity.signature)}`,
    `- Identity verified: ${identityFail ? "no" : "yes"}`,
    "",
    "### 2. Authority scope",
    `- Granted cap (USD): ${show(authority.grantedCapUsd)}`,
    `- Authorized amount (USD): ${show(authority.amountUsd)}`,
    `- Authorized route: ${show(authority.route)}`,
    `- Paid amount (USD): ${show(call.amountUsd)}`,
    `- Called route: ${show(call.route)}`,
    `- Call stayed inside the granted scope: ${scope}`,
    `- Reviewer verified the grant record: ${authority.reviewerVerified === true ? "yes" : "no"}`,
    "",
    "### 3. Final user approval",
    `- Human approval record reference: ${show(approval.recordReference)}`,
    `- Reviewer verified the human approval record: ${approval.reviewerVerified === true ? "yes" : "no"}`,
    "",
    "## Other manual checks",
    "",
  ];
  const checks = obj(e.checks) ? e.checks : {};
  for (const [key, label] of [
    ["discovery", "Discovery"],
    ["priceAndPayTo", "Price and payTo match"],
    ["unpaid402", "Unpaid 402"],
    ["preview", "Usable preview"],
    ["receipt", "Receipt path"],
    ["marker", "Marker readiness"],
  ]) {
    lines.push(`- ${label}: ${text(checks[key]) ? show(checks[key]) : "unable to check (no dated evidence recorded)"}`);
  }
  lines.push("");
  if (reasons.length) {
    lines.push("## Why the verdict is Not proven", "", ...reasons.map((r) => `- ${r}`), "");
  }
  return { verdict, reasons, report: lines.join("\n") };
}

async function main(argv) {
  const args = argv.slice(2);
  if (!args[0] || args[0].startsWith("--") ||
      !(args.length === 1 || (args.length === 3 && args[1] === "--out" && args[2]))) {
    console.error("Usage: node scripts/paid-call-proof.mjs evidence.json [--out report.md]");
    process.exitCode = 2;
    return;
  }
  const evidence = JSON.parse(readFileSync(args[0], "utf8"));
  const { report } = await buildReport(evidence);
  if (args.length === 3) writeFileSync(args[2], report);
  else process.stdout.write(report);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv).catch((err) => {
    console.error(`Not proven: ${err && err.message ? err.message : err}`);
    process.exitCode = 2;
  });
}
