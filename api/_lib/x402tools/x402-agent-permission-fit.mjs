// x402-agent-permission-fit: how narrow should agent API keys be? The labor
// cost of scoping keys properly versus the expected breach loss from
// over-scoped keys, and a verdict, returning scope_down / balanced / keep_scopes.

const round2 = (n) => Math.round(n * 100) / 100;

function agentPermissionFit(v) {
  const keys_added_year = v.integrations_month * 12;
  const over_scoped_keys_year = Math.round(keys_added_year * v.over_scope_pct / 100);
  const expected_breaches_year = round2(over_scoped_keys_year * v.leak_rate_pct / 100);
  const breach_risk_month_usd = round2(expected_breaches_year * v.breach_cost_usd / 12);
  const scoping_labor_month_usd = round2(v.integrations_month * v.provision_minutes_per_key / 60 * v.ops_usd_hour);
  let verdict;
  if (breach_risk_month_usd > 2 * scoping_labor_month_usd) verdict = "scope_down";
  else if (scoping_labor_month_usd > 2 * breach_risk_month_usd) verdict = "keep_scopes";
  else verdict = "balanced";
  const copy = {
    scope_down: {
      money_note:
        "agent permission fit: the expected breach loss from over-scoped keys is at least twice the labor of scoping them properly - every broad key is an unpriced liability",
      action:
        "adopt least-privilege templates per integration type, add read-only defaults with explicit write grants, rotate the legacy broad keys first, and re-run this tool with the new over-scope share",
    },
    keep_scopes: {
      money_note:
        "agent permission fit: scoping every key tightly costs at least twice the expected breach loss at your leak rate - heavy process would cost more than the risk it retires",
      action:
        "keep provisioning light but keep the leak assumptions honest: re-run this tool when the integration count doubles or after any key incident, whichever comes first",
    },
    balanced: {
      money_note:
        "agent permission fit: scoping labor and breach risk are within 2x of each other - the policy is roughly priced right, tune the riskiest key types only",
      action:
        "scope down the keys that touch payments and customer data first, leave read-only analytics keys broad, and re-run this tool per key class for a sharper read",
    },
  };
  const headline = `agent permission fit: ${v.integrations_month} new keys/month at ${v.over_scope_pct}% over-scoped carries ${expected_breaches_year} expected breaches/year worth ${breach_risk_month_usd} USD/month of risk versus ${scoping_labor_month_usd} USD/month to scope keys properly`;
  return {
    over_scoped_keys_year,
    expected_breaches_year,
    breach_risk_month_usd,
    scoping_labor_month_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "keys_added_year = integrations_month * 12; over_scoped_keys_year = keys_added_year * over_scope_pct/100; expected_breaches_year = over_scoped_keys_year * leak_rate_pct/100; breach_risk_month_usd = expected_breaches_year * breach_cost_usd/12; scoping_labor_month_usd = integrations_month * provision_minutes_per_key/60 * ops_usd_hour; verdict = scope_down if breach_risk_month_usd > 2*scoping_labor_month_usd, keep_scopes if scoping_labor_month_usd > 2*breach_risk_month_usd, else balanced.",
  };
}

export const agentPermissionFitTool = {
  slug: "x402-agent-permission-fit",
  path: "/api/x402/x402-agent-permission-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Permission Fit",
  tags: ["agent-tools", "security", "cost"],
  description:
    "x402-agent-permission-fit: how narrow should agent API keys be? The labor cost of scoping keys properly versus the expected breach loss from over-scoped keys, and a verdict, returning scope_down / balanced / keep_scopes. Params: integrations_month=, provision_minutes_per_key=, ops_usd_hour=, over_scope_pct=, breach_cost_usd=, leak_rate_pct= (required). Deterministic math, no account, $0.002 on Base.",
  params: {
    integrations_month: { description: "new API keys or integrations you provision for agents per month, required" },
    provision_minutes_per_key: { description: "extra minutes to provision one key with narrow scopes, required" },
    ops_usd_hour: { description: "USD hourly cost of the person provisioning keys, required" },
    over_scope_pct: { description: "percent of agent keys broader than they need to be, 0-100, required" },
    breach_cost_usd: { description: "USD total cost of one leaked-key incident (response, refunds, trust), required" },
    leak_rate_pct: { description: "chance a key leaks or is abused per year, 0-100, required" },
  },
  required: [
    "integrations_month",
    "provision_minutes_per_key",
    "ops_usd_hour",
    "over_scope_pct",
    "breach_cost_usd",
    "leak_rate_pct",
  ],
  exampleQuery: {
    integrations_month: "20",
    provision_minutes_per_key: "20",
    ops_usd_hour: "40",
    over_scope_pct: "30",
    breach_cost_usd: "25000",
    leak_rate_pct: "2",
  },
  outputSchema: {
    type: "object",
    properties: {
      over_scoped_keys_year: { type: "number" },
      expected_breaches_year: { type: "number" },
      breach_risk_month_usd: { type: "number" },
      scoping_labor_month_usd: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["verdict", "breach_risk_month_usd"],
  },
  outputExample: {
    over_scoped_keys_year: 72,
    expected_breaches_year: 1.44,
    breach_risk_month_usd: 3000,
    scoping_labor_month_usd: 266.67,
    verdict: "scope_down",
    money_note:
      "agent permission fit: the expected breach loss from over-scoped keys is at least twice the labor of scoping them properly - every broad key is an unpriced liability",
    headline:
      "agent permission fit: 20 new keys/month at 30% over-scoped carries 1.44 expected breaches/year worth 3000 USD/month of risk versus 266.67 USD/month to scope keys properly",
    action:
      "adopt least-privilege templates per integration type, add read-only defaults with explicit write grants, rotate the legacy broad keys first, and re-run this tool with the new over-scope share",
    formula_note:
      "keys_added_year = integrations_month * 12; over_scoped_keys_year = keys_added_year * over_scope_pct/100; expected_breaches_year = over_scoped_keys_year * leak_rate_pct/100; breach_risk_month_usd = expected_breaches_year * breach_cost_usd/12; scoping_labor_month_usd = integrations_month * provision_minutes_per_key/60 * ops_usd_hour; verdict = scope_down if breach_risk_month_usd > 2*scoping_labor_month_usd, keep_scopes if scoping_labor_month_usd > 2*breach_risk_month_usd, else balanced.",
  },
  validate(q) {
    const integrations_month = Number(q?.integrations_month);
    if (!Number.isInteger(integrations_month) || integrations_month < 0) return { ok: false, error: "INTEGRATIONS_MONTH_INVALID (integer >= 0)" };
    const provision_minutes_per_key = Number(q?.provision_minutes_per_key);
    if (!Number.isFinite(provision_minutes_per_key) || provision_minutes_per_key < 0) return { ok: false, error: "PROVISION_MINUTES_PER_KEY_INVALID (number >= 0)" };
    const ops_usd_hour = Number(q?.ops_usd_hour);
    if (!Number.isFinite(ops_usd_hour) || ops_usd_hour < 0) return { ok: false, error: "OPS_USD_HOUR_INVALID (number >= 0)" };
    const over_scope_pct = Number(q?.over_scope_pct);
    if (!Number.isFinite(over_scope_pct) || over_scope_pct < 0 || over_scope_pct > 100) return { ok: false, error: "OVER_SCOPE_PCT_INVALID (number 0-100)" };
    const breach_cost_usd = Number(q?.breach_cost_usd);
    if (!Number.isFinite(breach_cost_usd) || breach_cost_usd < 0) return { ok: false, error: "BREACH_COST_USD_INVALID (number >= 0)" };
    const leak_rate_pct = Number(q?.leak_rate_pct);
    if (!Number.isFinite(leak_rate_pct) || leak_rate_pct < 0 || leak_rate_pct > 100) return { ok: false, error: "LEAK_RATE_PCT_INVALID (number 0-100)" };
    return {
      ok: true,
      value: {
        integrations_month,
        provision_minutes_per_key,
        ops_usd_hour,
        over_scope_pct,
        breach_cost_usd,
        leak_rate_pct,
      },
    };
  },
  run(v) {
    const check = agentPermissionFitTool.validate(v);
    if (!check.ok) throw new Error(check.error);
    return agentPermissionFit(check.value);
  },
};
