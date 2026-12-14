// x402-delivery-proof: settlement is not delivery. An on-chain x402 tx
// proves payer, asset, amount, time - it does NOT prove the endpoint
// answered or what it returned. Sellers and buyers keep arguing past
// each other because nobody files a delivery-evidence record. This tool
// grades whatever evidence a caller holds (payment tx, response hash,
// endpoint version, expiry) into one canonical receipt draft.
// Verdicts: settlement_only / delivery_linked / full_evidence.
// $0.005 USDC on Base. Preview at the -preview URL.

const SHA64 = /^[0-9a-f]{64}$/;

// --- pure helpers (unit-tested) ---

export function evidenceLevel({ payment_tx, response_sha256, endpoint_version, ttl_hours } = {}) {
  if (!payment_tx) return "no_evidence";
  if (!response_sha256) return "settlement_only";
  if (!endpoint_version || !Number.isFinite(ttl_hours) || ttl_hours <= 0) return "delivery_linked";
  return "full_evidence";
}

export function evidenceScore(level) {
  if (level === "full_evidence") return 100;
  if (level === "delivery_linked") return 75;
  if (level === "settlement_only") return 40;
  return 0;
}

export function missingGaps(level) {
  const byLevel = {
    no_evidence: ["payment_tx"],
    settlement_only: ["response_sha256"],
    delivery_linked: ["endpoint_version", "ttl_hours"],
    full_evidence: [],
  };
  return byLevel[level] || ["payment_tx"];
}

export function expiryIso(nowIso, ttlHours) {
  const t = Date.parse(nowIso);
  if (!Number.isFinite(t) || !Number.isFinite(ttlHours) || ttlHours <= 0) return null;
  return new Date(t + ttlHours * 3600 * 1000).toISOString();
}

export function verdictCopy(level, gaps) {
  const copy = {
    settlement_only: {
      money_note: `delivery proof: you hold an on-chain settlement but no response hash; a dispute over what the caller actually got cannot be settled from the tx alone`,
      headline: "settlement_only: the tx proves payment, not delivery - add the response hash to close the gap",
      action: `hash the response body (sha256) and file it next to the payment reference; missing: ${gaps.join(", ")}`,
    },
    delivery_linked: {
      money_note: "delivery proof: payment and response hash are linked; without an endpoint version and an expiry the pairing decays and cannot be re-checked later",
      headline: "delivery_linked: payment and answer are bound - add version and expiry to make it durable",
      action: `pin the endpoint version and set a checkable TTL; missing: ${gaps.join(", ")}`,
    },
    full_evidence: {
      money_note: "delivery proof: payment reference, response hash, endpoint version and expiry are all filed; this record can survive a dispute",
      headline: "full_evidence: receipt is dispute-ready - payment, answer, version and expiry all checkable",
      action: "store the record and hand its URI to the buyer; re-hash on every delivery if the endpoint is mutable",
    },
  };
  return copy[level];
}

export function buildReceipt(v, nowIso) {
  const level = evidenceLevel(v);
  const gaps = missingGaps(level);
  const expires_at = level === "full_evidence" ? expiryIso(nowIso, v.ttl_hours) : null;
  const record = {
    endpoint: v.endpoint || null,
    endpoint_version: v.endpoint_version || null,
    payment_ref: v.payment_tx || null,
    response_sha256: v.response_sha256 || null,
    issued_at: new Date(Date.parse(nowIso)).toISOString(),
    expires_at,
  };
  const copy = verdictCopy(level, gaps);
  return {
    ok: true,
    result: {
      verdict: level,
      evidence_score: evidenceScore(level),
      missing_gaps: gaps,
      receipt: record,
      ...copy,
    },
  };
}

// --- tool descriptor ---

export const deliveryProofTool = {
  slug: "x402-delivery-proof",
  path: "/api/x402/x402-delivery-proof",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno Delivery Proof",
  tags: ["agent-tools", "trust", "receipts"],
  description:
    "x402-delivery-proof Settlement is not delivery: an on-chain x402 tx proves payment but not what the endpoint returned. Grade your evidence into one canonical dispute-ready receipt: payment reference, response hash, endpoint version, expiry. Verdicts settlement_only / delivery_linked / full_evidence with the exact missing fields. $0.005 on Base. Params: payment_tx= (required), response_sha256=, endpoint=, endpoint_version=, ttl_hours=.",
  params: {
    payment_tx: { description: "on-chain payment reference (tx hash), required" },
    response_sha256: { description: "sha256 hex of the response body, 64 hex chars" },
    endpoint: { description: "endpoint URL the receipt covers" },
    endpoint_version: { description: "endpoint version string, e.g. v5.0" },
    ttl_hours: { description: "how long the pairing stays checkable, hours" },
  },
  required: ["payment_tx"],
  exampleQuery: {
    payment_tx: "0xTUTORIAL_EXAMPLE_TX_NOT_A_REAL_HASH",
    response_sha256: "7d1a9f0c2e6b4a8d9c3f1e7b5a2d8c4f6e9b1a3d7c5f2e8b4a6d9c1f3e5b7a9d",
    endpoint: "https://api.mantosupply.com/v1/fulfil/ord-8841",
    endpoint_version: "v2.1",
    ttl_hours: "720",
  },
  outputSchema: { type: "object", properties: { verdict: { type: "string" }, evidence_score: { type: "number" }, missing_gaps: { type: "array" }, "receipt": { "type": "object" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } }, required: ["verdict"] },
  outputExample: {
      "verdict": "full_evidence",
      "evidence_score": 100,
      "missing_gaps": [],
      "receipt": {
        "endpoint": "https://api.mantosupply.com/v1/fulfil/ord-8841",
        "endpoint_version": "v2.1",
        "payment_ref": "0xTUTORIAL_EXAMPLE_TX_NOT_A_REAL_HASH",
        "response_sha256": "7d1a9f0c2e6b4a8d9c3f1e7b5a2d8c4f6e9b1a3d7c5f2e8b4a6d9c1f3e5b7a9d",
        "issued_at": "2026-12-14T12:49:40.754Z",
        "expires_at": "2027-01-13T12:49:40.754Z"
      },
      "money_note": "delivery proof: payment reference, response hash, endpoint version and expiry are all filed; this record can survive a dispute",
      "headline": "full_evidence: receipt is dispute-ready - payment, answer, version and expiry all checkable",
      "action": "store the record and hand its URI to the buyer; re-hash on every delivery if the endpoint is mutable"
    },
  validate(q) {
    if (q?.payment_tx === undefined || String(q.payment_tx).trim() === "") return { ok: false, error: "payment_tx_required" };
    const payment_tx = String(q.payment_tx).trim();
    const response_sha256 = q.response_sha256 ? String(q.response_sha256).trim().toLowerCase() : null;
    if (response_sha256 && !SHA64.test(response_sha256)) return { ok: false, error: "response_sha256_invalid (want 64 hex chars)" };
    const ttl_hours = q.ttl_hours !== undefined && q.ttl_hours !== "" ? Number(q.ttl_hours) : null;
    if (ttl_hours !== null && (!Number.isFinite(ttl_hours) || ttl_hours <= 0)) return { ok: false, error: "ttl_hours_invalid (positive number)" };
    return { ok: true, value: {
      payment_tx,
      response_sha256,
      endpoint: q.endpoint ? String(q.endpoint).trim() : null,
      endpoint_version: q.endpoint_version ? String(q.endpoint_version).trim() : null,
      ttl_hours,
    } };
  },
  async run(v, { nowIso } = {}) {
    return buildReceipt(v, nowIso || new Date().toISOString());
  },
};

export default deliveryProofTool;
