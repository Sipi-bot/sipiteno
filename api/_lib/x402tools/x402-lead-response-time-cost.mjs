// x402-lead-response-time-cost: before a founder budgets an SDR or a routing
// automation, price slow speed-to-lead like the decay curve it is - leads
// contacted at the current response time vs at 5 minutes, contacts and deals
// recovered by answering fast, monthly revenue delta, and payback on the
// automation. One call answers "should we buy speed, route cheaply, or is
// slow fine": buy_speed / cheap_routing / slow_ok. Pure math, no network.
// $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;

const DAYS_PER_MONTH = 30.44;

export function speedVerdict(monthly_upside_usd, automation_cost_usd) {
  if (!(monthly_upside_usd > 0)) return "slow_ok";
  const payback = automation_cost_usd / monthly_upside_usd;
  if (payback <= 1) return "buy_speed";
  if (payback <= 6) return "cheap_routing";
  return "slow_ok";
}

export function leadResponseTimeCost({ leads_per_month, acv_usd, current_response_hours, contact_rate_now_pct, contact_rate_at_5min_pct, automation_cost_usd, close_rate_pct } = {}) {
  const leads = Number(leads_per_month) || 0;
  const acv = Number(acv_usd) || 0;
  const hours = Number(current_response_hours) || 0;
  const rateNow = Number(contact_rate_now_pct) || 0;
  const rateFast = Number(contact_rate_at_5min_pct) || 0;
  const automation = Number(automation_cost_usd) || 0;
  const close = Number.isFinite(Number(close_rate_pct)) ? Number(close_rate_pct) : 10;

  const leads_contacted_now = r2((leads * rateNow) / 100);
  const leads_contacted_at_5min = r2((leads * rateFast) / 100);
  const leads_recovered = r2(leads_contacted_at_5min - leads_contacted_now);
  const deals_recovered = r2((leads_recovered * close) / 100);
  const revenue_delta_monthly = r2(((leads_recovered * close) / 100) * acv);
  const revenue_delta_annual = r2(revenue_delta_monthly * 12);
  const automation_cost_usd_r2 = r2(automation);
  const net_monthly_gain = r2(revenue_delta_monthly - automation_cost_usd_r2);
  const payback_months = revenue_delta_monthly > 0 ? r2(automation_cost_usd_r2 / revenue_delta_monthly) : 0;
  const payback_days = revenue_delta_monthly > 0 ? r2((automation_cost_usd_r2 / revenue_delta_monthly) * DAYS_PER_MONTH) : 0;
  const verdict = speedVerdict(revenue_delta_monthly, automation_cost_usd_r2);
  const noGap = revenue_delta_monthly <= 0;

  const copy = {
    buy_speed: {
      money_note: "lead response cost: the speed gap is the biggest line item on the board - the routing automation pays for itself inside the first month and every recovered deal after that is margin, so fund it now",
      headline: `buy_speed: ${leads_contacted_now.toLocaleString("en-US")} of ${leads.toLocaleString("en-US")} monthly leads are reached after ${hours}h of silence vs ${leads_contacted_at_5min.toLocaleString("en-US")} at 5 minutes - ${leads_recovered.toLocaleString("en-US")} recovered contacts, ${deals_recovered.toFixed(2)} extra deals worth ${revenue_delta_monthly.toFixed(2)} USD/month, automation pays back in ${payback_days.toFixed(2)} days (${automation_cost_usd_r2.toFixed(2)} USD)`,
      action: "fund the routing automation this month; instrument contact-rate-by-response-time so recovered leads are attributed, and re-run with the measured close rate after one quarter",
    },
    cheap_routing: {
      money_note: "lead response cost: the decay is real but the recovered pipeline repays the automation on a quarterly horizon, not next month - budget it, and track recovered contacts per month against the invoice",
      headline: `cheap_routing: answering in 5 minutes instead of ${hours}h recovers ${leads_recovered.toLocaleString("en-US")} contacts (${deals_recovered.toFixed(2)} deals, ${revenue_delta_monthly.toFixed(2)} USD/month) against a ${automation_cost_usd_r2.toFixed(2)} USD/month automation - payback ${payback_months.toFixed(2)} months`,
      action: "budget the automation but stage the rollout - start with the highest-ACV lead sources first and re-run the math once measured contact rates replace the estimates",
    },
    slow_ok: noGap
      ? {
          money_note: "lead response cost: contact rates barely move between the current response time and 5 minutes - speed is not the bottleneck here, spend the budget on lead volume or offer quality instead",
          headline: `slow_ok: ${leads.toLocaleString("en-US")} leads/month, contact rate ${rateNow}% now vs ${rateFast}% at 5 minutes - no recoverable contacts, response speed is not the constraint`,
          action: "skip the automation for now; re-run only if the contact-rate gap opens up or lead volume grows enough to make recovered contacts material",
        }
      : {
          money_note: "lead response cost: the recovered contacts cannot repay the automation inside 6 months at these volumes - the speed thesis does not clear the hurdle rate, so keep the cash",
          headline: `slow_ok: ${leads_recovered.toLocaleString("en-US")} recoverable contacts worth ${revenue_delta_monthly.toFixed(2)} USD/month cannot repay a ${automation_cost_usd_r2.toFixed(2)} USD/month automation inside 6 months (payback ${payback_months.toFixed(2)} months)`,
          action: "do not buy the automation at this price - renegotiate the tooling cost or re-run on a higher-ACV segment where recovered deals carry more revenue",
        },
  };

  const chosen = copy[verdict];

  return {
    leads_per_month: leads,
    leads_contacted_now,
    leads_contacted_at_5min,
    leads_recovered,
    deals_recovered,
    revenue_delta_monthly,
    revenue_delta_annual,
    automation_cost_usd: automation_cost_usd_r2,
    net_monthly_gain,
    payback_months,
    payback_days,
    verdict,
    money_note: chosen.money_note,
    headline: chosen.headline,
    action: chosen.action,
  };
}

// --- tool object ---

export const leadResponseTimeCostTool = {
  slug: "x402-lead-response-time-cost",
  path: "/api/x402/x402-lead-response-time-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Lead Response Time Cost",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-lead-response-time-cost prices slow speed-to-lead: contacts recovered by answering leads in 5 minutes instead of your current hours, deals and revenue delta, payback on the routing automation. Verdict buy_speed / cheap_routing / slow_ok. Pure math, no network. $0.002 on Base. Params: leads_per_month=, acv_usd=, current_response_hours=, contact_rate_now_pct=, contact_rate_at_5min_pct=, automation_cost_usd= (all required), close_rate_pct=.",
  params: {
    leads_per_month: { description: "inbound leads per month, required, integer >= 1" },
    acv_usd: { description: "average contract value per closed deal in USD, required, > 0" },
    current_response_hours: { description: "current average first-response time in hours, required, > 0" },
    contact_rate_now_pct: { description: "share of leads actually contacted at the current response time in %, required, 0..100" },
    contact_rate_at_5min_pct: { description: "expected contact rate if every lead is answered within 5 minutes in %, required, 0..100" },
    automation_cost_usd: { description: "monthly cost of the routing/automation tool in USD, required, > 0" },
    close_rate_pct: { description: "contact-to-close rate in %, default 10" },
  },
  required: ["leads_per_month", "acv_usd", "current_response_hours", "contact_rate_now_pct", "contact_rate_at_5min_pct", "automation_cost_usd"],
  exampleQuery: {
    leads_per_month: "300",
    acv_usd: "6000",
    current_response_hours: "18",
    contact_rate_now_pct: "25",
    contact_rate_at_5min_pct: "78",
    automation_cost_usd: "350",
    close_rate_pct: "10",
  },
  outputSchema: {
    type: "object",
    properties: {
      leads_per_month: { type: "number" },
      leads_contacted_now: { type: "number" },
      leads_contacted_at_5min: { type: "number" },
      leads_recovered: { type: "number" },
      deals_recovered: { type: "number" },
      revenue_delta_monthly: { type: "number" },
      revenue_delta_annual: { type: "number" },
      automation_cost_usd: { type: "number" },
      net_monthly_gain: { type: "number" },
      payback_months: { type: "number" },
      payback_days: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["leads_per_month", "leads_contacted_now", "leads_contacted_at_5min", "leads_recovered", "deals_recovered", "revenue_delta_monthly", "revenue_delta_annual", "automation_cost_usd", "net_monthly_gain", "payback_months", "payback_days", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "leads_per_month": 300,
      "leads_contacted_now": 75,
      "leads_contacted_at_5min": 234,
      "leads_recovered": 159,
      "deals_recovered": 15.9,
      "revenue_delta_monthly": 95400,
      "revenue_delta_annual": 1144800,
      "automation_cost_usd": 350,
      "net_monthly_gain": 95050,
      "payback_months": 0,
      "payback_days": 0.11,
      "verdict": "buy_speed",
      "money_note": "lead response cost: the speed gap is the biggest line item on the board - the routing automation pays for itself inside the first month and every recovered deal after that is margin, so fund it now",
      "headline": "buy_speed: 75 of 300 monthly leads are reached after 18h of silence vs 234 at 5 minutes - 159 recovered contacts, 15.90 extra deals worth 95400.00 USD/month, automation pays back in 0.11 days (350.00 USD)",
      "action": "fund the routing automation this month; instrument contact-rate-by-response-time so recovered leads are attributed, and re-run with the measured close rate after one quarter"
    },
  validate(q) {
    if (q?.leads_per_month === undefined || String(q.leads_per_month).trim() === "") return { ok: false, error: "LEADS_PER_MONTH_REQUIRED" };
    const leads = Number(q.leads_per_month);
    if (!Number.isInteger(leads) || leads < 1) return { ok: false, error: "LEADS_PER_MONTH_INVALID (INTEGER >= 1)" };
    if (q?.acv_usd === undefined || String(q.acv_usd).trim() === "") return { ok: false, error: "ACV_USD_REQUIRED" };
    const acv = Number(q.acv_usd);
    if (!Number.isFinite(acv) || acv <= 0) return { ok: false, error: "ACV_USD_INVALID (POSITIVE NUMBER)" };
    if (q?.current_response_hours === undefined || String(q.current_response_hours).trim() === "") return { ok: false, error: "CURRENT_RESPONSE_HOURS_REQUIRED" };
    const hours = Number(q.current_response_hours);
    if (!Number.isFinite(hours) || hours <= 0) return { ok: false, error: "CURRENT_RESPONSE_HOURS_INVALID (POSITIVE NUMBER)" };
    if (q?.contact_rate_now_pct === undefined || String(q.contact_rate_now_pct).trim() === "") return { ok: false, error: "CONTACT_RATE_NOW_PCT_REQUIRED" };
    const rateNow = Number(q.contact_rate_now_pct);
    if (!Number.isFinite(rateNow) || rateNow < 0 || rateNow > 100) return { ok: false, error: "CONTACT_RATE_NOW_PCT_INVALID (NUMBER 0..100)" };
    if (q?.contact_rate_at_5min_pct === undefined || String(q.contact_rate_at_5min_pct).trim() === "") return { ok: false, error: "CONTACT_RATE_AT_5MIN_PCT_REQUIRED" };
    const rateFast = Number(q.contact_rate_at_5min_pct);
    if (!Number.isFinite(rateFast) || rateFast < 0 || rateFast > 100) return { ok: false, error: "CONTACT_RATE_AT_5MIN_PCT_INVALID (NUMBER 0..100)" };
    if (q?.automation_cost_usd === undefined || String(q.automation_cost_usd).trim() === "") return { ok: false, error: "AUTOMATION_COST_USD_REQUIRED" };
    const automation = Number(q.automation_cost_usd);
    if (!Number.isFinite(automation) || automation <= 0) return { ok: false, error: "AUTOMATION_COST_USD_INVALID (POSITIVE NUMBER)" };
    const closeRaw = q.close_rate_pct;
    if (closeRaw !== undefined && String(closeRaw).trim() !== "") {
      const close = Number(closeRaw);
      if (!Number.isFinite(close) || close < 0 || close > 100) return { ok: false, error: "CLOSE_RATE_PCT_INVALID (NUMBER 0..100)" };
    }
    return { ok: true, value: {
      leads_per_month: leads,
      acv_usd: acv,
      current_response_hours: hours,
      contact_rate_now_pct: rateNow,
      contact_rate_at_5min_pct: rateFast,
      automation_cost_usd: automation,
      close_rate_pct: closeRaw === undefined || String(closeRaw).trim() === "" ? 10 : Number(closeRaw),
    } };
  },
  async run(v) {
    return leadResponseTimeCost(v);
  },
};

export default leadResponseTimeCostTool;
