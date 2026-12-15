// x402-payer-risk-cost: how risky is your agent payer base? Concentration of
// the top payer, repeat-payer share and a verdict with the next move,
// returning diversify / nurture_repeat / payer_base_healthy.

const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round(n * 100) / 100;

function payerRisk(v) {
  const concentration_pct = round1((v.top_payer_volume_usd / v.total_volume_usd) * 100);
  const repeat_share_pct = round1((v.repeat_payers / v.payers_count) * 100);
  let verdict;
  if (concentration_pct > 60) verdict = "diversify";
  else if (repeat_share_pct < 40) verdict = "nurture_repeat";
  else verdict = "payer_base_healthy";
  const copy = {
    diversify: {
      money_note: "payer: one wallet walking away deletes most of your revenue - concentration above 60 percent is a single point of failure",
      action: "list on two more discovery channels this week and price a second tool family for a different payer profile",
    },
    nurture_repeat: {
      money_note: "payer: under 40 percent repeat share means acquisition is outrunning retention - the second payment is where margin lives",
      action: "add a free preview endpoint and a follow-up tool in the same niche so first-time payers have a reason to return",
    },
    payer_base_healthy: {
      money_note: "payer: concentration is moderate and repeat share holds",
      action: "no action needed; re-check monthly",
    },
  };
  const headline = `${verdict}: top payer ${concentration_pct}% of ${v.total_volume_usd} USD, repeat share ${repeat_share_pct}% of ${v.payers_count} payers`;
  return {
    concentration_pct,
    repeat_share_pct,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const payerRiskTool = {
  slug: "x402-payer-risk-cost",
  path: "/api/x402/x402-payer-risk-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Payer Risk Cost",
  tags: ["agent-tools", "payments", "risk"],
  description:
    "x402-payer-risk-cost: how risky is your agent payer base? Top-payer concentration and repeat-payer share with a verdict, returning diversify / nurture_repeat / payer_base_healthy. Params: total_volume_usd=, top_payer_volume_usd=, payers_count= (required). Deterministic math, no account, $0.002 on Base.",
  params: {
    total_volume_usd: { description: "total settled volume USD, required" },
    top_payer_volume_usd: { description: "volume from your largest payer USD, required" },
    payers_count: { description: "unique payers, required" },
    repeat_payers: { description: "payers with more than one settlement, default 0" },
  },
  required: ["total_volume_usd", "top_payer_volume_usd", "payers_count"],
  exampleQuery: {
    total_volume_usd: "500",
    top_payer_volume_usd: "420",
    payers_count: "3",
    repeat_payers: "1",
  },
  outputSchema: { type: "object", properties: { concentration_pct: { type: "number" }, repeat_share_pct: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "concentration_pct"] },
  outputExample: {
    concentration_pct: 84,
    repeat_share_pct: 33.3,
    verdict: "diversify",
    money_note: "payer: one wallet walking away deletes most of your revenue - concentration above 60 percent is a single point of failure",
    headline: "diversify: top payer 84% of 500 USD, repeat share 33.3% of 3 payers",
    action: "list on two more discovery channels this week and price a second tool family for a different payer profile",
  },
  validate(q) {
    const total_volume_usd = Number(q?.total_volume_usd);
    if (!Number.isFinite(total_volume_usd) || total_volume_usd <= 0) return { ok: false, error: "TOTAL_VOLUME_USD_INVALID (positive number)" };
    const top_payer_volume_usd = Number(q?.top_payer_volume_usd);
    if (!Number.isFinite(top_payer_volume_usd) || top_payer_volume_usd < 0) return { ok: false, error: "TOP_PAYER_VOLUME_USD_INVALID (number >= 0)" };
    const payers_count = Number(q?.payers_count);
    if (!Number.isInteger(payers_count) || payers_count < 1) return { ok: false, error: "PAYERS_COUNT_INVALID (integer >= 1)" };
    const repeat_payers = q.repeat_payers !== undefined && q.repeat_payers !== "" ? Number(q.repeat_payers) : 0;
    if (!Number.isInteger(repeat_payers) || repeat_payers < 0) return { ok: false, error: "REPEAT_PAYERS_INVALID (integer >= 0)" };
    if (top_payer_volume_usd > total_volume_usd) return { ok: false, error: "TOP_PAYER_EXCEEDS_TOTAL" };
    return { ok: true, value: { total_volume_usd, top_payer_volume_usd, payers_count, repeat_payers } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return payerRisk(w.value);
  },
};

export default payerRiskTool;
