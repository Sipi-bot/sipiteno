// x402-seller-standing: a verifiable seller reputation score for x402 job
// history - delivered jobs, disputes, lost disputes, voluntary refunds, and
// how many delivered jobs carry a complete evidence record. One call answers
// "can a buyer rely on this seller" with a score, flags and a verdict:
// trusted / watch / risky. $0.005 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

export function standingScore({ delivered_jobs, disputed_jobs, disputes_lost, voluntary_refunds, evidence_complete_jobs } = {}) {
  const delivered = Number(delivered_jobs) || 0;
  const disputed = Number(disputed_jobs) || 0;
  const lost = Number(disputes_lost) || 0;
  const refunds = Number(voluntary_refunds) || 0;
  const evidence = Number(evidence_complete_jobs) || 0;

  let score = 100;
  const flags = [];

  const disputeRate = delivered > 0 ? disputed / delivered : 0;
  if (disputeRate <= 0.02) flags.push("dispute_rate_low");
  if (disputeRate > 0.02 && disputeRate <= 0.08) score -= 15;
  if (disputeRate > 0.08) score -= 30;

  if (lost === 0) flags.push("no_lost_disputes");
  const lostRate = delivered > 0 ? lost / delivered : 0;
  score -= Math.min(40, lost * 10 + (lostRate > 0.05 ? 10 : 0));

  const refundRate = delivered > 0 ? refunds / delivered : 0;
  if (refundRate <= 0.02) flags.push("refund_rate_low");
  else score -= Math.min(10, refunds * 2);

  if (delivered > 0 && evidence <= delivered) {
    const evRatio = evidence / delivered;
    if (evRatio >= 0.9) flags.push("evidence_complete_90");
    if (evRatio < 0.5) score -= 10;
  }
  if (delivered >= 100) flags.push("volume_100_plus");

  score = Math.max(0, Math.min(100, Math.round(score)));
  const total = 5; // flags currently set above: dispute_rate_low, no_lost_disputes, refund_rate_low, evidence_complete_90, volume_100_plus
  const passed = flags.filter(Boolean).length;
  return { score, flags, total, passed };
}

export function standingVerdict(score, { delivered_jobs, disputes_lost } = {}) {
  const delivered = Number(delivered_jobs) || 0;
  const lost = Number(disputes_lost) || 0;
  const lostRate = delivered > 0 ? lost / delivered : 0;
  if (score >= 85 && lost === 0 && delivered >= 50) return "trusted";
  if (score >= 60 && lostRate <= 0.1) return "watch";
  return "risky";
}

export function standingCopy(verdict, score) {
  const copy = {
    trusted: {
      money_note: "seller standing: the dispute history is clean enough that a buyer wire costs less than another vendor-vetting round",
      headline: `trusted (${score}/100): rely on this seller - disputes exist but none were lost and the records hold up`,
      action: "proceed with paid jobs; keep requiring evidence-complete receipts on high-value jobs",
    },
    watch: {
      money_note: "seller standing: workable but unproven - cap exposure per job instead of walking away",
      headline: `watch (${score}/100): use with caps - some disputes did not resolve cleanly`,
      action: "limit per-job value, require delivery evidence on every job, and re-score after 30 days",
    },
    risky: {
      money_note: "seller standing: the history shows lost disputes or thin records - an escrowed or held settlement is cheaper than a recovery",
      headline: `risky (${score}/100): do not wire unescrowed - lost disputes or thin records dominate`,
      action: "demand a payment-hold or evidence-complete terms before any paid job, or pick another seller",
    },
  };
  return copy[verdict];
}

export function buildStanding(v) {
  const { score, flags, total, passed } = standingScore(v);
  const verdict = standingVerdict(score, v);
  const copy = standingCopy(verdict, score);
  const lost = Number(v.disputes_lost) || 0;
  const delivered = Number(v.delivered_jobs) || 0;
  const disputed = Number(v.disputed_jobs) || 0;
  const record_lines = [
    `- delivered jobs: ${delivered}`,
    `- disputed jobs: ${disputed} (${delivered ? Math.round(disputed / delivered * 1000) / 10 : 0}%)`,
    `- disputes lost: ${lost}`,
    `- voluntary refunds: ${v.voluntary_refunds || 0}`,
    `- evidence-complete jobs: ${v.evidence_complete_jobs || 0}`,
    `- score: ${score}/100 (${passed}/${total} flags)`,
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

export const sellerStandingTool = {
  slug: "x402-seller-standing",
  path: "/api/x402/x402-seller-standing",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno Seller Standing",
  tags: ["agent-tools", "trust", "reputation"],
  description:
    "x402 seller standing score: Before a buyer wires an agent seller, x402-seller-standing scores the seller's job history: delivered jobs, disputes, lost disputes, voluntary refunds and evidence-complete receipts in one call. Score 0-100 with flags (no_lost_disputes, evidence_complete_90) and a verdict trusted / watch / risky. Deterministic math, no account. $0.005 on Base. Params: delivered_jobs= (required), disputed_jobs=, disputes_lost=, voluntary_refunds=, evidence_complete_jobs=.",
  params: {
    delivered_jobs: { description: "jobs delivered in the scoring window, required" },
    disputed_jobs: { description: "jobs the buyer disputed" },
    disputes_lost: { description: "disputes the seller lost" },
    voluntary_refunds: { description: "refunds issued without a dispute" },
    evidence_complete_jobs: { description: "delivered jobs carrying a complete evidence record" },
  },
  required: ["delivered_jobs", "disputed_jobs", "disputes_lost", "voluntary_refunds", "evidence_complete_jobs"],
  exampleQuery: {
    delivered_jobs: "240",
    disputed_jobs: "3",
    disputes_lost: "0",
    voluntary_refunds: "1",
    evidence_complete_jobs: "230",
  },
  outputSchema: { type: "object", properties: { verdict: { type: "string" }, score: { type: "number" }, flags: { type: "array" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" }, "record_lines": { "type": "array" } }, required: ["verdict", "score"] },
  outputExample: {
      "verdict": "trusted",
      "score": 100,
      "flags": [
        "dispute_rate_low",
        "no_lost_disputes",
        "refund_rate_low",
        "evidence_complete_90",
        "volume_100_plus"
      ],
      "money_note": "seller standing: the dispute history is clean enough that a buyer wire costs less than another vendor-vetting round",
      "headline": "trusted (100/100): rely on this seller - disputes exist but none were lost and the records hold up",
      "action": "proceed with paid jobs; keep requiring evidence-complete receipts on high-value jobs",
      "record_lines": [
        "- delivered jobs: 240",
        "- disputed jobs: 3 (1.3%)",
        "- disputes lost: 0",
        "- voluntary refunds: 1",
        "- evidence-complete jobs: 230",
        "- score: 100/100 (5/5 flags)"
      ]
    },
  validate(q) {
    for (const k of ["delivered_jobs", "disputed_jobs", "disputes_lost", "voluntary_refunds", "evidence_complete_jobs"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const n = Number(q[k]);
      if (!Number.isFinite(n) || n < 0 || Math.round(n) !== n) return { ok: false, error: `${k}_invalid (non-negative integer)` };
    }
    const delivered = Number(q.delivered_jobs);
    if (delivered <= 0) return { ok: false, error: "delivered_jobs_invalid (must be at least 1)" };
    if (Number(q.disputed_jobs) > delivered) return { ok: false, error: "disputed_jobs_invalid (cannot exceed delivered_jobs)" };
    if (Number(q.disputes_lost) > Number(q.disputed_jobs)) return { ok: false, error: "disputes_lost_invalid (cannot exceed disputed_jobs)" };
    if (Number(q.evidence_complete_jobs) > delivered) return { ok: false, error: "evidence_complete_jobs_invalid (cannot exceed delivered_jobs)" };
    return { ok: true, value: {
      delivered_jobs: delivered,
      disputed_jobs: Number(q.disputed_jobs),
      disputes_lost: Number(q.disputes_lost),
      voluntary_refunds: Number(q.voluntary_refunds),
      evidence_complete_jobs: Number(q.evidence_complete_jobs),
    } };
  },
  async run(v) {
    return buildStanding(v);
  },
};

export default sellerStandingTool;
