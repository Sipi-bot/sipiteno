// x402-agent-data-labeling-cost: Scale AI/Appen-bill-shock analog for agentic
// economy - what does agent training or eval data labeling cost? Examples x
// per-label rate with QA rework share, returning per-1k cost and
// active_learning / sample_first / labeling_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function dataLabelingCost(v) {
  const labels_needed = Math.round(v.examples_count * (1 + v.qa_rework_pct / 100));
  const total_cost_usd = round2(labels_needed * v.per_label_usd);
  const per_1k_cost_usd = round2((total_cost_usd / v.examples_count) * 1000);
  let verdict;
  if (total_cost_usd > 5000) verdict = "active_learning";
  else if (total_cost_usd > 1000) verdict = "sample_first";
  else verdict = "labeling_healthy";
  const copy = {
    active_learning: {
      money_note: "labeling: the bill passed five figures territory - labeling everything is the most expensive way to improve the agent",
      action: "switch to active learning: label only the examples where the model is uncertain and re-score the rest",
    },
    sample_first: {
      money_note: "labeling: real money in the low thousands - a stratified sample gets most of the quality signal for a fraction",
      action: "label a stratified sample first and check eval lift before committing to the full set",
    },
    labeling_healthy: {
      money_note: "labeling: the full run costs pocket change at this size - just label it",
      action: "no action needed; re-check when the example count grows an order of magnitude",
    },
  };
  const headline = `${verdict}: ${total_cost_usd.toFixed(2)} USD for ${v.examples_count} examples (${per_1k_cost_usd.toFixed(2)} USD per 1k, ${labels_needed} labels incl rework)`;
  return {
    labels_needed,
    total_cost_usd,
    per_1k_cost_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const dataLabelingCostTool = {
  slug: "x402-agent-data-labeling-cost",
  path: "/api/x402/x402-agent-data-labeling-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Data Labeling Cost",
  tags: ["agent-tools", "ml", "cost"],
  description:
    "x402-agent-data-labeling-cost: what does agent training or eval labeling cost? Examples x per-label rate with a QA rework share, returning per-1k USD and active_learning / sample_first / labeling_healthy verdicts for full-set vs sampled labeling. Params: examples_count=, per_label_usd= (required), qa_rework_pct=. Deterministic math, no account, $0.002 on Base.",
  params: {
    examples_count: { description: "examples to label, required" },
    per_label_usd: { description: "price per labeled example, required" },
    qa_rework_pct: { description: "percent of labels needing QA rework 0-100, default 10" },
  },
  required: ["examples_count", "per_label_usd"],
  exampleQuery: {
    examples_count: "20000",
    per_label_usd: "0.12",
    qa_rework_pct: "10",
  },
  outputSchema: { type: "object", properties: { labels_needed: { type: "number" }, total_cost_usd: { type: "number" }, per_1k_cost_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_cost_usd", "per_1k_cost_usd"] },
  outputExample: {
    labels_needed: 22000,
    total_cost_usd: 2640,
    per_1k_cost_usd: 132,
    verdict: "sample_first",
    money_note: "labeling: real money in the low thousands - a stratified sample gets most of the quality signal for a fraction",
    headline: "sample_first: 2640.00 USD for 20000 examples (132.00 USD per 1k, 22000 labels incl rework)",
    action: "label a stratified sample first and check eval lift before committing to the full set",
  },
  validate(q) {
    const examples_count = Number(q?.examples_count);
    if (!Number.isInteger(examples_count) || examples_count < 1) return { ok: false, error: "EXAMPLES_COUNT_INVALID (integer >= 1)" };
    const per_label_usd = Number(q.per_label_usd);
    if (!Number.isFinite(per_label_usd) || per_label_usd <= 0) return { ok: false, error: "PER_LABEL_USD_INVALID (positive number)" };
    const qa_rework_pct = q.qa_rework_pct !== undefined && q.qa_rework_pct !== "" ? Number(q.qa_rework_pct) : 10;
    if (!Number.isFinite(qa_rework_pct) || qa_rework_pct < 0 || qa_rework_pct > 100) return { ok: false, error: "QA_REWORK_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { examples_count, per_label_usd, qa_rework_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return dataLabelingCost(w.value);
  },
};

export default dataLabelingCostTool;
