// x402-agent-seo-tools-cost: Ahrefs/Semrush-bill-shock analog for agentic
// economy - what does the SEO stack cost per tracked keyword, and how much
// of the bill pays for reports nobody opens? Returning trim_subscriptions /
// consolidate_projects / seo_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;
const round4 = (n) => Math.round(n * 10000) / 10000;

function seoToolsCost(v) {
  const wasted_usd = round2(v.subscriptions_monthly_usd * (1 - v.reports_used_pct / 100));
  const per_keyword_usd = round4(v.subscriptions_monthly_usd / v.tracked_keywords);
  let verdict;
  if (wasted_usd > 150 && v.reports_used_pct <= 30) verdict = "trim_subscriptions";
  else if (v.tracked_keywords < 500) verdict = "consolidate_projects";
  else verdict = "seo_healthy";
  const copy = {
    trim_subscriptions: {
      money_note: "seo: most of the Ahrefs and Semrush bill pays for reports nobody opens - agents need rank and backlink deltas, not full suites",
      action: "drop to the smallest tier and cover gaps with per-call rank and backlink APIs before renewing",
    },
    consolidate_projects: {
      money_note: "seo: fewer than five hundred tracked keywords spread across premium seats - one project at the entry tier covers it",
      action: "consolidate into a single entry-tier project and put the savings into content production",
    },
    seo_healthy: {
      money_note: "seo: stack utilization is healthy at this keyword coverage",
      action: "no action needed; re-check at renewal time",
    },
  };
  const headline = `${verdict}: ${v.subscriptions_monthly_usd.toFixed(2)} USD/month stack, ${wasted_usd.toFixed(2)} wasted (${v.reports_used_pct} percent report utilization, ${per_keyword_usd.toFixed(2)} per tracked keyword)`;
  return {
    subscriptions_monthly_usd: v.subscriptions_monthly_usd,
    wasted_usd,
    per_keyword_usd,
    reports_used_pct: v.reports_used_pct,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const seoToolsCostTool = {
  slug: "x402-agent-seo-tools-cost",
  path: "/api/x402/x402-agent-seo-tools-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent SEO Tools Cost",
  tags: ["agent-tools", "seo", "cost"],
  description:
    "x402-agent-seo-tools-cost: what does the SEO stack cost per tracked keyword, and how much of the bill pays for reports nobody opens? Subscriptions vs report utilization, returning wasted USD and trim_subscriptions / consolidate_projects / seo_healthy. Params: subscriptions_monthly_usd=, tracked_keywords= (required), reports_used_pct=. Deterministic math, no account, $0.002 on Base.",
  params: {
    subscriptions_monthly_usd: { description: "SEO tool subscriptions per month, required" },
    tracked_keywords: { description: "keywords tracked across projects, required" },
    reports_used_pct: { description: "percent of reports actually used 0-100, default 30" },
  },
  required: ["subscriptions_monthly_usd", "tracked_keywords"],
  exampleQuery: {
    subscriptions_monthly_usd: "400",
    tracked_keywords: "2000",
    reports_used_pct: "25",
  },
  outputSchema: { type: "object", properties: { subscriptions_monthly_usd: { type: "number" }, wasted_usd: { type: "number" }, per_keyword_usd: { type: "number" }, reports_used_pct: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "wasted_usd", "per_keyword_usd"] },
  outputExample: {
    subscriptions_monthly_usd: 400,
    wasted_usd: 300,
    per_keyword_usd: 0.2,
    reports_used_pct: 25,
    verdict: "trim_subscriptions",
    money_note: "seo: most of the Ahrefs and Semrush bill pays for reports nobody opens - agents need rank and backlink deltas, not full suites",
    headline: "trim_subscriptions: 400.00 USD/month stack, 300.00 wasted (25 percent report utilization, 0.20 per tracked keyword)",
    action: "drop to the smallest tier and cover gaps with per-call rank and backlink APIs before renewing",
  },
  validate(q) {
    const subscriptions_monthly_usd = Number(q?.subscriptions_monthly_usd);
    if (!Number.isFinite(subscriptions_monthly_usd) || subscriptions_monthly_usd < 1) return { ok: false, error: "SUBSCRIPTIONS_MONTHLY_USD_INVALID (number >= 1)" };
    const tracked_keywords = Number(q.tracked_keywords);
    if (!Number.isInteger(tracked_keywords) || tracked_keywords < 1) return { ok: false, error: "TRACKED_KEYWORDS_INVALID (integer >= 1)" };
    const reports_used_pct = q.reports_used_pct !== undefined && q.reports_used_pct !== "" ? Number(q.reports_used_pct) : 30;
    if (!Number.isFinite(reports_used_pct) || reports_used_pct < 0 || reports_used_pct > 100) return { ok: false, error: "REPORTS_USED_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { subscriptions_monthly_usd, tracked_keywords, reports_used_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return seoToolsCost(w.value);
  },
};

export default seoToolsCostTool;
