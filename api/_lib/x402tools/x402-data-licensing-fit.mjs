// x402-data-licensing-fit: should a content or data site license its content
// to AI providers, negotiate, or block agent access and keep ad revenue?
// The ad revenue lost to agent attrition versus the license offer and a
// verdict, returning take_license / negotiate / block_agents.

const round2 = (n) => Math.round(n * 100) / 100;

function dataLicensingFit(v) {
  const ad_revenue_today_usd = round2(v.monthly_visits / 1000 * v.ad_rpm_usd);
  const ad_revenue_after_usd = round2(v.monthly_visits * (1 - v.agent_attrition_pct / 100) / 1000 * v.ad_rpm_usd);
  const ad_loss_usd = round2(ad_revenue_today_usd - ad_revenue_after_usd);
  let verdict;
  if (v.license_offer_usd_month > 2 * ad_loss_usd) verdict = "take_license";
  else if (ad_loss_usd > 2 * v.license_offer_usd_month) verdict = "block_agents";
  else verdict = "negotiate";
  const copy = {
    take_license: {
      money_note:
        "data licensing fit: the license offer is worth at least twice the ad revenue agent attrition would burn - the machines pay better than the humans they replace",
      action:
        "take the license, keep ad slots for human visitors, and re-run this tool when renewal comes with your real attrition numbers instead of estimates",
    },
    negotiate: {
      money_note:
        "data licensing fit: the offer and the attrition risk are within 2x of each other - the first number on the table is not the number",
      action:
        "counter between the two figures, ask for per-call pricing on top of the flat fee, and re-run this tool with the counteroffer before signing",
    },
    block_agents: {
      money_note:
        "data licensing fit: the ad revenue agent attrition burns is worth at least twice any offer on the table - humans are still the better customer",
      action:
        "block or paywall agent access instead, price the paywall with machine paywall fit, and re-open licensing talks when providers pay market rate for fresh data",
    },
  };
  const headline = `data licensing fit: ${v.monthly_visits} visits/month earn ${ad_revenue_today_usd} USD in ads; if agent answers pull ${v.agent_attrition_pct}% of visits, ads drop ${ad_loss_usd} USD against a ${v.license_offer_usd_month} USD/month license offer`;
  return {
    ad_revenue_today_usd,
    ad_revenue_after_usd,
    ad_loss_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "ad_revenue_today_usd = monthly_visits/1000 * ad_rpm_usd; ad_revenue_after_usd = monthly_visits * (1 - agent_attrition_pct/100)/1000 * ad_rpm_usd; ad_loss_usd = ad_revenue_today_usd - ad_revenue_after_usd; verdict = take_license if license_offer_usd_month > 2*ad_loss_usd, block_agents if ad_loss_usd > 2*license_offer_usd_month, else negotiate.",
  };
}

export const dataLicensingFitTool = {
  slug: "x402-data-licensing-fit",
  path: "/api/x402/x402-data-licensing-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Data Licensing Fit",
  tags: ["agentic-commerce", "content", "cost"],
  description:
    "x402-data-licensing-fit: should a content or data site license its content to AI providers, negotiate, or block agent access and keep ad revenue? The ad revenue lost to agent attrition versus the license offer and a verdict, returning take_license / negotiate / block_agents. Params: monthly_visits=, ad_rpm_usd=, agent_attrition_pct=, license_offer_usd_month= (required). Deterministic math, no account, $0.002 on Base.",
  params: {
    monthly_visits: { description: "site visits per month, integer, required" },
    ad_rpm_usd: { description: "USD ad revenue per 1000 visits, required" },
    agent_attrition_pct: { description: "share of human visits lost when agents answer instead, 0-100, required" },
    license_offer_usd_month: { description: "USD monthly license offer from the AI provider, required" },
  },
  required: [
    "monthly_visits",
    "ad_rpm_usd",
    "agent_attrition_pct",
    "license_offer_usd_month",
  ],
  exampleQuery: {
    monthly_visits: "1000000",
    ad_rpm_usd: "3",
    agent_attrition_pct: "20",
    license_offer_usd_month: "1500",
  },
  outputSchema: {
    type: "object",
    properties: {
      ad_revenue_today_usd: { type: "number" },
      ad_revenue_after_usd: { type: "number" },
      ad_loss_usd: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["verdict", "ad_loss_usd"],
  },
  outputExample: {
    ad_revenue_today_usd: 3000,
    ad_revenue_after_usd: 2400,
    ad_loss_usd: 600,
    verdict: "take_license",
    money_note:
      "data licensing fit: the license offer is worth at least twice the ad revenue agent attrition would burn - the machines pay better than the humans they replace",
    headline:
      "data licensing fit: 1000000 visits/month earn 3000 USD in ads; if agent answers pull 20% of visits, ads drop 600 USD against a 1500 USD/month license offer",
    action:
      "take the license, keep ad slots for human visitors, and re-run this tool when renewal comes with your real attrition numbers instead of estimates",
    formula_note:
      "ad_revenue_today_usd = monthly_visits/1000 * ad_rpm_usd; ad_revenue_after_usd = monthly_visits * (1 - agent_attrition_pct/100)/1000 * ad_rpm_usd; ad_loss_usd = ad_revenue_today_usd - ad_revenue_after_usd; verdict = take_license if license_offer_usd_month > 2*ad_loss_usd, block_agents if ad_loss_usd > 2*license_offer_usd_month, else negotiate.",
  },
  validate(q) {
    const monthly_visits = Number(q?.monthly_visits);
    if (!Number.isInteger(monthly_visits) || monthly_visits < 0) return { ok: false, error: "MONTHLY_VISITS_INVALID (integer >= 0)" };
    const ad_rpm_usd = Number(q?.ad_rpm_usd);
    if (!Number.isFinite(ad_rpm_usd) || ad_rpm_usd < 0) return { ok: false, error: "AD_RPM_USD_INVALID (number >= 0)" };
    const agent_attrition_pct = Number(q?.agent_attrition_pct);
    if (!Number.isFinite(agent_attrition_pct) || agent_attrition_pct < 0 || agent_attrition_pct > 100) return { ok: false, error: "AGENT_ATTRITION_PCT_INVALID (number 0-100)" };
    const license_offer_usd_month = Number(q?.license_offer_usd_month);
    if (!Number.isFinite(license_offer_usd_month) || license_offer_usd_month < 0) return { ok: false, error: "LICENSE_OFFER_USD_MONTH_INVALID (number >= 0)" };
    return {
      ok: true,
      value: {
        monthly_visits,
        ad_rpm_usd,
        agent_attrition_pct,
        license_offer_usd_month,
      },
    };
  },
  run(v) {
    const check = dataLicensingFitTool.validate(v);
    if (!check.ok) throw new Error(check.error);
    return dataLicensingFit(check.value);
  },
};
