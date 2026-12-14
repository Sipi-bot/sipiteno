// x402-reconciliation-cost: before an agent sells reconciliation automation,
// price the manual bank-reconciliation grind a bookkeeping team runs today -
// transactions per month times minutes per match times the accountant rate -
// against what an auto-matching agent leaves on the table. QuickBooks/Xero
// reconcile to zero, but a human clicks every match. One call answers "how
// much does the manual match cost and does the agent beat it":
// reconcile_by_agent / partial_automation / stay_manual.
// Pure math, no network. $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;

export function reconciliationVerdict(net_saving, match_rate_pct) {
  if (net_saving > 0 && match_rate_pct >= 70) return "reconcile_by_agent";
  if (net_saving > 0) return "partial_automation";
  return "stay_manual";
}

export function reconciliationCost({ transactions_per_month, minutes_per_match_manual, accountant_hourly_usd, match_rate_pct, agent_setup_hours } = {}) {
  const tx = Number(transactions_per_month);
  const minutes = Number(minutes_per_match_manual);
  const hourly = Number(accountant_hourly_usd);
  const matchRate = match_rate_pct === undefined ? 80 : Number(match_rate_pct);
  const setupHours = agent_setup_hours === undefined ? 4 : Number(agent_setup_hours);

  const manual_hours = r2((tx * minutes) / 60);
  const auto_matched = Math.round((tx * matchRate) / 100);
  const manual_residual_hours = r2(((tx - auto_matched) * minutes) / 60);
  const manual_cost = r2(manual_hours * hourly);
  const automated_monthly = r2(manual_residual_hours * hourly);
  const setup_amortized = r2((setupHours * hourly) / 12);
  const net_saving = r2(manual_cost - automated_monthly - setup_amortized);
  const verdict = reconciliationVerdict(net_saving, matchRate);

  const copy = {
    reconcile_by_agent: {
      money_note: "reconciliation cost: the manual match grind is a payroll line the agent can swallow almost whole - with this match rate the residual human clicks are small next to the full manual bill, so the automation pays for itself inside the month",
      headline: `reconcile_by_agent: ${manual_hours}h of manual matching (${manual_cost.toFixed(2)} USD/mo) drops to ${manual_residual_hours}h residual + ${setup_amortized.toFixed(2)} USD amortized setup - net ${net_saving.toFixed(2)} USD/mo saved`,
      action: "hand the monthly reconciliation to the agent - keep the accountant on exceptions only, and re-run when transaction volume or the match rate shifts",
    },
    partial_automation: {
      money_note: "reconciliation cost: the agent saves real money but the match rate is too low to call it a handoff - the residual manual clicks still carry a visible payroll slice",
      headline: `partial_automation: ${manual_hours}h of manual matching (${manual_cost.toFixed(2)} USD/mo) drops to ${manual_residual_hours}h residual + ${setup_amortized.toFixed(2)} USD amortized setup - net ${net_saving.toFixed(2)} USD/mo saved, but the match rate leaves too much manual`,
      action: "deploy the agent on the matches it gets right and train the matcher - push the match rate past 70% before billing this as a full handoff",
    },
    stay_manual: {
      money_note: "reconciliation cost: after the residual manual matches and amortized agent setup, the automation does not beat the human bill - dead weight, not dead capital, but the same rule applies",
      headline: `stay_manual: ${manual_hours}h of manual matching (${manual_cost.toFixed(2)} USD/mo) leaves net ${net_saving.toFixed(2)} USD/mo after the agent - the math does not clear`,
      action: "keep reconciliation manual for now - either lift the match rate, cut agent setup hours, or face a higher hourly rate before the agent beats the ledger",
    },
  };

  return {
    manual_hours,
    auto_matched,
    manual_residual_hours,
    manual_cost,
    automated_monthly,
    setup_amortized,
    net_saving,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const reconciliationCostTool = {
  slug: "x402-reconciliation-cost",
  path: "/api/x402/x402-reconciliation-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Reconciliation Cost",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402 reconciliation cost calculator: Before selling reconciliation automation, x402-reconciliation-cost prices the manual bank-rec grind - transactions x minutes per match x accountant rate - against the residual after an auto-matching agent, setup amortized 12 months. QuickBooks/Xero analog. Returns manual_cost, net_saving, reconcile_by_agent / partial_automation / stay_manual. Pure math. $0.002 on Base. Params: transactions_per_month=, minutes_per_match_manual=, accountant_hourly_usd=, match_rate_pct=, agent_setup_hours=.",
  params: {
    transactions_per_month: { description: "transactions reconciled per month, required, integer >= 1" },
    minutes_per_match_manual: { description: "minutes a human spends per manual match, required, number > 0" },
    accountant_hourly_usd: { description: "accountant hourly rate in USD, required, > 0" },
    match_rate_pct: { description: "share of transactions the agent auto-matches, 0-100, default 80" },
    agent_setup_hours: { description: "one-off agent setup hours, amortized over 12 months, default 4" },
  },
  required: ["transactions_per_month", "minutes_per_match_manual", "accountant_hourly_usd"],
  exampleQuery: {
    transactions_per_month: "1200",
    minutes_per_match_manual: "2",
    accountant_hourly_usd: "45",
    match_rate_pct: "85",
    agent_setup_hours: "4",
  },
  outputSchema: {
    type: "object",
    properties: {
      manual_hours: { type: "number" },
      auto_matched: { type: "number" },
      manual_residual_hours: { type: "number" },
      manual_cost: { type: "number" },
      automated_monthly: { type: "number" },
      setup_amortized: { type: "number" },
      net_saving: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["manual_hours", "auto_matched", "manual_residual_hours", "manual_cost", "automated_monthly", "setup_amortized", "net_saving", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "manual_hours": 40,
      "auto_matched": 1020,
      "manual_residual_hours": 6,
      "manual_cost": 1800,
      "automated_monthly": 270,
      "setup_amortized": 15,
      "net_saving": 1515,
      "verdict": "reconcile_by_agent",
      "money_note": "reconciliation cost: the manual match grind is a payroll line the agent can swallow almost whole - with this match rate the residual human clicks are small next to the full manual bill, so the automation pays for itself inside the month",
      "headline": "reconcile_by_agent: 40h of manual matching (1800.00 USD/mo) drops to 6h residual + 15.00 USD amortized setup - net 1515.00 USD/mo saved",
      "action": "hand the monthly reconciliation to the agent - keep the accountant on exceptions only, and re-run when transaction volume or the match rate shifts"
    },
  validate(q) {
    if (q?.transactions_per_month === undefined || String(q.transactions_per_month).trim() === "") return { ok: false, error: "TRANSACTIONS_PER_MONTH_REQUIRED" };
    const tx = Number(q.transactions_per_month);
    if (!Number.isInteger(tx) || tx < 1) return { ok: false, error: "TRANSACTIONS_PER_MONTH_INVALID (INTEGER >= 1)" };
    if (q?.minutes_per_match_manual === undefined || String(q.minutes_per_match_manual).trim() === "") return { ok: false, error: "MINUTES_PER_MATCH_MANUAL_REQUIRED" };
    const minutes = Number(q.minutes_per_match_manual);
    if (!Number.isFinite(minutes) || minutes <= 0) return { ok: false, error: "MINUTES_PER_MATCH_MANUAL_INVALID (POSITIVE NUMBER)" };
    if (q?.accountant_hourly_usd === undefined || String(q.accountant_hourly_usd).trim() === "") return { ok: false, error: "ACCOUNTANT_HOURLY_USD_REQUIRED" };
    const hourly = Number(q.accountant_hourly_usd);
    if (!Number.isFinite(hourly) || hourly <= 0) return { ok: false, error: "ACCOUNTANT_HOURLY_USD_INVALID (POSITIVE NUMBER)" };
    const matchRaw = q.match_rate_pct;
    if (matchRaw !== undefined && String(matchRaw).trim() !== "") {
      const match = Number(matchRaw);
      if (!Number.isFinite(match) || match < 0 || match > 100) return { ok: false, error: "MATCH_RATE_PCT_INVALID (NUMBER 0-100)" };
    }
    const setupRaw = q.agent_setup_hours;
    if (setupRaw !== undefined && String(setupRaw).trim() !== "") {
      const setup = Number(setupRaw);
      if (!Number.isFinite(setup) || setup < 0) return { ok: false, error: "AGENT_SETUP_HOURS_INVALID (NON-NEGATIVE NUMBER)" };
    }
    return { ok: true, value: {
      transactions_per_month: tx,
      minutes_per_match_manual: minutes,
      accountant_hourly_usd: hourly,
      match_rate_pct: matchRaw === undefined || String(matchRaw).trim() === "" ? 80 : Number(matchRaw),
      agent_setup_hours: setupRaw === undefined || String(setupRaw).trim() === "" ? 4 : Number(setupRaw),
    } };
  },
  async run(v) {
    return reconciliationCost(v);
  },
};

export default reconciliationCostTool;
