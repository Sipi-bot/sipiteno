// x402-agent-compliance-cost: Vanta/Drata-bill-shock analog for agentic
// economy - what does SOC 2 evidence collection really cost an agent company
// in hours and dollars, manual vs automated, with automate_now / modest_savings
// / keep_manual verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function agentComplianceCost(v) {
  const manual_hours = round2(v.controls_count * v.hours_per_control);
  const manual_cost_usd = round2(manual_hours * v.hourly_rate_usd + v.auditor_fee_usd);
  const automated_hours = round2(manual_hours * (1 - v.automation_pct / 100));
  const automated_cost_usd = round2(automated_hours * v.hourly_rate_usd + v.auditor_fee_usd + v.platform_monthly_usd);
  const saved_usd = round2(manual_cost_usd - automated_cost_usd);
  let verdict;
  if (saved_usd >= 3000) verdict = "automate_now";
  else if (saved_usd >= 1000) verdict = "modest_savings";
  else verdict = "keep_manual";
  const copy = {
    automate_now: {
      money_note: "compliance: automation saves thousands per audit cycle - the manual evidence grind is the most expensive hours your team logs",
      action: "move evidence collection to an automated platform and redeploy those engineer-hours to shipping agents",
    },
    modest_savings: {
      money_note: "compliance: automation helps but the auditor fee dominates - negotiate the fee before buying tooling",
      action: "batch evidence requests with the auditor and push automation for the noisiest controls first",
    },
    keep_manual: {
      money_note: "compliance: at this control count the platform fee outweighs the manual hours - you are too small to automate profitably",
      action: "stay manual, keep a spreadsheet of evidence locations, revisit once you pass 40 controls",
    },
  };
  const headline = `${verdict}: automation saves ${saved_usd.toFixed(2)} USD per cycle (${manual_cost_usd.toFixed(2)} manual vs ${automated_cost_usd.toFixed(2)} automated)`;
  return {
    manual_hours,
    manual_cost_usd,
    automated_hours,
    automated_cost_usd,
    saved_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const agentComplianceCostTool = {
  slug: "x402-agent-compliance-cost",
  path: "/api/x402/x402-agent-compliance-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Compliance Cost",
  tags: ["agent-tools", "infra", "cost"],
  description:
    "x402-agent-compliance-cost: what does SOC 2 evidence really cost an agent company? Compares manual hours x rate vs automated platform math across controls, auditor fee included, returning automate_now / modest_savings / keep_manual with saved USD per cycle. Params: controls_count=, auditor_fee_usd=, hourly_rate_usd= (required), hours_per_control=, automation_pct=, platform_monthly_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    controls_count: { description: "number of compliance controls in scope, required" },
    auditor_fee_usd: { description: "auditor fee per cycle, required" },
    hourly_rate_usd: { description: "blended hourly rate of the person gathering evidence, required" },
    hours_per_control: { description: "manual hours per control per cycle, default 2" },
    automation_pct: { description: "percent of evidence automatable 0-100, default 0" },
    platform_monthly_usd: { description: "automation platform cost per cycle, default 1200" },
  },
  required: ["controls_count", "auditor_fee_usd", "hourly_rate_usd"],
  exampleQuery: {
    controls_count: "57",
    auditor_fee_usd: "8000",
    hourly_rate_usd: "85",
    hours_per_control: "2",
    automation_pct: "60",
    platform_monthly_usd: "1200",
  },
  outputSchema: { type: "object", properties: { manual_hours: { type: "number" }, manual_cost_usd: { type: "number" }, automated_hours: { type: "number" }, automated_cost_usd: { type: "number" }, saved_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "saved_usd", "automated_cost_usd"] },
  outputExample: {
    manual_hours: 114,
    manual_cost_usd: 17690,
    automated_hours: 45.6,
    automated_cost_usd: 13076,
    saved_usd: 4614,
    verdict: "automate_now",
    money_note: "compliance: automation saves thousands per audit cycle - the manual evidence grind is the most expensive hours your team logs",
    headline: "automate_now: automation saves 4614.00 USD per cycle (17690.00 manual vs 13076.00 automated)",
    action: "move evidence collection to an automated platform and redeploy those engineer-hours to shipping agents",
  },
  validate(q) {
    const controls_count = Number(q?.controls_count);
    if (!Number.isInteger(controls_count) || controls_count < 1) return { ok: false, error: "CONTROLS_COUNT_INVALID (integer >= 1)" };
    const auditor_fee_usd = Number(q.auditor_fee_usd);
    if (!Number.isFinite(auditor_fee_usd) || auditor_fee_usd < 0) return { ok: false, error: "AUDITOR_FEE_USD_INVALID (number >= 0)" };
    const hourly_rate_usd = Number(q.hourly_rate_usd);
    if (!Number.isFinite(hourly_rate_usd) || hourly_rate_usd <= 0) return { ok: false, error: "HOURLY_RATE_USD_INVALID (positive number)" };
    const hours_per_control = q.hours_per_control !== undefined && q.hours_per_control !== "" ? Number(q.hours_per_control) : 2;
    if (!Number.isFinite(hours_per_control) || hours_per_control < 0) return { ok: false, error: "HOURS_PER_CONTROL_INVALID (number >= 0)" };
    const automation_pct = q.automation_pct !== undefined && q.automation_pct !== "" ? Number(q.automation_pct) : 0;
    if (!Number.isFinite(automation_pct) || automation_pct < 0 || automation_pct > 100) return { ok: false, error: "AUTOMATION_PCT_INVALID (number 0-100)" };
    const platform_monthly_usd = q.platform_monthly_usd !== undefined && q.platform_monthly_usd !== "" ? Number(q.platform_monthly_usd) : 1200;
    if (!Number.isFinite(platform_monthly_usd) || platform_monthly_usd < 0) return { ok: false, error: "PLATFORM_MONTHLY_USD_INVALID (number >= 0)" };
    return { ok: true, value: { controls_count, auditor_fee_usd, hourly_rate_usd, hours_per_control, automation_pct, platform_monthly_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return agentComplianceCost(w.value);
  },
};

export default agentComplianceCostTool;
