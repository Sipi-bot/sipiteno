// x402-agent-contract-cost: DocuSign/Ironclad-bill-shock analog for agentic
// economy - what does contract paperwork on agent deal flow cost? Envelope
// fees plus human review minutes against the monthly volume, with
// automate_review / template_library / contract_cheap verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function agentContractCost(v) {
  const envelope_cost_usd = round2(v.contracts_per_month * v.envelope_cost_usd);
  const review_hours = round2((v.contracts_per_month * (v.review_minutes / 60)) * (1 - v.automation_pct / 100));
  const review_cost_usd = round2(review_hours * v.hourly_rate_usd);
  const total_monthly_usd = round2(envelope_cost_usd + review_cost_usd);
  const per_contract_usd = round2(total_monthly_usd / v.contracts_per_month);
  let verdict;
  if (total_monthly_usd > 2000) verdict = "automate_review";
  else if (total_monthly_usd > 500) verdict = "template_library";
  else verdict = "contract_healthy";
  const copy = {
    automate_review: {
      money_note: "contracts: paperwork costs more than a part-time hire - review minutes on near-identical agreements are the leak",
      action: "stand up a template library with pre-approved fallbacks and automate the first-pass review on the top 3 contract types",
    },
    template_library: {
      money_note: "contracts: hundreds per month in envelope fees and review minutes - templates cut both",
      action: "standardize on 2-3 reusable templates and cut review to exceptions only",
    },
    contract_healthy: {
      money_note: "contracts: paperwork is pocket change at this deal volume - not worth engineering time",
      action: "no action needed; re-check when deal volume doubles or a new contract type appears",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month across ${v.contracts_per_month} contracts (${per_contract_usd.toFixed(2)} USD/contract)`;
  return {
    envelope_cost_usd,
    review_hours,
    review_cost_usd,
    total_monthly_usd,
    per_contract_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const agentContractCostTool = {
  slug: "x402-agent-contract-cost",
  path: "/api/x402/x402-agent-contract-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Contract Cost",
  tags: ["agent-tools", "ops", "cost"],
  description:
    "x402-agent-contract-cost: what does contract paperwork on agent deal flow cost? Envelope fees x volume plus human review minutes x rate, with automation discount, returning per-contract USD and automate_review / template_library / contract_healthy. Params: contracts_per_month=, envelope_cost_usd=, hourly_rate_usd= (required), review_minutes=, automation_pct=. Deterministic math, no account, $0.002 on Base.",
  params: {
    contracts_per_month: { description: "contracts signed per month, required" },
    envelope_cost_usd: { description: "e-signature envelope cost, required" },
    hourly_rate_usd: { description: "reviewer hourly rate, required" },
    review_minutes: { description: "human review minutes per contract, default 30" },
    automation_pct: { description: "percent of review automatable 0-100, default 0" },
  },
  required: ["contracts_per_month", "envelope_cost_usd", "hourly_rate_usd"],
  exampleQuery: {
    contracts_per_month: "60",
    envelope_cost_usd: "15",
    hourly_rate_usd: "85",
    review_minutes: "30",
    automation_pct: "0",
  },
  outputSchema: { type: "object", properties: { envelope_cost_usd: { type: "number" }, review_hours: { type: "number" }, review_cost_usd: { type: "number" }, total_monthly_usd: { type: "number" }, per_contract_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd", "per_contract_usd"] },
  outputExample: {
    envelope_cost_usd: 900,
    review_hours: 30,
    review_cost_usd: 2550,
    total_monthly_usd: 3450,
    per_contract_usd: 57.5,
    verdict: "automate_review",
    money_note: "contracts: paperwork costs more than a part-time hire - review minutes on near-identical agreements are the leak",
    headline: "automate_review: 3450.00 USD/month across 60 contracts (57.50 USD/contract)",
    action: "stand up a template library with pre-approved fallbacks and automate the first-pass review on the top 3 contract types",
  },
  validate(q) {
    const contracts_per_month = Number(q?.contracts_per_month);
    if (!Number.isInteger(contracts_per_month) || contracts_per_month < 1) return { ok: false, error: "CONTRACTS_PER_MONTH_INVALID (integer >= 1)" };
    const envelope_cost_usd = Number(q.envelope_cost_usd);
    if (!Number.isFinite(envelope_cost_usd) || envelope_cost_usd < 0) return { ok: false, error: "ENVELOPE_COST_USD_INVALID (number >= 0)" };
    const hourly_rate_usd = Number(q.hourly_rate_usd);
    if (!Number.isFinite(hourly_rate_usd) || hourly_rate_usd <= 0) return { ok: false, error: "HOURLY_RATE_USD_INVALID (positive number)" };
    const review_minutes = q.review_minutes !== undefined && q.review_minutes !== "" ? Number(q.review_minutes) : 30;
    if (!Number.isFinite(review_minutes) || review_minutes < 0) return { ok: false, error: "REVIEW_MINUTES_INVALID (number >= 0)" };
    const automation_pct = q.automation_pct !== undefined && q.automation_pct !== "" ? Number(q.automation_pct) : 0;
    if (!Number.isFinite(automation_pct) || automation_pct < 0 || automation_pct > 100) return { ok: false, error: "AUTOMATION_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { contracts_per_month, envelope_cost_usd, hourly_rate_usd, review_minutes, automation_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return agentContractCost(w.value);
  },
};

export default agentContractCostTool;
