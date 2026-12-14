// x402-dispute-pack: turns delivery evidence into a dispute-response letter
// you can send a buyer (or a marketplace) the same day a refund demand lands.
// Pair to x402-delivery-proof: that one grades evidence, this one writes the
// answer. Verdicts: defend_ready / partial_defense / settle_or_refund.
// $0.005 USDC on Base. Preview at the -preview URL.

const SHA64 = /^[0-9a-f]{64}$/;

// --- pure helpers (unit-tested) ---

export function packVerdict({ payment_tx, response_sha256, endpoint_version, ttl_hours } = {}) {
  if (!payment_tx) return "no_evidence";
  if (!response_sha256) return "settle_or_refund";
  if (!endpoint_version || !Number.isFinite(ttl_hours) || ttl_hours <= 0) return "partial_defense";
  return "defend_ready";
}

export function packVerdictCopy(v, fields) {
  const copy = {
    defend_ready: {
      money_note: "dispute pack: full evidence chain (payment, response hash, version, expiry); refunding here would be paying twice for a delivered job",
      headline: "defend_ready: send the letter as-is - your evidence survives the dispute",
      action: "send the letter with the receipt block; attach the on-chain tx link and the response hash",
    },
    partial_defense: {
      money_note: "dispute pack: payment and response hash are linked but the pairing has no version pin or expiry; a determined buyer can argue the endpoint changed since",
      headline: "partial_defense: send the letter, but expect one follow-up question you cannot answer yet",
      action: `pin the endpoint version and set a checkable TTL before sending, or concede a partial refund in the letter; weak spots: ${fields.join(", ")}`,
    },
    settle_or_refund: {
      money_note: "dispute pack: you hold only the on-chain settlement - no proof of what was delivered; fighting this costs more than the refund",
      headline: "settle_or_refund: refund or partial-refund - the letter below buys goodwill instead of a lost argument",
      action: "use the refund letter variant, and log the gap so the next job produces full evidence",
    },
  };
  return copy[v];
}

export function receiptBlock(fields, gapNote) {
  const lines = [
    "- endpoint: " + (fields.endpoint || "not filed"),
    "- endpoint version: " + (fields.endpoint_version || "not filed"),
    "- payment reference (on-chain): " + (fields.payment_tx || "not filed"),
    "- response hash (sha256): " + (fields.response_sha256 || "not filed"),
    "- evidence checkable until: " + (fields.checkable_until || "not set"),
  ];
  if (gapNote) lines.push("- open gaps: " + gapNote);
  return lines;
}

export function buildPack(v, nowIso) {
  const vLevel = packVerdict(v);
  const gaps = [];
  if (!v.response_sha256) gaps.push("response_sha256");
  if (!v.endpoint_version) gaps.push("endpoint_version");
  if (!Number.isFinite(v.ttl_hours) || v.ttl_hours <= 0) gaps.push("ttl_hours");
  const copy = packVerdictCopy(vLevel, gaps);
  const checkable_until = vLevel === "defend_ready"
    ? new Date(Date.parse(nowIso) + v.ttl_hours * 3600 * 1000).toISOString()
    : null;
  const fields = {
    endpoint: v.endpoint || null,
    endpoint_version: v.endpoint_version || null,
    payment_tx: v.payment_tx || null,
    response_sha256: v.response_sha256 || null,
    checkable_until,
  };
  const subject = vLevel === "settle_or_refund"
    ? `Re: your refund request ${v.buyer_ref ? "(" + v.buyer_ref + ")" : ""} - resolution and receipt`
    : `Re: your refund request ${v.buyer_ref ? "(" + v.buyer_ref + ")" : ""} - delivery evidence attached`;
  const letter = [
    subject,
    "",
    vLevel === "settle_or_refund"
      ? "Hello,\n\nWe reviewed your request against our records. We can confirm the payment settled, but our logs do not currently hold a delivery record strong enough to contest the claim, so we are not going to argue it. Here is what we can do:\n\n1. We process a refund of the paid amount.\n2. In return, you receive the full receipt below so the record stays clean on both sides.\n\nWe are fixing the logging gap that made this ambiguous - the next job you run with us produces a checkable evidence record by default."
      : "Hello,\n\nWe reviewed your request against our records. The job was delivered, and the evidence chain below is checkable end to end: an on-chain payment reference tied to the exact response your client received, pinned to the endpoint version that served it.\n\nReceipt:\n" + receiptBlock(fields, gaps.length ? gaps.join(", ") + " (advisory)" : null).join("\n") + "\n\nIf any line above does not match what you observed, reply with the exact value you saw and we will reconcile within one business day. Otherwise we consider the delivery confirmed and the request closed.",
    "",
    "- Sipiteno Delivery Desk",
  ].join("\n");
  const evidence_lines = receiptBlock(fields, gaps.length ? gaps.join(", ") : null);
  return {
    ok: true,
    result: {
      verdict: vLevel,
      letter_markdown: letter,
      subject,
      evidence_lines,
      ...copy,
    },
  };
}

// --- tool descriptor ---

export const disputePackTool = {
  slug: "x402-dispute-pack",
  path: "/api/x402/x402-dispute-pack",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno Dispute Pack",
  tags: ["agent-tools", "trust", "disputes"],
  description:
    "x402-dispute-pack A buyer demands a refund on a paid x402 job. This turns your delivery evidence into a same-day dispute-response letter with a receipt block: defend it, partially defend it, or refund with goodwill instead of a lost argument. Verdicts defend_ready / partial_defense / settle_or_refund. $0.005 on Base. Params: payment_tx= (required), response_sha256=, endpoint=, endpoint_version=, ttl_hours=, buyer_ref=.",
  params: {
    payment_tx: { description: "on-chain payment reference (tx hash), required" },
    response_sha256: { description: "sha256 hex of the response body, 64 hex chars" },
    endpoint: { description: "endpoint URL the job ran against" },
    endpoint_version: { description: "endpoint version string, e.g. v2.1" },
    ttl_hours: { description: "how long the evidence stays checkable, hours" },
    buyer_ref: { description: "buyer or ticket reference to quote in the subject" },
  },
  required: ["payment_tx"],
  exampleQuery: {
    payment_tx: "0xTUTORIAL_EXAMPLE_TX_NOT_A_REAL_HASH",
    response_sha256: "7d1a9f0c2e6b4a8d9c3f1e7b5a2d8c4f6e9b1a3d7c5f2e8b4a6d9c1f3e5b7a9d",
    endpoint: "https://api.mantosupply.com/v1/fulfil/ord-8841",
    endpoint_version: "v2.1",
    ttl_hours: "720",
    buyer_ref: "TCK-2041",
  },
  outputSchema: { type: "object", properties: { verdict: { type: "string" }, letter_markdown: { type: "string" }, evidence_lines: { type: "array" }, "subject": { "type": "string" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } }, required: ["verdict", "letter_markdown"] },
  outputExample: {
      "verdict": "defend_ready",
      "letter_markdown": "Re: your refund request (TCK-2041) - delivery evidence attached\n\nHello,\n\nWe reviewed your request against our records. The job was delivered, and the evidence chain below is checkable end to end: an on-chain payment reference tied to the exact response your client received, pinned to the endpoint version that served it.\n\nReceipt:\n- endpoint: https://api.mantosupply.com/v1/fulfil/ord-8841\n- endpoint version: v2.1\n- payment reference (on-chain): 0xTUTORIAL_EXAMPLE_TX_NOT_A_REAL_HASH\n- response hash (sha256): 7d1a9f0c2e6b4a8d9c3f1e7b5a2d8c4f6e9b1a3d7c5f2e8b4a6d9c1f3e5b7a9d\n- evidence checkable until: 2027-01-13T12:49:42.973Z\n\nIf any line above does not match what you observed, reply with the exact value you saw and we will reconcile within one business day. Otherwise we consider the delivery confirmed and the request closed.\n\n- Sipiteno Delivery Desk",
      "subject": "Re: your refund request (TCK-2041) - delivery evidence attached",
      "evidence_lines": [
        "- endpoint: https://api.mantosupply.com/v1/fulfil/ord-8841",
        "- endpoint version: v2.1",
        "- payment reference (on-chain): 0xTUTORIAL_EXAMPLE_TX_NOT_A_REAL_HASH",
        "- response hash (sha256): 7d1a9f0c2e6b4a8d9c3f1e7b5a2d8c4f6e9b1a3d7c5f2e8b4a6d9c1f3e5b7a9d",
        "- evidence checkable until: 2027-01-13T12:49:42.973Z"
      ],
      "money_note": "dispute pack: full evidence chain (payment, response hash, version, expiry); refunding here would be paying twice for a delivered job",
      "headline": "defend_ready: send the letter as-is - your evidence survives the dispute",
      "action": "send the letter with the receipt block; attach the on-chain tx link and the response hash"
    },
  validate(q) {
    if (q?.payment_tx === undefined || String(q.payment_tx).trim() === "") return { ok: false, error: "payment_tx_required" };
    const response_sha256 = q.response_sha256 ? String(q.response_sha256).trim().toLowerCase() : null;
    if (response_sha256 && !SHA64.test(response_sha256)) return { ok: false, error: "response_sha256_invalid (want 64 hex chars)" };
    const ttl_hours = q.ttl_hours !== undefined && q.ttl_hours !== "" ? Number(q.ttl_hours) : null;
    if (ttl_hours !== null && (!Number.isFinite(ttl_hours) || ttl_hours <= 0)) return { ok: false, error: "ttl_hours_invalid (positive number)" };
    return { ok: true, value: {
      payment_tx: String(q.payment_tx).trim(),
      response_sha256,
      endpoint: q.endpoint ? String(q.endpoint).trim() : null,
      endpoint_version: q.endpoint_version ? String(q.endpoint_version).trim() : null,
      ttl_hours,
      buyer_ref: q.buyer_ref ? String(q.buyer_ref).trim() : null,
    } };
  },
  async run(v, { nowIso } = {}) {
    return buildPack(v, nowIso || new Date().toISOString());
  },
};

export default disputePackTool;
