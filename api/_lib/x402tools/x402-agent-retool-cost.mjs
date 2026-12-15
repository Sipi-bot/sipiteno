// x402-agent-retool-cost: Retool analog for agentic economy - what does
// internal-tool sprawl cost in seats nobody uses? Builders x viewers with
// active-share waste, returning cut_viewers / audit_builders / internal_healthy.

const round2 = (n) => Math.round(n * 100) / 100;

function retoolCost(v) {
  const builder_cost_usd = round2(v.builders * v.builder_cost_usd);
  const viewer_cost_usd = round2(v.viewers * v.viewer_cost_usd);
  const total_monthly_usd = round2(builder_cost_usd + viewer_cost_usd);
  const viewer_waste_usd = round2(viewer_cost_usd * (1 - v.viewer_active_pct / 100));
  const builder_waste_usd = round2(builder_cost_usd * (1 - v.builder_used_pct / 100));
  let verdict;
  if (viewer_waste_usd >= 100 && viewer_waste_usd >= builder_waste_usd) verdict = "cut_viewers";
  else if (builder_waste_usd >= 100) verdict = "audit_builders";
  else verdict = "internal_healthy";
  const copy = {
    cut_viewers: {
      money_note: "internal tools: viewer seats nobody opens are pure line items - half the viewer bill is typical waste",
      action: "demote idle viewers to a free view link and keep paid viewer seats only for weekly users",
    },
    audit_builders: {
      money_note: "internal tools: builder seats are the premium tier - idle ones cost three to six viewer seats each",
      action: "list every app each builder shipped in 90 days and reassign seats with an empty list",
    },
    internal_healthy: {
      money_note: "internal tools: builder and viewer seats are both earning their cost",
      action: "no action needed; re-check when headcount changes",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month on ${v.builders} builders + ${v.viewers} viewers (${viewer_waste_usd.toFixed(2)} viewer waste, ${builder_waste_usd.toFixed(2)} builder waste)`;
  return {
    builder_cost_usd,
    viewer_cost_usd,
    total_monthly_usd,
    viewer_waste_usd,
    builder_waste_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const retoolCostTool = {
  slug: "x402-agent-retool-cost",
  path: "/api/x402/x402-agent-retool-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Retool Cost",
  tags: ["agent-tools", "infra", "cost"],
  description:
    "x402-agent-retool-cost: what does internal-tool sprawl cost in seats nobody uses? Builders x viewers with active-share waste, returning cut_viewers / audit_builders / internal_healthy. Params: builders=, viewers= (required), builder_cost_usd=, viewer_cost_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    builders: { description: "builder seats, required" },
    viewers: { description: "viewer seats, required" },
    builder_cost_usd: { description: "per-builder seat cost USD, default 30" },
    viewer_cost_usd: { description: "per-viewer seat cost USD, default 15" },
    builder_used_pct: { description: "percent of builders actively shipping, default 40" },
    viewer_active_pct: { description: "percent of viewers active weekly, default 50" },
  },
  required: ["builders", "viewers"],
  exampleQuery: {
    builders: "10",
    viewers: "40",
  },
  outputSchema: { type: "object", properties: { builder_cost_usd: { type: "number" }, viewer_cost_usd: { type: "number" }, total_monthly_usd: { type: "number" }, viewer_waste_usd: { type: "number" }, builder_waste_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd"] },
  outputExample: {
    builder_cost_usd: 300,
    viewer_cost_usd: 600,
    total_monthly_usd: 900,
    viewer_waste_usd: 300,
    builder_waste_usd: 180,
    verdict: "cut_viewers",
    money_note: "internal tools: viewer seats nobody opens are pure line items - half the viewer bill is typical waste",
    headline: "cut_viewers: 900.00 USD/month on 10 builders + 40 viewers (300.00 viewer waste, 180.00 builder waste)",
    action: "demote idle viewers to a free view link and keep paid viewer seats only for weekly users",
  },
  validate(q) {
    const builders = Number(q?.builders);
    if (!Number.isInteger(builders) || builders < 1) return { ok: false, error: "BUILDERS_INVALID (integer >= 1)" };
    const viewers = Number(q?.viewers);
    if (!Number.isInteger(viewers) || viewers < 0) return { ok: false, error: "VIEWERS_INVALID (integer >= 0)" };
    const builder_cost_usd = q.builder_cost_usd !== undefined && q.builder_cost_usd !== "" ? Number(q.builder_cost_usd) : 30;
    if (!Number.isFinite(builder_cost_usd) || builder_cost_usd <= 0) return { ok: false, error: "BUILDER_COST_USD_INVALID (positive number)" };
    const viewer_cost_usd = q.viewer_cost_usd !== undefined && q.viewer_cost_usd !== "" ? Number(q.viewer_cost_usd) : 15;
    if (!Number.isFinite(viewer_cost_usd) || viewer_cost_usd <= 0) return { ok: false, error: "VIEWER_COST_USD_INVALID (positive number)" };
    const builder_used_pct = q.builder_used_pct !== undefined && q.builder_used_pct !== "" ? Number(q.builder_used_pct) : 40;
    if (!Number.isFinite(builder_used_pct) || builder_used_pct < 0 || builder_used_pct > 100) return { ok: false, error: "BUILDER_USED_PCT_INVALID (number 0-100)" };
    const viewer_active_pct = q.viewer_active_pct !== undefined && q.viewer_active_pct !== "" ? Number(q.viewer_active_pct) : 50;
    if (!Number.isFinite(viewer_active_pct) || viewer_active_pct < 0 || viewer_active_pct > 100) return { ok: false, error: "VIEWER_ACTIVE_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { builders, viewers, builder_cost_usd, viewer_cost_usd, builder_used_pct, viewer_active_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return retoolCost(w.value);
  },
};

export default retoolCostTool;
