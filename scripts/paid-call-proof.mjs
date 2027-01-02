#!/usr/bin/env node
// Paid-Call Proof report generator (manual review aid).
// The three-check rule is modeled on the South Korea FSC AI-agent pilot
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
import { parseJsonNoDuplicates } from "./json-strict-parse.mjs";

const NOT_PROVEN = "Not proven";
const RETIRED_PAYTO = "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85";
const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";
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
  // Never print the retired payTo into a report, in any casing.
  const redacted = String(v).replace(
    new RegExp("0x?" + RETIRED_PAYTO.slice(2), "gi"),
    "[redacted retired payTo]"
  );
  return redacted.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/[\r\n\u2028\u2029]+/g, " ");
}

const REVIEWER_VERDICTS = new Set(["PASS", "FAIL", "unable to check"]);

// secp256k1n / 2. A signature whose s value is larger is malleable and must
// be rejected for both EIP-191 and EIP-3009.
const SECP256K1_N_HALF = 0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0n;

function hasHighS(signature) {
  // signature is validated as 0x + 130 hex before this runs: r (64), s (64), v (2).
  const s = BigInt("0x" + signature.slice(66, 130));
  return s > SECP256K1_N_HALF;
}

// Recorded hash digests: 64, 96 or 128 hex chars, optionally prefixed with
// 0x, sha256:, sha512: or keccak256:. Returns the lowercase hex digest, or
// null when the value is missing, trivial or not a supported digest shape.
function recordedHash(v) {
  if (typeof v !== "string") return null;
  const m = /^(?:(0x|sha256:|sha512:|keccak256:))?([0-9a-fA-F]{64}|[0-9a-fA-F]{96}|[0-9a-fA-F]{128})$/.exec(v.trim());
  return m ? m[2].toLowerCase() : null;
}

// Each label must appear exactly once, with the recorded digest directly
// after it on the same line. Duplicate or missing labels are rejected.
function messageHasLabeledHash(message, kind, hex) {
  const lower = message.replace(/[A-Z]/g, (c) => c.toLowerCase());
  const label = kind + " hash:";
  const at = lower.indexOf(label);
  if (at < 0 || lower.indexOf(label, at + label.length) >= 0) return false;
  if (at > 0 && !/[\s;,]/.test(lower[at - 1])) return false;
  const m = /^[ \t]*(?:0x|sha256:|sha512:|keccak256:)?([0-9a-f]+)(?=$|[\s;,])/.exec(lower.slice(at + label.length));
  return m !== null && m[1] === hex;
}

// Unix seconds (number or decimal string) or ISO 8601 with Z or an explicit
// offset. Returns an exact fraction of Unix seconds, or null when invalid.
function callTime(v) {
  if (typeof v === "number") {
    if (!Number.isFinite(v) || v < 0) return null;
    v = String(v);
  }
  if (typeof v !== "string") return null;
  const fraction = (whole, digits = "") => {
    const d = 10n ** BigInt(digits.length);
    return { n: whole * d + BigInt(digits || "0"), d };
  };
  const unix = /^(0|[1-9]\d{0,17})(?:\.(\d{1,9}))?$/.exec(v);
  if (unix) return fraction(BigInt(unix[1]), unix[2]);

  const iso = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}:\d{2})$/.exec(v);
  if (!iso) return null;
  const [year, month, day, hour, minute, second] = iso.slice(1, 7).map(Number);
  if (hour > 23 || minute > 59 || second > 59) return null;
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(hour, minute, second, 0);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  let offset = 0;
  const zone = iso[8];
  if (zone !== "Z") {
    const zh = Number(zone.slice(1, 3));
    const zm = Number(zone.slice(4, 6));
    if (zh > 23 || zm > 59) return null;
    offset = (zh * 60 + zm) * 60 * (zone[0] === "-" ? -1 : 1);
  }
  const seconds = BigInt(date.getTime() / 1000 - offset);
  if (seconds < 0n) return null;
  return fraction(seconds, iso[7]);
}

async function checkIdentity(identity, call) {
  if (!obj(identity)) return "agent identity evidence is missing";
  if (!address(identity.wallet)) return "agent identity: paying wallet is missing or not a valid address";
  if (typeof identity.signature !== "string" || !/^0x[0-9a-fA-F]{130}$/.test(identity.signature)) {
    return "agent identity: signature is missing or malformed";
  }
  if (hasHighS(identity.signature)) {
    return "agent identity: signature s value is high (malleable); a low-s signature is required";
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
      // Bind the signature to the call: the authorized recipient must be the
      // call's recorded payTo, and the retired or zero wallet is rejected
      // even when the call itself names it.
      if (!address(call.payTo) || !same(a.to, call.payTo)) {
        return "agent identity: authorized recipient differs from the recorded call payTo";
      }
      if (a.to.toLowerCase() === ZERO_ADDRESS || a.to.toLowerCase() === RETIRED_PAYTO.toLowerCase()) {
        return "agent identity: authorization names the zero or retired payTo wallet";
      }
      // Bind the signature to the call time: validAfter < call.at < validBefore, strict.
      const validAfter = uint(a.validAfter);
      const validBefore = uint(a.validBefore);
      const at = callTime(call.at);
      if (at === null) return "agent identity: call.at is missing or not a valid Unix-seconds or ISO 8601 timestamp";
      if (!(validAfter * at.d < at.n)) return "agent identity: call.at is not after validAfter (strict)";
      if (!(at.n < validBefore * at.d)) return "agent identity: call.at is not before validBefore (strict)";
      // Bind the signature to the call via nonce or transaction hash.
      const absent = (v) => v === undefined || v === null || v === "";
      const hex32 = (v) => typeof v === "string" && /^0x[0-9a-fA-F]{64}$/.test(v);
      let bound = false;
      if (!absent(call.nonce)) {
        if (!hex32(call.nonce) || call.nonce.toLowerCase() !== a.nonce.toLowerCase()) {
          return "agent identity: recorded call nonce differs from the signed authorization nonce";
        }
        bound = true;
      }
      if (!absent(call.txHash)) {
        if (!hex32(call.txHash)) return "agent identity: recorded call transaction hash is invalid";
        if (!absent(identity.txHash)) {
          if (!hex32(identity.txHash) || call.txHash.toLowerCase() !== identity.txHash.toLowerCase()) {
            return "agent identity: recorded call transaction hash differs from the supplied transaction hash";
          }
          bound = true;
        }
      }
      if (!bound) {
        return "agent identity: neither the nonce nor the transaction hash binds the signature to the recorded call";
      }
      const value = uint(a.value);
      recovered = await recoverTypedDataAddress({
        domain: BASE_USDC_DOMAIN,
        types: TRANSFER_WITH_AUTHORIZATION,
        primaryType: "TransferWithAuthorization",
        message: { from: a.from, to: a.to, value, validAfter, validBefore, nonce: a.nonce },
        signature: identity.signature,
      });
      const paid = amount(call.amountUsd);
      if (paid === null || value * 10n ** 12n !== paid) {
        return "agent identity: signed Base USDC amount differs from the recorded paid amount";
      }
    } else if (identity.type === "eip191") {
      if (!text(identity.message)) return "agent identity: signed message is missing";
      // Bind the signature to the call: the message must carry both recorded
      // hashes of the independent call record.
      const requestHash = recordedHash(call.requestHash);
      const responseHash = recordedHash(call.responseHash);
      if (!requestHash) return "agent identity: call.requestHash is missing or not a valid 64/96/128-hex digest";
      if (!responseHash) return "agent identity: call.responseHash is missing or not a valid 64/96/128-hex digest";
      for (const [field, hex] of [["requestHash", requestHash], ["responseHash", responseHash]]) {
        if (/^0+$/.test(hex)) return "agent identity: call." + field + " is an all-zero hash";
      }
      if (!messageHasLabeledHash(identity.message, "request", requestHash) || !messageHasLabeledHash(identity.message, "response", responseHash)) {
        return "agent identity: signed message must contain one 'request hash:' and one 'response hash:' label, each followed by the corresponding recorded hash of the call";
      }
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
  if (!reasons.length && !REVIEWER_VERDICTS.has(e.reviewerVerdict)) {
    reasons.push(`reviewer verdict is missing or not one of PASS, FAIL, "unable to check"`);
  }
  const verdict = reasons.length ? NOT_PROVEN : e.reviewerVerdict;

  const scope = authorityFail
    ? (authorityFail.startsWith("out of scope") ? "no" : "not established")
    : "yes";
  const lines = [
    "# Paid-Call Proof report",
    "",
    "This script checks that the evidence is internally consistent; a human reviewer checks it against the source records (receipt or call log).",
    "",
    `- Route: ${show(call.route)}`,
    `- Generated: ${new Date().toISOString()}`,
    `- Verdict: **${show(verdict)}**`,
    "",
    "## Three required checks (modeled on the South Korea FSC AI-agent pilot, https://fsc.go.kr/eng/pr010101/88498)",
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
  const evidence = parseJsonNoDuplicates(readFileSync(args[0], "utf8"));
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
