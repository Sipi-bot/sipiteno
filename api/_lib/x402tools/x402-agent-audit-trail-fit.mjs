// x402-agent-audit-trail-fit: should you keep signed audit trails for agent
// payments (AgentCore-style proven records)? The dispute recovery a trail
// wins versus the storage bill and a verdict, returning keep_trails /
// trim_trails / drop_trails.

const round2 = (n) => Math.round(n * 100) / 100;

function agentAuditTrailFit(v) {
  const disputes_month = Math.round(v.payments_month * v.dispute_rate_pct / 100);
  const won_extra_month = round2(disputes_month * v.win_rate_uplift_pct / 100);
  const recovered_month_usd = round2(won_extra_month * v.avg_dispute_cost_usd);
  let verdict;
  if (recovered_month_usd > 2 * v.storage_cost_usd_month) verdict = "keep_trails";
  else if (v.storage_cost_usd_month > 2 * recovered_month_usd) verdict = "drop_trails";
  else verdict = "trim_trails";
  const copy = {
    keep_trails: {
      money_note:
        "agent audit trail fit: the disputes a signed trail wins are worth at least twice the storage bill - every record is a prepaid lawyer",
      action:
        "sign and store a trail for every agent payment, hash the payload so both sides can prove what was agreed, and re-run this tool after the first dispute cycle with real win rates",
    },
    trim_trails: {
      money_note:
        "agent audit trail fit: recovered disputes and storage cost are within 2x of each other - keep trails where disputes actually happen, drop them where they do not",
      action:
        "keep full trails on high-ticket flows, sample or shorten retention on low-ticket flows, and re-run this tool per product line for a sharper split",
    },
    drop_trails: {
      money_note:
        "agent audit trail fit: the storage bill is at least twice the disputes a trail would recover - at this volume and dispute rate, provenance costs more than it saves",
      action:
        "keep only the minimum records your processor and regulators require, revisit when average ticket size or dispute rate rises, and re-run this tool quarterly",
    },
  };
  const headline = `agent audit trail fit: ${v.payments_month} payments/month at a ${v.dispute_rate_pct}% dispute rate gives ${disputes_month} disputes; a trail that lifts win rates ${v.win_rate_uplift_pct}% recovers ${recovered_month_usd} USD/month against ${v.storage_cost_usd_month} USD of storage`;
  return {
    disputes_month,
    won_extra_month,
    recovered_month_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "disputes_month = payments_month * dispute_rate_pct/100 (rounded); won_extra_month = disputes_month * win_rate_uplift_pct/100; recovered_month_usd = won_extra_month * avg_dispute_cost_usd; verdict = keep_trails if recovered_month_usd > 2*storage_cost_usd_month, drop_trails if storage_cost_usd_month > 2*recovered_month_usd, else trim_trails.",
  };
}

export const agentAuditTrailFitTool = {
  slug: "x402-agent-audit-trail-fit",
  path: "/api/x402/x402-agent-audit-trail-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Audit Trail Fit",
  tags: ["agent-tools", "payments", "cost"],
  description:
    "x402-agent-audit-trail-fit: should you keep signed audit trails for agent payments? The dispute recovery a proven record wins versus the storage bill and a verdict, returning keep_trails / trim_trails / drop_trails. Params: payments_month=, dispute_rate_pct=, avg_dispute_cost_usd=, win_rate_uplift_pct=, storage_cost_usd_month= (required). Deterministic math, no account, $0.002 on Base.",
  params: {
    payments_month: { description: "agent payments you process per month, required" },
    dispute_rate_pct: { description: "percent of payments that end in a dispute or refund fight, 0-100, required" },
    avg_dispute_cost_usd: { type: "number", description: "USD average value of one dispute or refund fight, required" },
    win_rate_uplift_pct: { description: "extra disputes won with a signed trail versus without, 0-100, required" },
    storage_cost_usd_month: { description: "USD monthly cost of storing signed trails, required" },
  },
  required: [
    "payments_month",
    "dispute_rate_pct",
    "avg_dispute_cost_usd",
    "win_rate_uplift_pct",
    "storage_cost_usd_month",
  ],
  exampleQuery: {
    payments_month: "5000",
    dispute_rate_pct: "2",
    avg_dispute_cost_usd: "220",
    win_rate_uplift_pct: "30",
    storage_cost_usd_month: "400",
  },
  outputSchema: {
    type: "object",
    properties: {
      disputes_month: { type: "number" },
      won_extra_month: { type: "number" },
      recovered_month_usd: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["verdict", "recovered_month_usd"],
  },
  outputExample: {
    disputes_month: 100,
    won_extra_month: 30,
    recovered_month_usd: 6600,
    verdict: "keep_trails",
    money_note:
      "agent audit trail fit: the disputes a signed trail wins are worth at least twice the storage bill - every record is a prepaid lawyer",
    headline:
      "agent audit trail fit: 5000 payments/month at a 2% dispute rate gives 100 disputes; a trail that lifts win rates 30% recovers 6600 USD/month against 400 USD of storage",
    action:
      "sign and store a trail for every agent payment, hash the payload so both sides can prove what was agreed, and re-run this tool after the first dispute cycle with real win rates",
    formula_note:
      "disputes_month = payments_month * dispute_rate_pct/100 (rounded); won_extra_month = disputes_month * win_rate_uplift_pct/100; recovered_month_usd = won_extra_month * avg_dispute_cost_usd; verdict = keep_trails if recovered_month_usd > 2*storage_cost_usd_month, drop_trails if storage_cost_usd_month > 2*recovered_month_usd, else trim_trails.",
  },
  validate(q) {
    const payments_month = Number(q?.payments_month);
    if (!Number.isInteger(payments_month) || payments_month < 0) return { ok: false, error: "PAYMENTS_MONTH_INVALID (integer >= 0)" };
    const dispute_rate_pct = Number(q?.dispute_rate_pct);
    if (!Number.isFinite(dispute_rate_pct) || dispute_rate_pct < 0 || dispute_rate_pct > 100) return { ok: false, error: "DISPUTE_RATE_PCT_INVALID (number 0-100)" };
    const avg_dispute_cost_usd = Number(q?.avg_dispute_cost_usd);
    if (!Number.isFinite(avg_dispute_cost_usd) || avg_dispute_cost_usd < 0) return { ok: false, error: "AVG_DISPUTE_COST_USD_INVALID (number >= 0)" };
    const win_rate_uplift_pct = Number(q?.win_rate_uplift_pct);
    if (!Number.isFinite(win_rate_uplift_pct) || win_rate_uplift_pct < 0 || win_rate_uplift_pct > 100) return { ok: false, error: "WIN_RATE_UPLIFT_PCT_INVALID (number 0-100)" };
    const storage_cost_usd_month = Number(q?.storage_cost_usd_month);
    if (!Number.isFinite(storage_cost_usd_month) || storage_cost_usd_month < 0) return { ok: false, error: "STORAGE_COST_USD_MONTH_INVALID (number >= 0)" };
    return {
      ok: true,
      value: {
        payments_month,
        dispute_rate_pct,
        avg_dispute_cost_usd,
        win_rate_uplift_pct,
        storage_cost_usd_month,
      },
    };
  },
  run(v) {
    const check = agentAuditTrailFitTool.validate(v);
    if (!check.ok) throw new Error(check.error);
    return agentAuditTrailFit(check.value);
  },
};
