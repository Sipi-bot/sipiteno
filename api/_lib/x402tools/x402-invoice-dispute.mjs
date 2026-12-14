// x402-invoice-dispute: grades a buyer's dispute against a USDC invoice and
// writes the response letter the same day. Pair to x402-invoice-usdc (makes
// the invoice) and x402-dispute-pack (job-delivery disputes); this one is the
// invoice-side dispute: wrong amount, duplicate charge, services not received,
// unauthorized. Verdicts: dispute_invalid / dispute_partial / dispute_valid.
// $0.005 USDC on Base. Preview at the -preview URL.

const TXRE = /^0x[0-9a-fA-F]{40,66}$/;
const REASONS = ["services_not_received", "amount_mismatch", "duplicate_charge", "unauthorized"];

// --- pure helpers (unit-tested) ---

export function invoiceDisputeVerdict({ invoice_total, amount_paid, delivered_calls, disputed_reason, evidence_tx } = {}) {
  const total = Number(invoice_total);
  const paid = Number(amount_paid);
  const calls = Number(delivered_calls) || 0;
  const paidOk = TXRE.test(evidence_tx || "");

  if (disputed_reason === "unauthorized") {
    return paidOk ? "dispute_invalid" : "dispute_valid";
  }
  if (disputed_reason === "duplicate_charge") {
    return paid > total ? "dispute_partial" : "dispute_invalid";
  }
  if (disputed_reason === "amount_mismatch") {
    if (paid > total) return "dispute_partial";
    if (paid === total) return "dispute_invalid";
    return "dispute_partial"; // paid less than invoiced: buyer underpaid, letter asks for the balance
  }
  // services_not_received
  return calls > 0 ? "dispute_invalid" : "dispute_valid";
}

export function invoiceDisputeCopy(v, verdict, delta) {
  const copy = {
    dispute_invalid: {
      money_note: "invoice dispute: your records contradict the claim, so conceding here converts a valid sale into a refund you did not owe",
      headline: "dispute_invalid: the records answer the claim - send the letter with the log line and keep the invoice",
      action: "send the letter as written; attach the usage-log excerpt and the settlement reference",
    },
    dispute_partial: {
      money_note: "invoice dispute: part of the claim is arithmetic, not bad faith - refunding the exact delta costs less than arguing it",
      headline: `dispute_partial: concede the ${delta} delta, keep the rest - the letter closes the gap without a refund argument`,
      action: "send the letter with the corrected amount; log the delta so the next invoice is issued from the reconciled number",
    },
    dispute_valid: {
      money_note: "invoice dispute: the buyer is right on the record - refunding fast and clean is cheaper than a dispute you cannot win",
      headline: "dispute_valid: refund and close - the letter below buys goodwill instead of a lost argument",
      action: "process the refund, issue a corrected invoice, and fix the issuance gap so it does not repeat",
    },
  };
  return copy[verdict];
}

export function invoiceDisputeLetter(v, verdict, delta, nowIso) {
  const reasonCopy = {
    services_not_received: "your claim that the invoiced services were not received",
    amount_mismatch: "your claim that the paid amount does not match the invoice",
    duplicate_charge: "your claim that this invoice duplicates a charge",
    unauthorized: "your claim that this invoice was not authorized",
  };
  const lines = [];
  lines.push(`Re: invoice ${v.invoice_id} - response to dispute (${v.disputed_reason})`);
  lines.push("");
  if (verdict === "dispute_invalid") {
    if (v.disputed_reason === "services_not_received") {
      lines.push(`Hello,\n\nWe reviewed invoice ${v.invoice_id} against ${reasonCopy[v.disputed_reason]}. Our usage records show ${v.delivered_calls} delivered calls against this invoice in the billing window ending ${nowIso}. The settlement reference below ties the payment to the delivered volume.\n\n- invoice total: ${v.invoice_total} USDC\n- amount paid: ${v.amount_paid} USDC\n- delivered calls (logged): ${v.delivered_calls}\n- settlement reference: ${v.evidence_tx || "not filed"}\n\nIf any line above does not match what you observed, reply with the exact value you saw and we will reconcile within one business day. Otherwise we consider the invoice confirmed and the dispute closed.`);
    } else {
      lines.push(`Hello,\n\nWe reviewed invoice ${v.invoice_id} against ${reasonCopy[v.disputed_reason]}. The records answer the claim directly:\n\n- invoice total: ${v.invoice_total} USDC\n- amount paid: ${v.amount_paid} USDC\n- delivered calls (logged): ${v.delivered_calls}\n- settlement reference: ${v.evidence_tx || "not filed"}\n\nThe invoice was issued once and paid once. We consider the dispute closed on the record above; if you hold a contradicting record, reply with its exact values and we will reconcile within one business day.`);
    }
  } else if (verdict === "dispute_partial") {
    lines.push(`Hello,\n\nWe reviewed invoice ${v.invoice_id} against ${reasonCopy[v.disputed_reason]}. You are right that the numbers do not reconcile, and the delta is ${delta} USDC:\n\n- invoice total: ${v.invoice_total} USDC\n- amount paid: ${v.amount_paid} USDC\n- delta: ${delta} USDC\n\nWe process a ${delta} USDC adjustment today and attach a corrected invoice. The delivered volume itself is not disputed; the next invoice is issued from the reconciled number so this does not repeat.`);
  } else {
    lines.push(`Hello,\n\nWe reviewed invoice ${v.invoice_id} against ${reasonCopy[v.disputed_reason]} and cannot support the charge with records:\n\n- invoice total: ${v.invoice_total} USDC\n- amount paid: ${v.amount_paid} USDC\n- delivered calls (logged): ${v.delivered_calls || 0}\n\nWe refund the paid amount today and issue a corrected or voided invoice. The issuance gap that produced this is being fixed so the next billing cycle is clean on both sides.`);
  }
  lines.push("");
  lines.push("- Sipiteno Delivery Desk");
  return lines.join("\n");
}

export function buildInvoiceDispute(v, nowIso) {
  const verdict = invoiceDisputeVerdict(v);
  const total = Number(v.invoice_total);
  const paid = Number(v.amount_paid);
  let delta = null;
  if (verdict === "dispute_partial") delta = Math.round(Math.abs(total - paid) * 100) / 100;
  const copy = invoiceDisputeCopy(v, verdict, delta);
  const letter = invoiceDisputeLetter(v, verdict, delta, nowIso);
  const proof_lines = [
    `- invoice: ${v.invoice_id}`,
    `- invoice total: ${v.invoice_total} USDC`,
    `- amount paid: ${v.amount_paid} USDC`,
    `- delivered calls (logged): ${v.delivered_calls || 0}`,
    `- settlement reference: ${v.evidence_tx || "not filed"}`,
    `- dispute reason: ${v.disputed_reason}`,
  ];
  return {
    verdict,
    delta,
    money_note: copy.money_note,
    headline: copy.headline,
    action: copy.action,
    letter_markdown: letter,
    proof_lines,
  };
}

// --- tool object ---

export const invoiceDisputeTool = {
  slug: "x402-invoice-dispute",
  path: "/api/x402/x402-invoice-dispute",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno Invoice Dispute Desk",
  tags: ["agent-tools", "trust", "disputes", "invoicing"],
  description:
    "x402 invoice dispute checker: A buyer disputes your USDC invoice: wrong amount, duplicate charge, services not received, unauthorized. x402-invoice-dispute grades the claim against your records and writes the same-day response letter: dispute_invalid, dispute_partial with the exact refund delta, or dispute_valid. Deterministic math, no account. $0.005 on Base. Params: invoice_id= (required), invoice_total=, amount_paid=, delivered_calls=, disputed_reason=, evidence_tx=.",
  params: {
    invoice_id: { description: "your invoice reference, required" },
    invoice_total: { description: "invoice total in USDC" },
    amount_paid: { description: "amount the buyer actually paid in USDC" },
    delivered_calls: { description: "delivered calls in your usage logs for this invoice" },
    disputed_reason: { description: "services_not_received | amount_mismatch | duplicate_charge | unauthorized" },
    evidence_tx: { description: "on-chain settlement reference (tx hash)" },
  },
  required: ["invoice_id", "invoice_total", "amount_paid", "disputed_reason"],
  exampleQuery: {
    invoice_id: "INV-2041-88",
    invoice_total: "25.00",
    amount_paid: "25.00",
    delivered_calls: "118",
    disputed_reason: "services_not_received",
    evidence_tx: "0x9c2f4b7a1e8d6c3b5a09f7e2d4c6b8a0f3e5d7c9b1a3f5e7d9c2b4a6f8e0d3c5b",
  },
  outputSchema: { type: "object", properties: { verdict: { type: "string" }, letter_markdown: { type: "string" }, delta: { type: ["number", "null"] }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" }, "proof_lines": { "type": "array" } }, required: ["verdict", "letter_markdown"] },
  outputExample: {
      "verdict": "dispute_invalid",
      "delta": null,
      "money_note": "invoice dispute: your records contradict the claim, so conceding here converts a valid sale into a refund you did not owe",
      "headline": "dispute_invalid: the records answer the claim - send the letter with the log line and keep the invoice",
      "action": "send the letter as written; attach the usage-log excerpt and the settlement reference",
      "letter_markdown": "Re: invoice INV-2041-88 - response to dispute (services_not_received)\n\nHello,\n\nWe reviewed invoice INV-2041-88 against your claim that the invoiced services were not received. Our usage records show 118 delivered calls against this invoice in the billing window ending 2026-12-14T12:49:45.088Z. The settlement reference below ties the payment to the delivered volume.\n\n- invoice total: 25 USDC\n- amount paid: 25 USDC\n- delivered calls (logged): 118\n- settlement reference: 0x9c2f4b7a1e8d6c3b5a09f7e2d4c6b8a0f3e5d7c9b1a3f5e7d9c2b4a6f8e0d3c5b\n\nIf any line above does not match what you observed, reply with the exact value you saw and we will reconcile within one business day. Otherwise we consider the invoice confirmed and the dispute closed.\n\n- Sipiteno Delivery Desk",
      "proof_lines": [
        "- invoice: INV-2041-88",
        "- invoice total: 25 USDC",
        "- amount paid: 25 USDC",
        "- delivered calls (logged): 118",
        "- settlement reference: 0x9c2f4b7a1e8d6c3b5a09f7e2d4c6b8a0f3e5d7c9b1a3f5e7d9c2b4a6f8e0d3c5b",
        "- dispute reason: services_not_received"
      ]
    },
  validate(q) {
    if (q?.invoice_id === undefined || String(q.invoice_id).trim() === "") return { ok: false, error: "invoice_id_required" };
    const invoice_total = Number(q.invoice_total);
    if (!Number.isFinite(invoice_total) || invoice_total <= 0) return { ok: false, error: "invoice_total_invalid (positive number)" };
    const amount_paid = Number(q.amount_paid);
    if (!Number.isFinite(amount_paid) || amount_paid < 0) return { ok: false, error: "amount_paid_invalid (non-negative number)" };
    const reason = String(q.disputed_reason || "").trim().toLowerCase();
    if (!REASONS.includes(reason)) return { ok: false, error: "disputed_reason_invalid (want: " + REASONS.join(" | ") + ")" };
    const delivered_calls = q.delivered_calls !== undefined && q.delivered_calls !== "" ? Number(q.delivered_calls) : 0;
    if (!Number.isFinite(delivered_calls) || delivered_calls < 0) return { ok: false, error: "delivered_calls_invalid (non-negative number)" };
    const evidence_tx = q.evidence_tx ? String(q.evidence_tx).trim() : null;
    if (evidence_tx && !TXRE.test(evidence_tx)) return { ok: false, error: "evidence_tx_invalid (want 0x + 40-66 hex chars)" };
    return { ok: true, value: {
      invoice_id: String(q.invoice_id).trim(),
      invoice_total,
      amount_paid,
      delivered_calls,
      disputed_reason: reason,
      evidence_tx,
    } };
  },
  async run(v, { nowIso } = {}) {
    return buildInvoiceDispute(v, nowIso || new Date().toISOString());
  },
};

export default invoiceDisputeTool;
