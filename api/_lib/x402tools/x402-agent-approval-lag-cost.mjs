// x402-agent-approval-lag-cost: what does human approval lag cost an agent
// operation? Queue time x operator rate plus SLA breaches, returning
// raise_autonomy / batch_approvals / approval_healthy.

const round2 = (n) => Math.round(n * 100) / 100;

function approvalLag(v) {
  const operator_hours_monthly = round2((v.approvals_monthly * v.avg_wait_min / 60));
  const operator_cost_usd = round2(operator_hours_monthly * v.operator_hourly_usd);
  const sla_breaches = Math.floor(v.approvals_monthly * (v.sla_breach_pct / 100));
  const breach_cost_usd = round2(sla_breaches * v.breach_cost_usd);
  const total_cost_usd = round2(operator_cost_usd + breach_cost_usd);
  let verdict;
  if (total_cost_usd > 1000) verdict = "raise_autonomy";
  else if (v.approvals_monthly > 200 && total_cost_usd > 100) verdict = "batch_approvals";
  else verdict = "approval_healthy";
  const copy = {
    raise_autonomy: {
      money_note: "approval: past 1000 USD a month the human queue is the most expensive worker in the stack - autonomy pays for itself in weeks",
      action: "auto-approve calls under a hard budget cap and keep the human queue only for calls above it",
    },
    batch_approvals: {
      money_note: "approval: the queue is not the problem, the interruptions are - batching approvals recovers most of the cost without touching autonomy",
      action: "move approvals to two fixed windows per day and measure the lag again after a week",
    },
    approval_healthy: {
      money_note: "approval: the human queue costs little at this volume and lag",
      action: "no action needed; re-check when approvals double",
    },
  };
  const headline = `${verdict}: ${total_cost_usd.toFixed(2)} USD/month (${operator_hours_monthly.toFixed(1)} operator hours ${operator_cost_usd.toFixed(2)}, ${sla_breaches} SLA breaches ${breach_cost_usd.toFixed(2)})`;
  return {
    operator_hours_monthly,
    operator_cost_usd,
    sla_breaches,
    breach_cost_usd,
    total_cost_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const approvalLagTool = {
  slug: "x402-agent-approval-lag-cost",
  path: "/api/x402/x402-agent-approval-lag-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Approval Lag Cost",
  tags: ["agent-tools", "ops", "cost"],
  description:
    "x402-agent-approval-lag-cost: what does human approval lag cost an agent operation? Approval wait time x operator rate plus SLA breach cost, returning raise_autonomy / batch_approvals / approval_healthy. Params: approvals_monthly=, avg_wait_min= (required), operator_hourly_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    approvals_monthly: { description: "human approvals per month, required" },
    avg_wait_min: { description: "average wait for an approval, minutes, required" },
    operator_hourly_usd: { description: "operator hourly rate USD, default 50" },
    sla_breach_pct: { description: "percent of approvals that breach SLA, default 10" },
    breach_cost_usd: { description: "cost per SLA breach USD, default 25" },
  },
  required: ["approvals_monthly", "avg_wait_min"],
  exampleQuery: {
    approvals_monthly: "300",
    avg_wait_min: "15",
  },
  outputSchema: { type: "object", properties: { operator_hours_monthly: { type: "number" }, operator_cost_usd: { type: "number" }, sla_breaches: { type: "number" }, breach_cost_usd: { type: "number" }, total_cost_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_cost_usd"] },
  outputExample: {
    operator_hours_monthly: 75,
    operator_cost_usd: 3750,
    sla_breaches: 30,
    breach_cost_usd: 750,
    total_cost_usd: 4500,
    verdict: "raise_autonomy",
    money_note: "approval: past 1000 USD a month the human queue is the most expensive worker in the stack - autonomy pays for itself in weeks",
    headline: "raise_autonomy: 4500.00 USD/month (75.0 operator hours 3750.00, 30 SLA breaches 750.00)",
    action: "auto-approve calls under a hard budget cap and keep the human queue only for calls above it",
  },
  validate(q) {
    const approvals_monthly = Number(q?.approvals_monthly);
    if (!Number.isFinite(approvals_monthly) || approvals_monthly < 1) return { ok: false, error: "APPROVALS_MONTHLY_INVALID (number >= 1)" };
    const avg_wait_min = Number(q?.avg_wait_min);
    if (!Number.isFinite(avg_wait_min) || avg_wait_min < 0) return { ok: false, error: "AVG_WAIT_MIN_INVALID (number >= 0)" };
    const operator_hourly_usd = q.operator_hourly_usd !== undefined && q.operator_hourly_usd !== "" ? Number(q.operator_hourly_usd) : 50;
    if (!Number.isFinite(operator_hourly_usd) || operator_hourly_usd <= 0) return { ok: false, error: "OPERATOR_HOURLY_USD_INVALID (positive number)" };
    const sla_breach_pct = q.sla_breach_pct !== undefined && q.sla_breach_pct !== "" ? Number(q.sla_breach_pct) : 10;
    if (!Number.isFinite(sla_breach_pct) || sla_breach_pct < 0 || sla_breach_pct > 100) return { ok: false, error: "SLA_BREACH_PCT_INVALID (number 0-100)" };
    const breach_cost_usd = q.breach_cost_usd !== undefined && q.breach_cost_usd !== "" ? Number(q.breach_cost_usd) : 25;
    if (!Number.isFinite(breach_cost_usd) || breach_cost_usd < 0) return { ok: false, error: "BREACH_COST_USD_INVALID (number >= 0)" };
    return { ok: true, value: { approvals_monthly, avg_wait_min, operator_hourly_usd, sla_breach_pct, breach_cost_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return approvalLag(w.value);
  },
};

export default approvalLagTool;
