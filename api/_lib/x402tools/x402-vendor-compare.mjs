// x402-vendor-compare: buyer-side agentic discovery - an agent holds two
// candidate paid tools for the same job and must pick one. Per-vendor price,
// verified-receipt pct, dispute count and uptime go in as ordered fields;
// each vendor gets a price_score, a reliability score and a weighted total,
// with a pick_a / pick_b / tie verdict, margin and reasons. Deterministic
// math, no network. $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

export function round3(x) {
  return Math.round(x * 1000) / 1000;
}

export function vendorScore({ price, min_price, verified, disputes, uptime } = {}, price_weight = 0.4) {
  const pw = Number(price_weight);
  const price_score = Number(price) > 0 ? Number(min_price) / Number(price) : 0;
  const reliability =
    0.6 * (Number(verified) / 100) +
    0.25 * (Number(uptime) / 100) -
    0.15 * Math.min(1, Number(disputes) / 50);
  const total = pw * price_score + (1 - pw) * reliability;
  return { price_score, reliability, total };
}

export function winnerLines(winner, f, price_weight = 0.4) {
  const a = winner === "a";
  const low = Math.min(f.price_a, f.price_b);
  const high = Math.max(f.price_a, f.price_b);
  const lines = [];
  if ((a && f.price_a < f.price_b) || (!a && f.price_b < f.price_a)) {
    const pct = Math.round(((high - low) / high) * 100);
    lines.push(`vendor ${winner} cheaper by ${pct}% ($${low} vs $${high} per call)`);
  }
  const vW = a ? f.verified_a : f.verified_b;
  const vL = a ? f.verified_b : f.verified_a;
  if (vW > vL) lines.push(`vendor ${winner} more checkable receipts (${vW}% vs ${vL}%)`);
  const dW = a ? f.disputes_a : f.disputes_b;
  const dL = a ? f.disputes_b : f.disputes_a;
  if (dW < dL) lines.push(`vendor ${winner} fewer disputes (${dW} vs ${dL})`);
  const uW = a ? f.uptime_a : f.uptime_b;
  const uL = a ? f.uptime_b : f.uptime_a;
  if (uW > uL) lines.push(`vendor ${winner} better uptime (${uW}% vs ${uL}%)`);
  while (lines.length < 2) {
    lines.push(lines.length === 0
      ? `weighted score favors vendor ${winner} at price_weight ${price_weight}`
      : `vendor ${winner} leads the combined total without a clean sweep on one metric`);
  }
  return lines.slice(0, 3);
}

export function tieLines(f) {
  const lines = [];
  if (f.price_a === f.price_b) lines.push(`price identical: $${f.price_a} per call from both vendors`);
  if (f.verified_a === f.verified_b) lines.push(`receipts identical: ${f.verified_a}% verified on both vendors`);
  if (f.disputes_a === f.disputes_b) lines.push(`disputes identical: ${f.disputes_a} on both vendors`);
  if (f.uptime_a === f.uptime_b) lines.push(`uptime identical: ${f.uptime_a}% on both vendors`);
  while (lines.length < 2) {
    lines.push(lines.length === 0
      ? "totals land within the tie margin (|delta| < 0.02)"
      : "either vendor is defensible - split on terms this score does not track");
  }
  return lines.slice(0, 3);
}

export function compareVendors(f = {}) {
  const pw = Number(f.price_weight ?? 0.4);
  const minPrice = Math.min(f.price_a, f.price_b);
  const sa = vendorScore({ price: f.price_a, min_price: minPrice, verified: f.verified_a, disputes: f.disputes_a, uptime: f.uptime_a }, pw);
  const sb = vendorScore({ price: f.price_b, min_price: minPrice, verified: f.verified_b, disputes: f.disputes_b, uptime: f.uptime_b }, pw);
  const marginRaw = Math.abs(sa.total - sb.total);
  const verdict = marginRaw < 0.02 ? "tie" : sa.total > sb.total ? "pick_a" : "pick_b";
  const winner = verdict === "tie" ? "tie" : verdict === "pick_a" ? "a" : "b";
  const scores_a = { price_score: round3(sa.price_score), reliability: round3(sa.reliability), total: round3(sa.total) };
  const scores_b = { price_score: round3(sb.price_score), reliability: round3(sb.reliability), total: round3(sb.total) };
  const reasons_lines = verdict === "tie" ? tieLines(f) : winnerLines(winner, f, pw);
  const copy = compareCopy(verdict, { winner, ta: scores_a.total, tb: scores_b.total, price_weight: pw });
  return {
    verdict,
    winner,
    margin: round3(marginRaw),
    scores_a,
    scores_b,
    money_note: copy.money_note,
    headline: copy.headline,
    action: copy.action,
    reasons_lines,
  };
}

export function compareCopy(verdict, { winner = "a", ta = 0, tb = 0, price_weight = 0.4 } = {}) {
  const pw = Number(price_weight);
  const loser = winner === "a" ? "b" : "a";
  if (verdict === "tie") {
    return {
      money_note: "vendor compare: the two tools score within the tie margin - spend the saved vetting round on terms this score does not track",
      headline: `tie (${ta} vs ${tb}): totals land within 0.02 at price_weight ${pw} - no clear winner`,
      action: "pick either vendor on non-scored terms (latency, refund policy), then re-run the compare once receipts accumulate",
    };
  }
  return {
    money_note: `vendor compare: every future call pays the gap - routing to vendor ${winner} locks the cheaper-or-safer option instead of relitigating the choice per job`,
    headline: `pick_${winner} (${ta} vs ${tb}): vendor ${winner} wins the weighted score - route the job to vendor ${winner}`,
    action: `route paid calls to vendor ${winner}; re-run x402-vendor-compare before renewing or if vendor ${loser} posts better receipts`,
  };
}

export function buildCompare(v) {
  return compareVendors(v);
}

// --- tool object ---

const exampleValue = {
  price_a: 0.004,
  price_b: 0.007,
  verified_a: 88,
  verified_b: 72,
  disputes_a: 3,
  disputes_b: 14,
  uptime_a: 99.5,
  uptime_b: 96.8,
  price_weight: 0.35,
};

export const vendorCompareTool = {
  slug: "x402-vendor-compare",
  path: "/api/x402/x402-vendor-compare",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Vendor Compare",
  tags: ["agent-tools", "discovery", "buyer-side"],
  description:
    "x402 vendor compare: Agentic buyer-side discovery: x402-vendor-compare picks between two candidate paid tools for one job. Per-vendor price, receipts pct, disputes and uptime in; each vendor gets price_score, reliability, total, a pick_a / pick_b / tie verdict, margin and reasons. Deterministic math, no network. $0.002 on Base. Params: price_a=, price_b=, verified_a=, verified_b=, disputes_a=, disputes_b=, uptime_a=, uptime_b=, price_weight= (default 0.4).",
  params: {
    price_a: { description: "vendor A price per call in USDC, required, > 0" },
    price_b: { description: "vendor B price per call in USDC, required, > 0" },
    verified_a: { description: "vendor A pct of calls with checkable receipts, 0-100 integer, required" },
    verified_b: { description: "vendor B pct of calls with checkable receipts, 0-100 integer, required" },
    disputes_a: { description: "vendor A dispute count, non-negative integer, required" },
    disputes_b: { description: "vendor B dispute count, non-negative integer, required" },
    uptime_a: { description: "vendor A uptime pct, 50-100, required" },
    uptime_b: { description: "vendor B uptime pct, 50-100, required" },
    price_weight: { description: "weight on price vs reliability, 0-1, default 0.4" },
  },
  required: ["price_a", "price_b", "verified_a", "verified_b", "disputes_a", "disputes_b", "uptime_a", "uptime_b"],
  exampleQuery: {
    price_a: "0.004",
    price_b: "0.007",
    verified_a: "88",
    verified_b: "72",
    disputes_a: "3",
    disputes_b: "14",
    uptime_a: "99.5",
    uptime_b: "96.8",
    price_weight: "0.35",
  },
  outputSchema: {
    type: "object",
    properties: {
      verdict: { type: "string" },
      winner: { type: "string" },
      margin: { type: "number" },
      scores_a: { type: "object" },
      scores_b: { type: "object" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      reasons_lines: { type: "array" },
    },
    required: ["verdict", "winner", "margin", "scores_a", "scores_b", "money_note", "headline", "action", "reasons_lines"],
  },
  outputExample: buildCompare(exampleValue),
  validate(q) {
    const kinds = {
      price_a: "price", price_b: "price",
      verified_a: "verified", verified_b: "verified",
      disputes_a: "disputes", disputes_b: "disputes",
      uptime_a: "uptime", uptime_b: "uptime",
    };
    for (const [name, kind] of Object.entries(kinds)) {
      const e = fieldError(q, name, kind);
      if (e) return { ok: false, error: e };
    }
    if (q.price_weight !== undefined) {
      const e = fieldError(q, "price_weight", "weight");
      if (e) return { ok: false, error: e };
    }
    return { ok: true, value: {
      price_a: Number(q.price_a),
      price_b: Number(q.price_b),
      verified_a: Number(q.verified_a),
      verified_b: Number(q.verified_b),
      disputes_a: Number(q.disputes_a),
      disputes_b: Number(q.disputes_b),
      uptime_a: Number(q.uptime_a),
      uptime_b: Number(q.uptime_b),
      price_weight: q.price_weight === undefined ? 0.4 : Number(q.price_weight),
    } };
  },
  async run(v) {
    return buildCompare(v);
  },
};

function fieldError(q, name, kind) {
  const U = name.toUpperCase();
  if (q?.[name] === undefined) return `${U}_REQUIRED`;
  const parts = String(q[name]).split(",");
  if (parts.length !== 1) return `${U}_CSV_COUNT (pass one value, no commas)`;
  const n = Number(parts[0]);
  if (!Number.isFinite(n)) return `${U}_NOT_NUMERIC`;
  if ((kind === "verified" || kind === "disputes") && Math.round(n) !== n) return `${U}_NOT_INTEGER (whole number)`;
  if (kind === "price" && n <= 0) return `${U}_RANGE (must be > 0)`;
  if (kind === "verified" && (n < 0 || n > 100)) return `${U}_RANGE (0-100 integer)`;
  if (kind === "disputes" && n < 0) return `${U}_RANGE (non-negative integer)`;
  if (kind === "uptime" && (n < 50 || n > 100)) return `${U}_RANGE (50-100)`;
  if (kind === "weight" && (n < 0 || n > 1)) return `${U}_RANGE (0-1)`;
  return null;
}

export default vendorCompareTool;
