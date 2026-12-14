// x402-review-response-roi: before an agent budgets a Trustpilot/Yotpo-style
// review-response program, price it like the labor decision it is - minutes per
// response at the hourly wage vs the conversion lift answered reviews put on
// site traffic. Compares full coverage (every review answered, negatives count
// double) against negative-only coverage (just the currently unanswered
// negatives), then net revenue gain vs labor cost for each plan.
// One call answers "should this program be staffed, narrowed, or dropped":
// respond_all / negative_only / not_worth_it. Pure math, no network.
// $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

// a response to a negative review moves conversion twice as much as one to a
// positive review - the fixed weighting the model applies per response.
const NEGATIVE_RESPONSE_WEIGHT = 2;

export function reviewVerdict(net_all_usd, net_negative_only_usd) {
  if (net_negative_only_usd > net_all_usd && net_negative_only_usd > 0) return "negative_only";
  if (net_all_usd > 0) return "respond_all";
  return "not_worth_it";
}

export function reviewResponseRoi({ reviews_per_month, pct_negative, unanswered_negative_pct, avg_response_minutes, hourly_wage_usd, conversion_lift_from_responses_pct, monthly_visitors, avg_order_value_usd } = {}) {
  const reviews = Number(reviews_per_month);
  const negPct = Number(pct_negative) || 0;
  const unPct = Number(unanswered_negative_pct) || 0;
  const minutes = Number(avg_response_minutes) || 12;
  const wage = Number(hourly_wage_usd);
  const lift = Number(conversion_lift_from_responses_pct) || 0;
  const visitors = Number(monthly_visitors);
  const aov = Number(avg_order_value_usd);

  const negative_reviews = r4((reviews * negPct) / 100);
  const unanswered_negatives = r4((negative_reviews * unPct) / 100);
  const response_minutes_all = r2(reviews * minutes);
  const response_minutes_negative = r2(unanswered_negatives * minutes);
  const labor_cost_all_usd = r2((response_minutes_all / 60) * wage);
  const labor_cost_negative_only_usd = r2((response_minutes_negative / 60) * wage);

  const lift_revenue_full = visitors * (lift / 100) * aov;
  const revenue_per_response = reviews > 0 ? lift_revenue_full / reviews : 0;
  const weight_all = reviews + negative_reviews; // positives at 1, negatives at NEGATIVE_RESPONSE_WEIGHT
  const weight_neg = unanswered_negatives * NEGATIVE_RESPONSE_WEIGHT;
  const incremental_revenue_all_usd = r2(revenue_per_response * weight_all);
  const incremental_revenue_negative_only_usd = r2(revenue_per_response * weight_neg);
  const net_gain_all_usd = r2(incremental_revenue_all_usd - labor_cost_all_usd);
  const net_gain_negative_only_usd = r2(incremental_revenue_negative_only_usd - labor_cost_negative_only_usd);
  const revenue_per_labor_dollar = labor_cost_all_usd > 0 ? r2(incremental_revenue_all_usd / labor_cost_all_usd) : 0;
  const verdict = reviewVerdict(net_gain_all_usd, net_gain_negative_only_usd);

  const copy = {
    respond_all: {
      money_note: "review response roi: responding to every review covers the labor many times over - answered reviews are cheap conversion lift at this traffic and order value, and a negative-only program would leave most of that revenue on the table",
      headline: `respond_all: ${reviews} reviews/month need ${response_minutes_all} response minutes (${labor_cost_all_usd.toFixed(2)} USD labor) but drive ${incremental_revenue_all_usd.toFixed(2)} USD incremental revenue - net +${net_gain_all_usd.toFixed(2)} USD at ${revenue_per_labor_dollar.toFixed(2)} USD revenue per labor dollar`,
      action: "staff the response queue for all reviews, negatives first; keep first-response under the modeled minutes and re-run quarterly with your measured conversion lift, since the lift percentage is the one number sellers tend to overstate",
    },
    negative_only: {
      money_note: "review response roi: labor is expensive relative to the lift - answering every polite four-star thank-you burns wage dollars for near-zero conversion movement, so spend the minutes only where the money is: the currently unanswered negatives",
      headline: `negative_only: full coverage nets ${net_gain_all_usd.toFixed(2)} USD (${incremental_revenue_all_usd.toFixed(2)} USD revenue vs ${labor_cost_all_usd.toFixed(2)} USD labor) but negative-only nets ${net_gain_negative_only_usd.toFixed(2)} USD for ${labor_cost_negative_only_usd.toFixed(2)} USD labor - skip the positives`,
      action: "answer only the unanswered negative reviews and let positive reviews sit; renegotiate the economics by cutting avg_response_minutes or wage before widening coverage, and re-run once response labor gets cheaper",
    },
    not_worth_it: {
      money_note: "review response roi: even the leanest plan - answering only the unanswered negatives - cannot cover the wage for the minutes it takes, so either the conversion lift assumption or the order value is too small to justify paid response labor; do not hire for this",
      headline: `not_worth_it: full coverage nets ${net_gain_all_usd.toFixed(2)} USD and negative-only nets ${net_gain_negative_only_usd.toFixed(2)} USD - ${response_minutes_all} response minutes at ${labor_cost_all_usd.toFixed(2)} USD/month buy no measurable revenue at this lift and order value`,
      action: "do not staff paid responses at these numbers; re-run only if monthly_visitors, conversion lift, or avg_order_value_usd materially increase, or if response minutes can drop under a third of what you modeled",
    },
  };

  const chosen = copy[verdict];

  return {
    negative_reviews,
    unanswered_negatives,
    response_minutes_all,
    response_minutes_negative,
    labor_cost_all_usd,
    labor_cost_negative_only_usd,
    incremental_revenue_all_usd,
    incremental_revenue_negative_only_usd,
    net_gain_all_usd,
    net_gain_negative_only_usd,
    revenue_per_labor_dollar,
    verdict,
    money_note: chosen.money_note,
    headline: chosen.headline,
    action: chosen.action,
  };
}

// --- tool object ---

export const reviewResponseRoiTool = {
  slug: "x402-review-response-roi",
  path: "/api/x402/x402-review-response-roi",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Review Response ROI",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-review-response-roi prices a review-response program before staffing it: response minutes at your wage vs the conversion lift answered reviews add to site traffic, full coverage vs negative-only. Verdict respond_all / negative_only / not_worth_it. Pure math, no network. $0.002 on Base. Params: reviews_per_month=, hourly_wage_usd=, monthly_visitors=, avg_order_value_usd= (all required), pct_negative=, unanswered_negative_pct=, avg_response_minutes=, conversion_lift_from_responses_pct=.",
  params: {
    reviews_per_month: { description: "reviews arriving per month (all platforms), required, integer >= 1" },
    pct_negative: { description: "share of reviews that are negative in %, default 20" },
    unanswered_negative_pct: { description: "share of negative reviews currently unanswered in %, default 50" },
    avg_response_minutes: { description: "minutes of labor per written response, default 12" },
    hourly_wage_usd: { description: "fully-loaded hourly cost of the person responding in USD, required, > 0" },
    conversion_lift_from_responses_pct: { description: "absolute lift in visitor-to-order conversion from answered reviews in percentage points, default 2" },
    monthly_visitors: { description: "site visitors per month the review widgets sit on, required, integer >= 1" },
    avg_order_value_usd: { description: "average order value in USD, required, > 0" },
  },
  required: ["reviews_per_month", "hourly_wage_usd", "monthly_visitors", "avg_order_value_usd"],
  exampleQuery: {
    reviews_per_month: "40",
    pct_negative: "20",
    avg_response_minutes: "15",
    hourly_wage_usd: "24",
    monthly_visitors: "12000",
    avg_order_value_usd: "45",
  },
  outputSchema: {
    type: "object",
    properties: {
      negative_reviews: { type: "number" },
      unanswered_negatives: { type: "number" },
      response_minutes_all: { type: "number" },
      response_minutes_negative: { type: "number" },
      labor_cost_all_usd: { type: "number" },
      labor_cost_negative_only_usd: { type: "number" },
      incremental_revenue_all_usd: { type: "number" },
      incremental_revenue_negative_only_usd: { type: "number" },
      net_gain_all_usd: { type: "number" },
      net_gain_negative_only_usd: { type: "number" },
      revenue_per_labor_dollar: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["negative_reviews", "unanswered_negatives", "response_minutes_all", "response_minutes_negative", "labor_cost_all_usd", "labor_cost_negative_only_usd", "incremental_revenue_all_usd", "incremental_revenue_negative_only_usd", "net_gain_all_usd", "net_gain_negative_only_usd", "revenue_per_labor_dollar", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "negative_reviews": 8,
      "unanswered_negatives": 4,
      "response_minutes_all": 600,
      "response_minutes_negative": 60,
      "labor_cost_all_usd": 240,
      "labor_cost_negative_only_usd": 24,
      "incremental_revenue_all_usd": 12960,
      "incremental_revenue_negative_only_usd": 2160,
      "net_gain_all_usd": 12720,
      "net_gain_negative_only_usd": 2136,
      "revenue_per_labor_dollar": 54,
      "verdict": "respond_all",
      "money_note": "review response roi: responding to every review covers the labor many times over - answered reviews are cheap conversion lift at this traffic and order value, and a negative-only program would leave most of that revenue on the table",
      "headline": "respond_all: 40 reviews/month need 600 response minutes (240.00 USD labor) but drive 12960.00 USD incremental revenue - net +12720.00 USD at 54.00 USD revenue per labor dollar",
      "action": "staff the response queue for all reviews, negatives first; keep first-response under the modeled minutes and re-run quarterly with your measured conversion lift, since the lift percentage is the one number sellers tend to overstate"
    },
  validate(q) {
    if (q?.reviews_per_month === undefined || String(q.reviews_per_month).trim() === "") return { ok: false, error: "REVIEWS_PER_MONTH_REQUIRED" };
    const reviews = Number(q.reviews_per_month);
    if (!Number.isInteger(reviews) || reviews < 1) return { ok: false, error: "REVIEWS_PER_MONTH_INVALID (INTEGER >= 1)" };
    if (q?.hourly_wage_usd === undefined || String(q.hourly_wage_usd).trim() === "") return { ok: false, error: "HOURLY_WAGE_USD_REQUIRED" };
    const wage = Number(q.hourly_wage_usd);
    if (!Number.isFinite(wage) || wage <= 0) return { ok: false, error: "HOURLY_WAGE_USD_INVALID (POSITIVE NUMBER)" };
    if (q?.monthly_visitors === undefined || String(q.monthly_visitors).trim() === "") return { ok: false, error: "MONTHLY_VISITORS_REQUIRED" };
    const visitors = Number(q.monthly_visitors);
    if (!Number.isInteger(visitors) || visitors < 1) return { ok: false, error: "MONTHLY_VISITORS_INVALID (INTEGER >= 1)" };
    if (q?.avg_order_value_usd === undefined || String(q.avg_order_value_usd).trim() === "") return { ok: false, error: "AVG_ORDER_VALUE_USD_REQUIRED" };
    const aov = Number(q.avg_order_value_usd);
    if (!Number.isFinite(aov) || aov <= 0) return { ok: false, error: "AVG_ORDER_VALUE_USD_INVALID (POSITIVE NUMBER)" };
    const negRaw = q.pct_negative;
    if (negRaw !== undefined && String(negRaw).trim() !== "") {
      const neg = Number(negRaw);
      if (!Number.isFinite(neg) || neg < 0 || neg > 100) return { ok: false, error: "PCT_NEGATIVE_INVALID (NUMBER 0..100)" };
    }
    const unRaw = q.unanswered_negative_pct;
    if (unRaw !== undefined && String(unRaw).trim() !== "") {
      const un = Number(unRaw);
      if (!Number.isFinite(un) || un < 0 || un > 100) return { ok: false, error: "UNANSWERED_NEGATIVE_PCT_INVALID (NUMBER 0..100)" };
    }
    const minRaw = q.avg_response_minutes;
    if (minRaw !== undefined && String(minRaw).trim() !== "") {
      const minutes = Number(minRaw);
      if (!Number.isFinite(minutes) || minutes <= 0) return { ok: false, error: "AVG_RESPONSE_MINUTES_INVALID (POSITIVE NUMBER)" };
    }
    const liftRaw = q.conversion_lift_from_responses_pct;
    if (liftRaw !== undefined && String(liftRaw).trim() !== "") {
      const lift = Number(liftRaw);
      if (!Number.isFinite(lift) || lift < 0 || lift > 100) return { ok: false, error: "CONVERSION_LIFT_FROM_RESPONSES_PCT_INVALID (NUMBER 0..100)" };
    }
    return { ok: true, value: {
      reviews_per_month: reviews,
      pct_negative: negRaw === undefined || String(negRaw).trim() === "" ? 20 : Number(negRaw),
      unanswered_negative_pct: unRaw === undefined || String(unRaw).trim() === "" ? 50 : Number(unRaw),
      avg_response_minutes: minRaw === undefined || String(minRaw).trim() === "" ? 12 : Number(minRaw),
      hourly_wage_usd: wage,
      conversion_lift_from_responses_pct: liftRaw === undefined || String(liftRaw).trim() === "" ? 2 : Number(liftRaw),
      monthly_visitors: visitors,
      avg_order_value_usd: aov,
    } };
  },
  async run(v) {
    return reviewResponseRoi(v);
  },
};

export default reviewResponseRoiTool;
