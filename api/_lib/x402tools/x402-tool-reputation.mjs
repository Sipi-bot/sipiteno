// x402-tool-reputation: a tool-level reputation score for x402 paid tools -
// the x402 Foundation names tool reputation and agentic discovery as unsolved
// at the protocol layer (search is not solved by HTTP either). One call grades
// ONE tool from the buyer's observed track record: calls made, verified
// results, disputes opened/lost, voluntary refunds and price vs category
// median, with a score, flags and a verdict: reputable / unproven / avoid.
// $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

export function repScore({ calls_made, calls_verified, disputes_opened, disputes_lost, refunds_voluntary, price_usd, category_median_usd } = {}) {
  const made = Number(calls_made) || 0;
  const verified = Number(calls_verified) || 0;
  const opened = Number(disputes_opened) || 0;
  const lost = Number(disputes_lost) || 0;
  const refunds = Number(refunds_voluntary) || 0;
  const price = Number(price_usd) || 0;
  const median = category_median_usd === undefined || category_median_usd === "" ? 0.002 : Number(category_median_usd);

  let score = 100;
  const flags = [];

  const verifiedRatio = made > 0 ? verified / made : 0;
  if (verifiedRatio < 0.5) score -= 25;
  else if (verifiedRatio < 0.9) score -= 10;
  else flags.push("verified_90");

  if (lost === 0) flags.push("no_lost_disputes");
  score -= Math.min(45, lost * 12);

  const disputeRate = made > 0 ? opened / made : 0;
  if (disputeRate > 0.05) score -= 20;
  else if (disputeRate <= 0.02) flags.push("dispute_rate_low");

  const refundRate = made > 0 ? refunds / made : 0;
  if (refundRate <= 0.02) flags.push("refund_rate_low");
  else score -= Math.min(10, refunds * 2);

  if (price <= median) flags.push("price_fair");
  else score -= 8;

  score = Math.max(0, Math.min(100, Math.round(score)));
  const total = 5; // flags currently set above: verified_90, no_lost_disputes, dispute_rate_low, refund_rate_low, price_fair
  const passed = flags.filter(Boolean).length;
  return { score, flags, total, passed };
}

export function repVerdict(score, { calls_made, calls_verified, disputes_lost } = {}) {
  const made = Number(calls_made) || 0;
  const verified = Number(calls_verified) || 0;
  const lost = Number(disputes_lost) || 0;
  const verifiedRatio = made > 0 ? verified / made : 0;
  if (score >= 85 && lost === 0 && verifiedRatio >= 0.9) return "reputable";
  if (score >= 60) return "unproven";
  return "avoid";
}

export function repCopy(verdict, score) {
  const copy = {
    reputable: {
      money_note: "tool reputation: the observed track record is clean - paying this tool again costs less than vetting a replacement",
      headline: `reputable (${score}/100): call this tool - verified results dominate, no disputes were lost and the price is fair`,
      action: "proceed with paid calls; re-score after any dispute or price change",
    },
    unproven: {
      money_note: "tool reputation: workable but unproven - cap exposure per call instead of walking away",
      headline: `unproven (${score}/100): use with caps - some calls did not verify cleanly or the record is thin`,
      action: "limit per-call value, verify every result, and re-score after 30 more calls",
    },
    avoid: {
      money_note: "tool reputation: the history shows lost disputes or mostly unverified calls - a cheaper alternative costs less than a recovery",
      headline: `avoid (${score}/100): do not pay unescrowed - lost disputes or unverified calls dominate`,
      action: "demand verified-result terms or a payment-hold before any paid call, or pick another tool",
    },
  };
  return copy[verdict];
}

export function buildReputation(v) {
  const { score, flags, total, passed } = repScore(v);
  const verdict = repVerdict(score, v);
  const copy = repCopy(verdict, score);
  const made = Number(v.calls_made) || 0;
  const verified = Number(v.calls_verified) || 0;
  const opened = Number(v.disputes_opened) || 0;
  const lost = Number(v.disputes_lost) || 0;
  const refunds = Number(v.refunds_voluntary) || 0;
  const price = Number(v.price_usd) || 0;
  const median = v.category_median_usd === undefined || v.category_median_usd === "" ? 0.002 : Number(v.category_median_usd);
  const r1 = (x) => Math.round(x * 1000) / 10;
  const record_lines = [
    `- calls made: ${made}`,
    `- calls verified: ${verified} (${made ? r1(verified / made) : 0}%)`,
    `- disputes opened: ${opened} (${made ? r1(opened / made) : 0}%)`,
    `- disputes lost: ${lost}`,
    `- voluntary refunds: ${refunds}`,
    `- price: $${price} vs category median $${median} | score: ${score}/100 (${passed}/${total} flags)`,
  ];
  return {
    verdict,
    score,
    flags,
    money_note: copy.money_note,
    headline: copy.headline,
    action: copy.action,
    record_lines,
  };
}

// --- tool object ---

export const toolReputationTool = {
  slug: "x402-tool-reputation",
  path: "/api/x402/x402-tool-reputation",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Tool Reputation",
  tags: ["agent-tools", "trust", "reputation"],
  description:
    "x402 tool reputation score: Per x402 Foundation, tool reputation is NOT solved at the protocol layer. x402-tool-reputation grades ONE paid tool from the buyer's history: calls made, verified results, disputes opened/lost, refunds, price vs median. Score 0-100, flags, verdict reputable / unproven / avoid. Deterministic, no account. $0.002 on Base. Params: calls_made=, calls_verified=, disputes_opened=, disputes_lost=, refunds_voluntary=, price_usd=, category_median_usd=.",
  params: {
    calls_made: { description: "paid calls the buyer made to this tool in the scoring window, required" },
    calls_verified: { description: "calls whose result the buyer verified" },
    disputes_opened: { description: "calls the buyer disputed" },
    disputes_lost: { description: "disputes resolved against the buyer (tool kept the money)" },
    refunds_voluntary: { description: "refunds the tool issued without a dispute" },
    price_usd: { description: "current price per call in USD" },
    category_median_usd: { description: "median price for this tool category, defaults to 0.002" },
  },
  required: ["calls_made", "calls_verified", "disputes_opened", "disputes_lost", "refunds_voluntary", "price_usd"],
  exampleQuery: {
    calls_made: "200",
    calls_verified: "170",
    disputes_opened: "2",
    disputes_lost: "0",
    refunds_voluntary: "2",
    price_usd: "0.0025",
    category_median_usd: "0.003",
  },
  outputSchema: { type: "object", properties: { verdict: { type: "string" }, score: { type: "number" }, flags: { type: "array" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" }, "record_lines": { "type": "array" } }, required: ["verdict", "score"] },
  outputExample: {
      "verdict": "unproven",
      "score": 90,
      "flags": [
        "no_lost_disputes",
        "dispute_rate_low",
        "refund_rate_low",
        "price_fair"
      ],
      "money_note": "tool reputation: workable but unproven - cap exposure per call instead of walking away",
      "headline": "unproven (90/100): use with caps - some calls did not verify cleanly or the record is thin",
      "action": "limit per-call value, verify every result, and re-score after 30 more calls",
      "record_lines": [
        "- calls made: 200",
        "- calls verified: 170 (85%)",
        "- disputes opened: 2 (1%)",
        "- disputes lost: 0",
        "- voluntary refunds: 2",
        "- price: $0.0025 vs category median $0.003 | score: 90/100 (4/5 flags)"
      ]
    },
  validate(q) {
    for (const k of ["calls_made", "calls_verified", "disputes_opened", "disputes_lost", "refunds_voluntary"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const n = Number(q[k]);
      if (!Number.isFinite(n) || n < 0 || Math.round(n) !== n) return { ok: false, error: `${k}_invalid (non-negative integer)` };
    }
    if (q.price_usd === undefined) return { ok: false, error: "price_usd_required" };
    const price = Number(q.price_usd);
    if (!Number.isFinite(price) || price <= 0) return { ok: false, error: "price_usd_invalid (must be a number greater than 0)" };
    if (q.category_median_usd !== undefined && q.category_median_usd !== "") {
      const m = Number(q.category_median_usd);
      if (!Number.isFinite(m) || m <= 0) return { ok: false, error: "category_median_usd_invalid (must be a number greater than 0)" };
    }
    const made = Number(q.calls_made);
    if (made <= 0) return { ok: false, error: "calls_made_invalid (must be at least 1)" };
    if (Number(q.calls_verified) > made) return { ok: false, error: "calls_verified_invalid (cannot exceed calls_made)" };
    if (Number(q.disputes_opened) > made) return { ok: false, error: "disputes_opened_invalid (cannot exceed calls_made)" };
    if (Number(q.disputes_lost) > Number(q.disputes_opened)) return { ok: false, error: "disputes_lost_invalid (cannot exceed disputes_opened)" };
    return { ok: true, value: {
      calls_made: made,
      calls_verified: Number(q.calls_verified),
      disputes_opened: Number(q.disputes_opened),
      disputes_lost: Number(q.disputes_lost),
      refunds_voluntary: Number(q.refunds_voluntary),
      price_usd: price,
      ...(q.category_median_usd !== undefined && q.category_median_usd !== "" ? { category_median_usd: Number(q.category_median_usd) } : {}),
    } };
  },
  async run(v) {
    return buildReputation(v);
  },
};

export default toolReputationTool;
