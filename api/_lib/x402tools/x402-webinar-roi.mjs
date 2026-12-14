// x402-webinar-roi: before an agent books the next paid Zoom webinar, score the
// last one. Registrants times attendance_rate_pct give attendees; attendees
// times conversion_pct give customers; customers times avg_deal_usd give
// revenue against cost_total_usd. One call answers "scale it, tune it, or kill
// it": scale_webinar / tune_webinar / kill_webinar. Pure math, no network.
// $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export function webinarVerdict(roi_pct) {
  if (roi_pct >= 100) return "scale_webinar";
  if (roi_pct >= 0) return "tune_webinar";
  return "kill_webinar";
}

export function webinarRoi({ registrants, attendance_rate_pct, conversion_pct, avg_deal_usd, cost_total_usd } = {}) {
  const regs = Number(registrants);
  const att = Number(attendance_rate_pct) || 40;
  const conv = Number(conversion_pct) || 8;
  const deal = Number(avg_deal_usd);
  const cost = Number(cost_total_usd);

  const attendees = r2((regs * att) / 100);
  const customers = r2((attendees * conv) / 100);
  const revenue = r2(customers * deal);
  const roi_pct = cost > 0 ? r2(((revenue - cost) / cost) * 100) : 0;
  const cost_per_lead = regs > 0 ? r4(cost / regs) : 0;
  const cost_per_customer = customers > 0 ? r4(cost / customers) : 0;
  const verdict = webinarVerdict(roi_pct);

  const copy = {
    scale_webinar: {
      money_note: "webinar roi: each dollar spent on this webinar came back with a dollar or more on top - the registration source, the deck and the offer are aligned, so the next budget dollar belongs here",
      headline: `scale_webinar: ${regs} registrants -> ${attendees} attendees -> ${customers} customers -> ${revenue.toFixed(2)} USD revenue vs ${cost.toFixed(2)} USD cost - roi ${roi_pct.toFixed(2)}% (${cost_per_lead.toFixed(4)} USD per lead, ${cost_per_customer.toFixed(4)} USD per customer)`,
      action: "book the next webinar with the same or higher budget; re-run after the next cohort if attendance or conversion drifts more than a few points",
    },
    tune_webinar: {
      money_note: "webinar roi: the webinar paid for itself but underperformed the scale bar - revenue covers cost without doubling it, so the funnel is leaky somewhere between registration and close",
      headline: `tune_webinar: ${regs} registrants -> ${attendees} attendees -> ${customers} customers -> ${revenue.toFixed(2)} USD revenue vs ${cost.toFixed(2)} USD cost - roi ${roi_pct.toFixed(2)}% (${cost_per_lead.toFixed(4)} USD per lead, ${cost_per_customer.toFixed(4)} USD per customer)`,
      action: "keep the webinar but fix one lever before re-booking - attendance_rate, conversion or deal size; re-run with the improved figure before committing the next budget",
    },
    kill_webinar: {
      money_note: "webinar roi: the webinar lost money outright - revenue did not even cover cost_total_usd, so this channel is burning budget that a second email or a retargeting spend would return",
      headline: `kill_webinar: ${regs} registrants -> ${attendees} attendees -> ${customers} customers -> ${revenue.toFixed(2)} USD revenue vs ${cost.toFixed(2)} USD cost - roi ${roi_pct.toFixed(2)}% (${cost_per_lead.toFixed(4)} USD per lead, ${cost_per_customer.toFixed(4)} USD per customer)`,
      action: "stop booking webinars on this budget line; revisit only if a materially cheaper promotion channel or a higher-value offer changes the inputs - re-run with those new numbers first",
    },
  };

  return {
    attendees,
    customers,
    revenue,
    roi_pct,
    cost_per_lead,
    cost_per_customer,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const webinarRoiTool = {
  slug: "x402-webinar-roi",
  path: "/api/x402/x402-webinar-roi",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Webinar ROI",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-webinar-roi scores a Zoom webinar funnel: registrants x attendance_rate_pct = attendees, x conversion_pct = customers, x avg_deal_usd = revenue vs cost_total_usd. Use before booking or budgeting the next webinar. Returns roi_pct, cost_per_lead, cost_per_customer, scale_webinar / tune_webinar / kill_webinar. Pure math, no network. $0.002 on Base. Params: registrants= (required), attendance_rate_pct=, conversion_pct=, avg_deal_usd= (required), cost_total_usd= (required).",
  params: {
    registrants: { description: "webinar registrations, required, integer >= 1" },
    attendance_rate_pct: { description: "share of registrants who attended, percent 0-100, default 40" },
    conversion_pct: { description: "share of attendees who became customers, percent 0-100, default 8" },
    avg_deal_usd: { description: "average deal size per converted customer in USD, required, > 0" },
    cost_total_usd: { description: "total webinar cost (ads, tooling, speaker time priced in) in USD, required, > 0" },
  },
  required: ["registrants", "avg_deal_usd", "cost_total_usd"],
  exampleQuery: {
    registrants: "500",
    attendance_rate_pct: "40",
    conversion_pct: "8",
    avg_deal_usd: "250",
    cost_total_usd: "1200",
  },
  outputSchema: {
    type: "object",
    properties: {
      attendees: { type: "number" },
      customers: { type: "number" },
      revenue: { type: "number" },
      roi_pct: { type: "number" },
      cost_per_lead: { type: "number" },
      cost_per_customer: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["attendees", "customers", "revenue", "roi_pct", "cost_per_lead", "cost_per_customer", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "attendees": 200,
      "customers": 16,
      "revenue": 4000,
      "roi_pct": 233.33,
      "cost_per_lead": 2.4,
      "cost_per_customer": 75,
      "verdict": "scale_webinar",
      "money_note": "webinar roi: each dollar spent on this webinar came back with a dollar or more on top - the registration source, the deck and the offer are aligned, so the next budget dollar belongs here",
      "headline": "scale_webinar: 500 registrants -> 200 attendees -> 16 customers -> 4000.00 USD revenue vs 1200.00 USD cost - roi 233.33% (2.4000 USD per lead, 75.0000 USD per customer)",
      "action": "book the next webinar with the same or higher budget; re-run after the next cohort if attendance or conversion drifts more than a few points"
    },
  validate(q) {
    if (q?.registrants === undefined || String(q.registrants).trim() === "") return { ok: false, error: "REGISTRANTS_REQUIRED" };
    const regs = Number(q.registrants);
    if (!Number.isInteger(regs) || regs < 1) return { ok: false, error: "REGISTRANTS_INVALID (INTEGER >= 1)" };
    if (q?.avg_deal_usd === undefined || String(q.avg_deal_usd).trim() === "") return { ok: false, error: "AVG_DEAL_USD_REQUIRED" };
    const deal = Number(q.avg_deal_usd);
    if (!Number.isFinite(deal) || deal <= 0) return { ok: false, error: "AVG_DEAL_USD_INVALID (POSITIVE NUMBER)" };
    if (q?.cost_total_usd === undefined || String(q.cost_total_usd).trim() === "") return { ok: false, error: "COST_TOTAL_USD_REQUIRED" };
    const cost = Number(q.cost_total_usd);
    if (!Number.isFinite(cost) || cost <= 0) return { ok: false, error: "COST_TOTAL_USD_INVALID (POSITIVE NUMBER)" };
    const attRaw = q.attendance_rate_pct;
    if (attRaw !== undefined && String(attRaw).trim() !== "") {
      const att = Number(attRaw);
      if (!Number.isFinite(att) || att < 0 || att > 100) return { ok: false, error: "ATTENDANCE_RATE_PCT_INVALID (NUMBER 0-100)" };
    }
    const convRaw = q.conversion_pct;
    if (convRaw !== undefined && String(convRaw).trim() !== "") {
      const conv = Number(convRaw);
      if (!Number.isFinite(conv) || conv < 0 || conv > 100) return { ok: false, error: "CONVERSION_PCT_INVALID (NUMBER 0-100)" };
    }
    return { ok: true, value: {
      registrants: regs,
      attendance_rate_pct: attRaw === undefined || String(attRaw).trim() === "" ? 40 : Number(attRaw),
      conversion_pct: convRaw === undefined || String(convRaw).trim() === "" ? 8 : Number(convRaw),
      avg_deal_usd: deal,
      cost_total_usd: cost,
    } };
  },
  async run(v) {
    return webinarRoi(v);
  },
};

export default webinarRoiTool;
