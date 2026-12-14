// x402-agent-adspend-cost: Google/Facebook-ads-waste analog for agentic
// economy - how much of the agent's ad budget never converts? Effective CPA
// vs target with zero-converting spend share, returning pause_zero_converters
// / cut_wasted_keywords / ads_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function adspendCost(v) {
  const wasted_usd = round2(v.spend_monthly_usd * (v.waste_pct / 100));
  const effective_cpa_usd = round2(v.spend_monthly_usd / v.conversions_per_month);
  let verdict;
  if (v.waste_pct >= 25) verdict = "pause_zero_converters";
  else if (effective_cpa_usd > v.target_cpa_usd * 1.5) verdict = "cut_wasted_keywords";
  else verdict = "ads_healthy";
  const copy = {
    pause_zero_converters: {
      money_note: "ads: a quarter or more of budget goes to keywords and audiences that never converted - that spend is pure leakage",
      action: "pause zero-converting keywords and audiences weekly and move the freed budget to campaigns that hit target CPA",
    },
    cut_wasted_keywords: {
      money_note: "ads: effective CPA is over one and a half times target - the account is buying conversions at a loss",
      action: "cut the bottom keywords by conversion value and rebid on the campaigns that stay under target CPA",
    },
    ads_healthy: {
      money_note: "ads: effective CPA is at or under target and leakage is under control",
      action: "no action needed; re-audit when budget or conversion volume shifts",
    },
  };
  const headline = `${verdict}: ${v.spend_monthly_usd.toFixed(2)} USD/month, effective CPA ${effective_cpa_usd.toFixed(2)} vs target ${v.target_cpa_usd.toFixed(2)}, ${wasted_usd.toFixed(2)} wasted on zero-converting spend`;
  return {
    spend_monthly_usd: v.spend_monthly_usd,
    wasted_usd,
    effective_cpa_usd,
    target_cpa_usd: v.target_cpa_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const adspendCostTool = {
  slug: "x402-agent-adspend-cost",
  path: "/api/x402/x402-agent-adspend-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Adspend Cost",
  tags: ["agent-tools", "growth", "cost"],
  description:
    "x402-agent-adspend-cost: how much of the agent's ad budget never converts? Monthly spend x zero-converting share against target CPA, returning effective CPA and pause_zero_converters / cut_wasted_keywords / ads_healthy. Params: spend_monthly_usd=, conversions_per_month= (required), target_cpa_usd=, waste_pct=. Deterministic math, no ad account, $0.002 on Base.",
  params: {
    spend_monthly_usd: { description: "monthly ad spend, required" },
    conversions_per_month: { description: "tracked conversions per month, required" },
    target_cpa_usd: { description: "target cost per acquisition, default 50" },
    waste_pct: { description: "percent of spend on zero-converting ads 0-100, default 15" },
  },
  required: ["spend_monthly_usd", "conversions_per_month"],
  exampleQuery: {
    spend_monthly_usd: "4000",
    conversions_per_month: "40",
    target_cpa_usd: "50",
    waste_pct: "25",
  },
  outputSchema: { type: "object", properties: { spend_monthly_usd: { type: "number" }, wasted_usd: { type: "number" }, effective_cpa_usd: { type: "number" }, target_cpa_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "effective_cpa_usd", "wasted_usd"] },
  outputExample: {
    spend_monthly_usd: 4000,
    wasted_usd: 1000,
    effective_cpa_usd: 100,
    target_cpa_usd: 50,
    verdict: "pause_zero_converters",
    money_note: "ads: a quarter or more of budget goes to keywords and audiences that never converted - that spend is pure leakage",
    headline: "pause_zero_converters: 4000.00 USD/month, effective CPA 100.00 vs target 50.00, 1000.00 wasted on zero-converting spend",
    action: "pause zero-converting keywords and audiences weekly and move the freed budget to campaigns that hit target CPA",
  },
  validate(q) {
    const spend_monthly_usd = Number(q?.spend_monthly_usd);
    if (!Number.isFinite(spend_monthly_usd) || spend_monthly_usd < 1) return { ok: false, error: "SPEND_MONTHLY_USD_INVALID (number >= 1)" };
    const conversions_per_month = Number(q.conversions_per_month);
    if (!Number.isInteger(conversions_per_month) || conversions_per_month < 1) return { ok: false, error: "CONVERSIONS_PER_MONTH_INVALID (integer >= 1)" };
    const target_cpa_usd = q.target_cpa_usd !== undefined && q.target_cpa_usd !== "" ? Number(q.target_cpa_usd) : 50;
    if (!Number.isFinite(target_cpa_usd) || target_cpa_usd <= 0) return { ok: false, error: "TARGET_CPA_USD_INVALID (positive number)" };
    const waste_pct = q.waste_pct !== undefined && q.waste_pct !== "" ? Number(q.waste_pct) : 15;
    if (!Number.isFinite(waste_pct) || waste_pct < 0 || waste_pct > 100) return { ok: false, error: "WASTE_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { spend_monthly_usd, conversions_per_month, target_cpa_usd, waste_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return adspendCost(w.value);
  },
};

export default adspendCostTool;
