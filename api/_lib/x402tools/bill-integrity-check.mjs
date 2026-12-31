// Bill Integrity Check: the buyer side of signed-price agent billing (the
// "Signed Tab" pattern from the Blockchain IQ build contest, Dec 2026, but
// implemented independently). An agent receives a bill whose price was signed
// by the seller. Before paying, verify: does the seller's signature really
// cover this exact text, does the signer match the seller you know, does the
// bill still name the amount you agreed, and is it still inside its validity
// window? If anyone edited the bill after signing, the check refuses it.
// Pure cryptography and text analysis, offline - no chain calls in v1.
// Charged on every well-formed check (deterministic result).

import { verifyMessage as _verifyMessage } from "viem";

const EVM_RE = /^0x[0-9a-fA-F]{40}$/;
const SIG_RE = /^0x[0-9a-fA-F]{130}$/;
const MONEY_RE = /(?:\$|usdc\s*|usd\s*)([0-9][0-9,]*(?:\.[0-9]+)?)/gi;
const DATE_RE = /\b(20\d{2})-(\d{2})-(\d{2})\b/g;

function extractAmounts(text) {
  const out = [];
  let m;
  MONEY_RE.lastIndex = 0;
  while ((m = MONEY_RE.exec(text)) !== null) out.push(Number(m[1].replace(/,/g, "")));
  return out;
}

function extractDates(text) {
  const out = [];
  let m;
  DATE_RE.lastIndex = 0;
  while ((m = DATE_RE.exec(text)) !== null) out.push(`${m[1]}-${m[2]}-${m[3]}`);
  return out;
}

export const billIntegrityTool = {
  slug: "bill-integrity-check",
  path: "/api/x402/bill-integrity-check",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno Bill Integrity Check",
  tags: ["billing", "signed-price", "x402", "agents", "fraud", "payments"],
  description:
    "Before your agent pays a bill from another agent, verify it. Sellers can sign a price so neither side can change it later - but only if you check. This check recovers the signer from the bill's signature, confirms it matches the seller you expect, compares the amounts in the bill with the amount you agreed, and flags bills past their validity date. Offline cryptography and text analysis, no chain calls. $0.005 USDC on Base. Free preview at /api/x402/bill-integrity-check-preview.",
  params: {
    message: { description: "The exact bill text that was signed" },
    signature: { description: "0x 65-byte personal_sign signature over that text" },
    expected_signer: { description: "The seller wallet address you expect the bill from" },
    expected_amount_usd: { description: "Optional: the amount you agreed to pay, in USD (flag if the bill names another)" },
    bill_id: { description: "Optional: bill identifier you expect, checked verbatim in the text" },
  },
  required: ["message", "signature", "expected_signer"],
  exampleQuery: { message: "BIQ SOTO bill: 40 calls at $0.03 = $1.20, valid until 2027-01-31, bill_id BT-2027-0001", signature: "0xf16ea9a3478698f695fd1401bfe27e9e4a7e8e3da94aa72b021125e31fa899cc573c48ea3fe1d4ab61a9db10c19032026e3ed2dbccba5a178235ac27f94504311c", expected_signer: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266" },
  outputSchema: {
    type: "object",
    properties: {
      verdict: { type: "string", enum: ["valid", "signer_mismatch", "amount_mismatch", "no_amount_found", "expired", "signature_invalid"] },
      signature_valid: { type: "boolean" },
      recovered_signer: { type: ["string", "null"] },
      amounts_in_bill: { type: "array" },
      dates_in_bill: { type: "array" },
      note: { type: "string" },
    },
    required: ["verdict"],
  },
  outputExample: {
    verdict: "valid",
    signature_valid: true,
    recovered_signer: "0xf39F...92266",
    amounts_in_bill: [0.03, 1.2],
    dates_in_bill: ["2027-01-31"],
    note: "valid = the signature covers this exact text, the signer matches the expected seller, no agreed-amount mismatch, and no stated date is already past. Charged on every well-formed check.",
  },
  validate(q) {
    const m = String(q?.message ?? "");
    if (!m || m.length > 8000) return { ok: false, error: "invalid_message", hint: "bill text, 1-8000 chars" };
    const s = String(q?.signature ?? "").trim();
    if (!SIG_RE.test(s)) return { ok: false, error: "invalid_signature", hint: "0x 65-byte personal_sign signature (132 hex chars)" };
    const a = String(q?.expected_signer ?? "").trim();
    if (!EVM_RE.test(a)) return { ok: false, error: "invalid_signer", hint: "0x seller address" };
    let amt = null;
    if (q?.expected_amount_usd != null && String(q.expected_amount_usd).trim() !== "") {
      amt = Number(String(q.expected_amount_usd).replace(/[$,\s]/g, ""));
      if (!Number.isFinite(amt) || amt <= 0) return { ok: false, error: "invalid_amount", hint: "expected_amount_usd as a positive number" };
    }
    return { ok: true, value: { message: m, signature: s, expected_signer: a, expected_amount_usd: amt, bill_id: q?.bill_id ? String(q.bill_id).trim() : null } };
  },
  async run(v, _deps) {
    let valid = false;
    let recovered = null;
    try {
      valid = await _verifyMessage({ address: v.expected_signer, message: v.message, signature: v.signature });
      recovered = valid ? v.expected_signer : null;
    } catch { valid = false; }
    const amounts = extractAmounts(v.message);
    const dates = extractDates(v.message);
    const now = new Date();
    const expired = dates.some((d) => new Date(d + "T23:59:59Z") < now);
    const idOk = v.bill_id ? v.message.includes(v.bill_id) : null;
    let verdict;
    if (!valid) verdict = "signature_invalid";
    else if (expired) verdict = "expired";
    else if (v.expected_amount_usd != null) {
      const tol = Math.max(0.005, v.expected_amount_usd * 0.001);
      const match = amounts.some((x) => Math.abs(x - v.expected_amount_usd) <= tol);
      verdict = match ? "valid" : amounts.length ? "amount_mismatch" : "no_amount_found";
    } else verdict = "valid";
    const result = {
      verdict,
      signature_valid: valid,
      recovered_signer: recovered,
      signer_matches: valid,
      amounts_in_bill: amounts,
      dates_in_bill: dates,
      bill_id_present: idOk,
      note:
        verdict === "valid"
          ? "The signature covers this exact text and the signer matches the expected seller. No agreed-amount mismatch was found. Pay only over the rails the bill names."
          : verdict === "signature_invalid"
            ? "The signature does not cover this exact text from the expected signer - the bill was edited after signing or forged. Refuse to pay."
            : verdict === "expired"
              ? "The signature is valid but the bill states a date that is already past. Ask for a fresh bill."
              : verdict === "amount_mismatch"
                ? "The signature is valid but the bill names a different amount than the one you agreed. Refuse or renegotiate."
                : "The signature is valid but no recognizable amount was found in the bill. Verify the price with the seller before paying.",
      checked_at: now.toISOString(),
    };
    return { ok: true, result };
  },
};
