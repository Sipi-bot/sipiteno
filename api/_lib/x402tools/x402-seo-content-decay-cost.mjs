// x402-seo-content-decay-cost: before an agent budgeting content spend writes
// new posts, price what decaying ranked content is already costing - visits
// bleeding out at the monthly decline rate, revenue lost via ACV x conversion,
// then what a refresh claws back at the recovery rate and how many months of
// recovered revenue it takes to pay back the writer cost. One call answers
// "refresh, watch, or walk away": refresh_now / monitor_decay / leave_it.
// Pure math, no network. $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export function seoDecayVerdict(payback_months, revenue_lost_monthly, revenue_recovered_monthly) {
  if (revenue_lost_monthly <= 0 || revenue_recovered_monthly <= 0) return "leave_it";
  if (payback_months <= 1) return "refresh_now";
  if (payback_months <= 6) return "monitor_decay";
  return "leave_it";
}

export function seoContentDecayCost({
  ranked_keywords,
  monthly_organic_visits,
  traffic_decline_pct,
  acv_usd,
  conversion_rate_pct,
  avg_position,
  writer_cost_per_refresh_usd,
  refresh_recovery_pct,
} = {}) {
  const keywords = Number(ranked_keywords);
  const visits = Number(monthly_organic_visits);
  const decline = Number(traffic_decline_pct);
  const acv = Number(acv_usd);
  const conversionNum = Number(conversion_rate_pct);
  const conversion = Number.isFinite(conversionNum) ? conversionNum : 1.5;
  const positionNum = Number(avg_position);
  const position = Number.isFinite(positionNum) ? positionNum : 8.5;
  const cost = Number(writer_cost_per_refresh_usd);
  const refreshCost = Number.isFinite(cost) ? cost : 150;
  const recovery = Number(refresh_recovery_pct) || 0;

  const revenue_per_visit = r4((acv * conversion) / 100);
  const visits_lost_monthly = r4((visits * decline) / 100);
  const revenue_lost_monthly = r2(visits_lost_monthly * revenue_per_visit);
  const keywords_at_risk = r4((keywords * decline) / 100);
  const visits_recovered_monthly = r4((visits_lost_monthly * recovery) / 100);
  const revenue_recovered_monthly = r2(visits_recovered_monthly * revenue_per_visit);
  const payback_months = revenue_recovered_monthly > 0 ? r2(refreshCost / revenue_recovered_monthly) : 0;
  const net_gain_12m = r2(revenue_recovered_monthly * 12 - refreshCost);
  const refresh_roi_12m_pct = refreshCost > 0 ? r2((net_gain_12m / refreshCost) * 100) : 0;
  const verdict = seoDecayVerdict(payback_months, revenue_lost_monthly, revenue_recovered_monthly);

  const copy = {
    refresh_now: {
      money_note: "seo content decay cost: the refresh pays for itself in under a month of recovered revenue while the decay is still bleeding full price every month - every week of waiting costs more than the writer, so refresh the decayed pages before commissioning anything new",
      headline: `refresh_now: decay is bleeding ${revenue_lost_monthly.toLocaleString("en-US")} USD/month (${visits_lost_monthly.toLocaleString("en-US")} visits lost at ${revenue_per_visit} USD/visit); a ${refreshCost.toFixed(2)} USD refresh recovers ${revenue_recovered_monthly.toLocaleString("en-US")} USD/month and pays back in ${payback_months.toFixed(2)} months - 12-month net ${net_gain_12m.toLocaleString("en-US")} USD`,
      action: `refresh the pages carrying the weakest of the ${keywords_at_risk.toLocaleString("en-US")} keywords-at-risk first (avg position ${position}); re-run monthly and only consider net-new content once payback_months drifts above 1`,
    },
    monitor_decay: {
      money_note: "seo content decay cost: the refresh still pays back inside six months but not inside one - the decay is real yet slow, so queue the refresh behind higher-ROI work and re-measure the decline before spending the writer budget",
      headline: `monitor_decay: decay costs ${revenue_lost_monthly.toLocaleString("en-US")} USD/month (${visits_lost_monthly.toLocaleString("en-US")} visits lost at ${revenue_per_visit} USD/visit); the ${refreshCost.toFixed(2)} USD refresh recovers only ${revenue_recovered_monthly.toLocaleString("en-US")} USD/month, paying back in ${payback_months.toFixed(2)} months - 12-month net ${net_gain_12m.toLocaleString("en-US")} USD`,
      action: `schedule the refresh for next sprint and re-run with last month's traffic_decline_pct; if the decline accelerates past the point where payback crosses under 1 month, promote it to refresh_now`,
    },
    leave_it: {
      money_note: revenue_lost_monthly <= 0
        ? "seo content decay cost: at this decline rate the decayed pages are not losing measurable revenue, so there is nothing for a refresh to recover - do not spend writer budget on content that is not decaying"
        : "seo content decay cost: even with recovery the refresh cannot pay back inside six months at this revenue-per-visit - the pages are too low-value per visit to justify the writer cost, so leave them decaying or cut the refresh scope",
      headline: revenue_lost_monthly <= 0
        ? `leave_it: traffic_decline_pct ${decline}% yields 0 USD/month lost - no decay to price, ${keywords_at_risk.toLocaleString("en-US")} keywords-at-risk, refresh undefined payback`
        : `leave_it: decay costs ${revenue_lost_monthly.toLocaleString("en-US")} USD/month but the ${refreshCost.toFixed(2)} USD refresh recovers only ${revenue_recovered_monthly.toLocaleString("en-US")} USD/month, paying back in ${payback_months.toFixed(2)} months (over 6) - 12-month net ${net_gain_12m.toLocaleString("en-US")} USD`,
      action: revenue_lost_monthly <= 0
        ? "spend the budget on net-new content or conversion work instead; re-run this tool only when traffic_decline_pct turns positive in Search Console"
        : "consolidate these pages into fewer, stronger ones instead of refreshing one-by-one, or lower writer_cost_per_refresh_usd until payback crosses under 6 months",
    },
  };

  const chosen = copy[verdict];

  return {
    revenue_per_visit,
    visits_lost_monthly,
    revenue_lost_monthly,
    keywords_at_risk,
    visits_recovered_monthly,
    revenue_recovered_monthly,
    payback_months,
    net_gain_12m,
    refresh_roi_12m_pct,
    verdict,
    money_note: chosen.money_note,
    headline: chosen.headline,
    action: chosen.action,
  };
}

// --- tool object ---

export const seoContentDecayCostTool = {
  slug: "x402-seo-content-decay-cost",
  path: "/api/x402/x402-seo-content-decay-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno SEO Content Decay Cost",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-seo-content-decay-cost prices revenue decaying ranked content loses monthly and whether refresh pays back: visits lost at the decline rate, revenue lost via ACV x conversion, recovered revenue at the recovery rate, payback months vs writer cost. Verdict refresh_now / monitor_decay / leave_it. $0.002 on Base. Params: ranked_keywords=, monthly_organic_visits=, traffic_decline_pct=, acv_usd= (required); conversion_rate_pct=, avg_position=, writer_cost_per_refresh_usd=, refresh_recovery_pct=.",
  params: {
    ranked_keywords: { description: "keywords the site currently ranks for, required, integer >= 1" },
    monthly_organic_visits: { description: "current monthly organic visits, required, integer >= 1" },
    traffic_decline_pct: { description: "monthly decline in organic traffic in %, required, 0..100" },
    acv_usd: { description: "average contract value per converted customer in USD, required, > 0" },
    conversion_rate_pct: { description: "visit-to-customer conversion rate in %, default 1.5" },
    avg_position: { description: "average SERP position of ranked keywords, default 8.5" },
    writer_cost_per_refresh_usd: { description: "cost to refresh one page in USD, default 150" },
    refresh_recovery_pct: { description: "share of lost traffic a refresh wins back in %, default 60" },
  },
  required: ["ranked_keywords", "monthly_organic_visits", "traffic_decline_pct", "acv_usd"],
  exampleQuery: {
    ranked_keywords: "420",
    monthly_organic_visits: "95000",
    traffic_decline_pct: "7",
    acv_usd: "3600",
    conversion_rate_pct: "1.2",
    avg_position: "9.5",
    writer_cost_per_refresh_usd: "180",
    refresh_recovery_pct: "60",
  },
  outputSchema: {
    type: "object",
    properties: {
      revenue_per_visit: { type: "number" },
      visits_lost_monthly: { type: "number" },
      revenue_lost_monthly: { type: "number" },
      keywords_at_risk: { type: "number" },
      visits_recovered_monthly: { type: "number" },
      revenue_recovered_monthly: { type: "number" },
      payback_months: { type: "number" },
      net_gain_12m: { type: "number" },
      refresh_roi_12m_pct: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["revenue_per_visit", "visits_lost_monthly", "revenue_lost_monthly", "keywords_at_risk", "visits_recovered_monthly", "revenue_recovered_monthly", "payback_months", "net_gain_12m", "refresh_roi_12m_pct", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "revenue_per_visit": 43.2,
      "visits_lost_monthly": 6650,
      "revenue_lost_monthly": 287280,
      "keywords_at_risk": 29.4,
      "visits_recovered_monthly": 3990,
      "revenue_recovered_monthly": 172368,
      "payback_months": 0,
      "net_gain_12m": 2068236,
      "refresh_roi_12m_pct": 1149020,
      "verdict": "refresh_now",
      "money_note": "seo content decay cost: the refresh pays for itself in under a month of recovered revenue while the decay is still bleeding full price every month - every week of waiting costs more than the writer, so refresh the decayed pages before commissioning anything new",
      "headline": "refresh_now: decay is bleeding 287,280 USD/month (6,650 visits lost at 43.2 USD/visit); a 180.00 USD refresh recovers 172,368 USD/month and pays back in 0.00 months - 12-month net 2,068,236 USD",
      "action": "refresh the pages carrying the weakest of the 29.4 keywords-at-risk first (avg position 9.5); re-run monthly and only consider net-new content once payback_months drifts above 1"
    },
  validate(q) {
    if (q?.ranked_keywords === undefined || String(q.ranked_keywords).trim() === "") return { ok: false, error: "RANKED_KEYWORDS_REQUIRED" };
    const keywords = Number(q.ranked_keywords);
    if (!Number.isInteger(keywords) || keywords < 1) return { ok: false, error: "RANKED_KEYWORDS_INVALID (INTEGER >= 1)" };
    if (q?.monthly_organic_visits === undefined || String(q.monthly_organic_visits).trim() === "") return { ok: false, error: "MONTHLY_ORGANIC_VISITS_REQUIRED" };
    const visits = Number(q.monthly_organic_visits);
    if (!Number.isInteger(visits) || visits < 1) return { ok: false, error: "MONTHLY_ORGANIC_VISITS_INVALID (INTEGER >= 1)" };
    if (q?.traffic_decline_pct === undefined || String(q.traffic_decline_pct).trim() === "") return { ok: false, error: "TRAFFIC_DECLINE_PCT_REQUIRED" };
    const decline = Number(q.traffic_decline_pct);
    if (!Number.isFinite(decline) || decline < 0 || decline > 100) return { ok: false, error: "TRAFFIC_DECLINE_PCT_INVALID (NUMBER 0..100)" };
    if (q?.acv_usd === undefined || String(q.acv_usd).trim() === "") return { ok: false, error: "ACV_USD_REQUIRED" };
    const acv = Number(q.acv_usd);
    if (!Number.isFinite(acv) || acv <= 0) return { ok: false, error: "ACV_USD_INVALID (POSITIVE NUMBER)" };
    const conversionRaw = q.conversion_rate_pct;
    if (conversionRaw !== undefined && String(conversionRaw).trim() !== "") {
      const conversion = Number(conversionRaw);
      if (!Number.isFinite(conversion) || conversion < 0 || conversion > 100) return { ok: false, error: "CONVERSION_RATE_PCT_INVALID (NUMBER 0..100)" };
    }
    const positionRaw = q.avg_position;
    if (positionRaw !== undefined && String(positionRaw).trim() !== "") {
      const position = Number(positionRaw);
      if (!Number.isFinite(position) || position <= 0) return { ok: false, error: "AVG_POSITION_INVALID (POSITIVE NUMBER)" };
    }
    const costRaw = q.writer_cost_per_refresh_usd;
    if (costRaw !== undefined && String(costRaw).trim() !== "") {
      const cost = Number(costRaw);
      if (!Number.isFinite(cost) || cost < 0) return { ok: false, error: "WRITER_COST_PER_REFRESH_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const recoveryRaw = q.refresh_recovery_pct;
    if (recoveryRaw !== undefined && String(recoveryRaw).trim() !== "") {
      const recovery = Number(recoveryRaw);
      if (!Number.isFinite(recovery) || recovery < 0 || recovery > 100) return { ok: false, error: "REFRESH_RECOVERY_PCT_INVALID (NUMBER 0..100)" };
    }
    return { ok: true, value: {
      ranked_keywords: keywords,
      monthly_organic_visits: visits,
      traffic_decline_pct: decline,
      acv_usd: acv,
      conversion_rate_pct: conversionRaw === undefined || String(conversionRaw).trim() === "" ? 1.5 : Number(conversionRaw),
      avg_position: positionRaw === undefined || String(positionRaw).trim() === "" ? 8.5 : Number(positionRaw),
      writer_cost_per_refresh_usd: costRaw === undefined || String(costRaw).trim() === "" ? 150 : Number(costRaw),
      refresh_recovery_pct: recoveryRaw === undefined || String(recoveryRaw).trim() === "" ? 60 : Number(recoveryRaw),
    } };
  },
  async run(v) {
    return seoContentDecayCost(v);
  },
};

export default seoContentDecayCostTool;
