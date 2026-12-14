// x402-spend-guard-roi: before an agent or finance team buys spend-management
// controls (Ramp/Brex-style policy automation), price what they save - policy
// breach review labor on the overspent slice, freed finance hours, and the
// ~1.5% of card spend that leakage eats industry-wide. One call answers "does
// a spend guard pay for itself": deploy_guard / pilot_guard / not_worth_it.
// Pure math, no network. $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;
const r1 = (x) => Math.round(x * 10) / 10;

export function spendGuardVerdict(roi_pct) {
  if (roi_pct >= 5) return "deploy_guard";
  if (roi_pct >= 2) return "pilot_guard";
  return "not_worth_it";
}

export function spendGuardRoi({ monthly_card_spend_usd, tx_count, overspend_pct, policy_breach_cost_usd, finance_hours_saved_pct, finance_hours_per_month, finance_hourly_usd } = {}) {
  const spend = Number(monthly_card_spend_usd);
  const tx = Number(tx_count);
  const isBlank = (x) => x === undefined || String(x).trim() === "";
  const over = isBlank(overspend_pct) ? 6 : Number(overspend_pct);
  const perBreach = isBlank(policy_breach_cost_usd) ? 40 : Number(policy_breach_cost_usd);
  const savedPct = isBlank(finance_hours_saved_pct) ? 35 : Number(finance_hours_saved_pct);
  const hours = isBlank(finance_hours_per_month) ? 40 : Number(finance_hours_per_month);
  const hourly = isBlank(finance_hourly_usd) ? 45 : Number(finance_hourly_usd);

  const breaches = Math.ceil((tx * over) / 100);
  const breach_cost_usd = r2(breaches * perBreach);
  const time_saved_usd = r2(hours * (savedPct / 100) * hourly);
  const leakage_stopped_usd = r2(spend * 0.015);
  const total_monthly_saving_usd = r2(breach_cost_usd + time_saved_usd + leakage_stopped_usd);
  const roi_pct = r1((total_monthly_saving_usd / spend) * 100);
  const verdict = spendGuardVerdict(roi_pct);

  const copy = {
    deploy_guard: {
      money_note: "spend guard ROI: policy automation pays for itself many times over - breach review labor, freed finance hours and stopped leakage dwarf the cost of controls, so roll it out across every card",
      headline: `deploy_guard: ${total_monthly_saving_usd.toFixed(2)} USD saved monthly is ${roi_pct}% ROI on ${spend.toFixed(2)} USD card spend - deploy the guard`,
      action: "automate spend policy now - route every card through policy checks and re-run this math quarterly as spend and headcount grow",
    },
    pilot_guard: {
      money_note: "spend guard ROI: the saving is positive but thin next to card volume - worth piloting on one team before committing budget, not a company-wide mandate yet",
      headline: `pilot_guard: ${total_monthly_saving_usd.toFixed(2)} USD saved monthly is ${roi_pct}% ROI on ${spend.toFixed(2)} USD card spend - pilot it`,
      action: "run a one-team pilot with the tightest policy rules first; re-run this math with the pilot's real breach rate before scaling spend",
    },
    not_worth_it: {
      money_note: "spend guard ROI: leakage is already small relative to card spend and the freed finance hours don't move the needle - controls would cost more in attention than they recover",
      headline: `not_worth_it: ${total_monthly_saving_usd.toFixed(2)} USD saved monthly is ${roi_pct}% ROI on ${spend.toFixed(2)} USD card spend - skip the guard`,
      action: "skip full spend controls for now; revisit when card volume, transaction count or finance headcost grows enough to change the ratio",
    },
  };

  return {
    breaches,
    breach_cost_usd,
    time_saved_usd,
    leakage_stopped_usd,
    total_monthly_saving_usd,
    roi_pct,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const spendGuardRoiTool = {
  slug: "x402-spend-guard-roi",
  path: "/api/x402/x402-spend-guard-roi",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Spend Guard ROI",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "Ramp/Brex analog: x402-spend-guard-roi prices what spend-policy automation saves - policy-breach review labor, freed finance hours and the ~1.5% of card spend leakage eats - against monthly card volume. Use before buying spend controls. Returns breaches, total_monthly_saving_usd, roi_pct, deploy_guard / pilot_guard / not_worth_it. Pure math, no network. $0.002 on Base. Params: monthly_card_spend_usd=, tx_count= required.",
  params: {
    monthly_card_spend_usd: { description: "monthly corporate card spend in USD, required, number > 0" },
    tx_count: { description: "card transactions per month, required, integer >= 1" },
    overspend_pct: { description: "share of spend that breaks policy, percent, default 6" },
    policy_breach_cost_usd: { description: "review labor cost per policy breach in USD, default 40" },
    finance_hours_saved_pct: { description: "share of finance time policy automation frees, percent, default 35" },
    finance_hours_per_month: { description: "finance hours spent on spend oversight per month, default 40" },
    finance_hourly_usd: { description: "fully-loaded finance hourly cost in USD, default 45" },
  },
  required: ["monthly_card_spend_usd", "tx_count"],
  exampleQuery: {
    monthly_card_spend_usd: "60000",
    tx_count: "450",
    overspend_pct: "6",
    policy_breach_cost_usd: "40",
    finance_hours_saved_pct: "35",
    finance_hours_per_month: "40",
    finance_hourly_usd: "45",
  },
  outputSchema: {
    type: "object",
    properties: {
      breaches: { type: "integer" },
      breach_cost_usd: { type: "number" },
      time_saved_usd: { type: "number" },
      leakage_stopped_usd: { type: "number" },
      total_monthly_saving_usd: { type: "number" },
      roi_pct: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["breaches", "breach_cost_usd", "time_saved_usd", "leakage_stopped_usd", "total_monthly_saving_usd", "roi_pct", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "breaches": 27,
      "breach_cost_usd": 1080,
      "time_saved_usd": 630,
      "leakage_stopped_usd": 900,
      "total_monthly_saving_usd": 2610,
      "roi_pct": 4.4,
      "verdict": "pilot_guard",
      "money_note": "spend guard ROI: the saving is positive but thin next to card volume - worth piloting on one team before committing budget, not a company-wide mandate yet",
      "headline": "pilot_guard: 2610.00 USD saved monthly is 4.4% ROI on 60000.00 USD card spend - pilot it",
      "action": "run a one-team pilot with the tightest policy rules first; re-run this math with the pilot's real breach rate before scaling spend"
    },
  validate(q) {
    if (q?.monthly_card_spend_usd === undefined || String(q.monthly_card_spend_usd).trim() === "") return { ok: false, error: "MONTHLY_CARD_SPEND_USD_REQUIRED" };
    const spend = Number(q.monthly_card_spend_usd);
    if (!Number.isFinite(spend) || spend <= 0) return { ok: false, error: "MONTHLY_CARD_SPEND_USD_INVALID (POSITIVE NUMBER)" };
    if (q?.tx_count === undefined || String(q.tx_count).trim() === "") return { ok: false, error: "TX_COUNT_REQUIRED" };
    const tx = Number(q.tx_count);
    if (!Number.isInteger(tx) || tx < 1) return { ok: false, error: "TX_COUNT_INVALID (INTEGER >= 1)" };
    const overRaw = q.overspend_pct;
    if (overRaw !== undefined && String(overRaw).trim() !== "") {
      const over = Number(overRaw);
      if (!Number.isFinite(over) || over < 0 || over > 100) return { ok: false, error: "OVERSPEND_PCT_INVALID (NUMBER 0-100)" };
    }
    const breachRaw = q.policy_breach_cost_usd;
    if (breachRaw !== undefined && String(breachRaw).trim() !== "") {
      const breach = Number(breachRaw);
      if (!Number.isFinite(breach) || breach < 0) return { ok: false, error: "POLICY_BREACH_COST_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const savedRaw = q.finance_hours_saved_pct;
    if (savedRaw !== undefined && String(savedRaw).trim() !== "") {
      const saved = Number(savedRaw);
      if (!Number.isFinite(saved) || saved < 0 || saved > 100) return { ok: false, error: "FINANCE_HOURS_SAVED_PCT_INVALID (NUMBER 0-100)" };
    }
    const hoursRaw = q.finance_hours_per_month;
    if (hoursRaw !== undefined && String(hoursRaw).trim() !== "") {
      const hours = Number(hoursRaw);
      if (!Number.isFinite(hours) || hours < 0) return { ok: false, error: "FINANCE_HOURS_PER_MONTH_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const hourlyRaw = q.finance_hourly_usd;
    if (hourlyRaw !== undefined && String(hourlyRaw).trim() !== "") {
      const hourly = Number(hourlyRaw);
      if (!Number.isFinite(hourly) || hourly < 0) return { ok: false, error: "FINANCE_HOURLY_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    return { ok: true, value: {
      monthly_card_spend_usd: spend,
      tx_count: tx,
      overspend_pct: overRaw === undefined || String(overRaw).trim() === "" ? 6 : Number(overRaw),
      policy_breach_cost_usd: breachRaw === undefined || String(breachRaw).trim() === "" ? 40 : Number(breachRaw),
      finance_hours_saved_pct: savedRaw === undefined || String(savedRaw).trim() === "" ? 35 : Number(savedRaw),
      finance_hours_per_month: hoursRaw === undefined || String(hoursRaw).trim() === "" ? 40 : Number(hoursRaw),
      finance_hourly_usd: hourlyRaw === undefined || String(hourlyRaw).trim() === "" ? 45 : Number(hourlyRaw),
    } };
  },
  async run(v) {
    return spendGuardRoi(v);
  },
};

export default spendGuardRoiTool;
