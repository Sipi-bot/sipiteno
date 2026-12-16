// x402-ssl-cert-cost: what does the TLS certificate estate really cost per
// month? Manual renewal labor, the outage risk from missed renewals, and the
// verdict on automated certificate management, returning switch_auto /
// migrate_auto / keep_manual.

const round2 = (n) => Math.round(n * 100) / 100;

function sslCertCost(v) {
  const renewals_month = round2(v.domains / 12);
  const labor_month_usd = round2(renewals_month * v.renew_minutes / 60 * v.ops_usd_hour);
  const misses_month = round2(renewals_month * v.miss_rate_pct / 100);
  const outage_risk_month_usd = round2(misses_month * v.outage_cost_usd);
  const manual_total_month_usd = round2(labor_month_usd + outage_risk_month_usd);
  let verdict;
  if (manual_total_month_usd > 2 * v.auto_month_usd) verdict = "switch_auto";
  else if (v.auto_month_usd > 2 * manual_total_month_usd) verdict = "keep_manual";
  else verdict = "migrate_auto";
  const copy = {
    switch_auto: {
      money_note:
        "SSL certificate cost: manual renewals plus the outage risk from missed ones cost at least twice automated management - every month on manual renewals is money burned twice",
      action:
        "move the whole domain set to automated certificate management (ACME bot or your CA's auto-renew), verify one renewal end-to-end in a staging domain first, then re-run this tool with real numbers",
    },
    keep_manual: {
      money_note:
        "SSL certificate cost: automated management costs at least twice what manual renewals plus outage risk do - a calendar reminder is genuinely cheaper at this estate size",
      action:
        "keep manual renewals but double-check the reminder cadence against each cert's expiry, set a two-week pre-expiry alert per domain, and re-run this tool when the domain count doubles",
    },
    migrate_auto: {
      money_note:
        "SSL certificate cost: manual effort plus outage risk roughly matches the price of automation - close call, but missed-renewal outages are lumpy and hit all at once",
      action:
        "automate the largest or most customer-facing domains first, keep the rest manual for one cycle, compare incident counts, then re-run this tool to settle the rest",
    },
  };
  const headline = `SSL certificate cost: ${v.domains} domains renew at ${renewals_month}/month costing ${labor_month_usd} USD in manual labor plus ${outage_risk_month_usd} USD/month in missed-renewal outage risk, ${manual_total_month_usd} USD total vs ${v.auto_month_usd} USD/month automated`;
  return {
    renewals_month,
    labor_month_usd,
    misses_month,
    outage_risk_month_usd,
    manual_total_month_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "renewals_month = domains/12; labor_month_usd = renewals_month * renew_minutes/60 * ops_usd_hour; misses_month = renewals_month * miss_rate_pct/100; outage_risk_month_usd = misses_month * outage_cost_usd; manual_total_month_usd = labor_month_usd + outage_risk_month_usd; verdict = switch_auto if manual_total_month_usd > 2*auto_month_usd, keep_manual if auto_month_usd > 2*manual_total_month_usd, else migrate_auto.",
  };
}

export const sslCertCostTool = {
  slug: "x402-ssl-cert-cost",
  path: "/api/x402/x402-ssl-cert-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno SSL Cert Cost",
  tags: ["agent-tools", "devops", "cost"],
  description:
    "x402-ssl-cert-cost: what does a TLS certificate estate cost per month? Manual renewal labor, the outage risk from missed renewals, and the verdict on automated certificate management, returning switch_auto / migrate_auto / keep_manual. Params: domains=, renew_minutes=, ops_usd_hour=, miss_rate_pct=, outage_cost_usd=, auto_month_usd= (required). Deterministic math, no account, $0.002 on Base.",
  params: {
    domains: { description: "number of TLS certificates (domains) you maintain, required" },
    renew_minutes: { description: "ops minutes to manually renew one certificate, required" },
    ops_usd_hour: { description: "USD hourly cost of the person renewing certificates, required" },
    miss_rate_pct: { description: "percent of renewals missed per cycle causing an outage, 0-100, required" },
    outage_cost_usd: { description: "USD total cost of one missed-renewal outage (downtime, refunds, trust), required" },
    auto_month_usd: { description: "USD monthly cost of automated certificate management, required" },
  },
  required: [
    "domains",
    "renew_minutes",
    "ops_usd_hour",
    "miss_rate_pct",
    "outage_cost_usd",
    "auto_month_usd",
  ],
  exampleQuery: {
    domains: "50",
    renew_minutes: "15",
    ops_usd_hour: "30",
    miss_rate_pct: "2",
    outage_cost_usd: "2500",
    auto_month_usd: "29",
  },
  outputSchema: {
    type: "object",
    properties: {
      renewals_month: { type: "number" },
      labor_month_usd: { type: "number" },
      misses_month: { type: "number" },
      outage_risk_month_usd: { type: "number" },
      manual_total_month_usd: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["verdict", "manual_total_month_usd"],
  },
  outputExample: {
    renewals_month: 4.17,
    labor_month_usd: 31.28,
    misses_month: 0.08,
    outage_risk_month_usd: 200,
    manual_total_month_usd: 231.28,
    verdict: "switch_auto",
    money_note:
      "SSL certificate cost: manual renewals plus the outage risk from missed ones cost at least twice automated management - every month on manual renewals is money burned twice",
    headline:
      "SSL certificate cost: 50 domains renew at 4.17/month costing 31.28 USD in manual labor plus 200 USD/month in missed-renewal outage risk, 231.28 USD total vs 29 USD/month automated",
    action:
      "move the whole domain set to automated certificate management (ACME bot or your CA's auto-renew), verify one renewal end-to-end in a staging domain first, then re-run this tool with real numbers",
    formula_note:
      "renewals_month = domains/12; labor_month_usd = renewals_month * renew_minutes/60 * ops_usd_hour; misses_month = renewals_month * miss_rate_pct/100; outage_risk_month_usd = misses_month * outage_cost_usd; manual_total_month_usd = labor_month_usd + outage_risk_month_usd; verdict = switch_auto if manual_total_month_usd > 2*auto_month_usd, keep_manual if auto_month_usd > 2*manual_total_month_usd, else migrate_auto.",
  },
  validate(q) {
    const domains = Number(q?.domains);
    if (!Number.isInteger(domains) || domains < 0) return { ok: false, error: "DOMAINS_INVALID (integer >= 0)" };
    const renew_minutes = Number(q?.renew_minutes);
    if (!Number.isFinite(renew_minutes) || renew_minutes < 0) return { ok: false, error: "RENEW_MINUTES_INVALID (number >= 0)" };
    const ops_usd_hour = Number(q?.ops_usd_hour);
    if (!Number.isFinite(ops_usd_hour) || ops_usd_hour < 0) return { ok: false, error: "OPS_USD_HOUR_INVALID (number >= 0)" };
    const miss_rate_pct = Number(q?.miss_rate_pct);
    if (!Number.isFinite(miss_rate_pct) || miss_rate_pct < 0 || miss_rate_pct > 100) return { ok: false, error: "MISS_RATE_PCT_INVALID (number 0-100)" };
    const outage_cost_usd = Number(q?.outage_cost_usd);
    if (!Number.isFinite(outage_cost_usd) || outage_cost_usd < 0) return { ok: false, error: "OUTAGE_COST_USD_INVALID (number >= 0)" };
    const auto_month_usd = Number(q?.auto_month_usd);
    if (!Number.isFinite(auto_month_usd) || auto_month_usd < 0) return { ok: false, error: "AUTO_MONTH_USD_INVALID (number >= 0)" };
    return {
      ok: true,
      value: {
        domains,
        renew_minutes,
        ops_usd_hour,
        miss_rate_pct,
        outage_cost_usd,
        auto_month_usd,
      },
    };
  },
  run(v) {
    const check = sslCertCostTool.validate(v);
    if (!check.ok) throw new Error(check.error);
    return sslCertCost(check.value);
  },
};
