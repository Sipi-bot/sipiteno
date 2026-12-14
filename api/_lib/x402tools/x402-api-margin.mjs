// x402-api-margin: does YOUR paid API endpoint actually make money? Price
// per call minus cost per call (model inference, provider fees, hosting)
// times monthly volume, minus fixed costs, with break-even volume and an
// annual projection. Margin per call is the number that decides whether an
// x402-style endpoint is a business or an expensive hobby. Offline
// arithmetic. Send price_per_call_usd=, cost_per_call_usd=,
// calls_per_month=, fixed_monthly_usd=. $0.002 USDC on Base. Preview at
// /api/x402/x402-api-margin-preview.

const r4 = (x) => Math.round(x * 10000) / 10000;
const r2 = (x) => Math.round(x * 100) / 100;

export const apiMarginTool = {
  slug: "x402-api-margin",
  path: "/api/x402/x402-api-margin",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno API Margin",
  tags: ["apis", "economics", "pricing"],
  description: "Margin economics of a paid API endpoint: gross profit per call, margin percent, monthly gross profit, monthly net after fixed costs, break-even calls per month, annual net projection. Verdicts: margin per call under one tenth of a cent means you need volume you do not have, margin under 50 percent leaves nothing for failed calls and retries, price below cost per call means every call burns money and volume makes it worse. $0.002 USDC on Base. Preview at /api/x402/x402-api-margin-preview.",
  params: {
    price_per_call_usd: { description: "what a customer pays per API call, USD" },
    cost_per_call_usd: { description: "what each call costs you (inference, provider fees, hosting), USD" },
    calls_per_month: { description: "calls per month, whole number, 1 or more" },
    fixed_monthly_usd: { description: "optional fixed monthly costs (hosting, seats), USD, default 0" },
  },
  required: ["price_per_call_usd", "cost_per_call_usd", "calls_per_month"],
  exampleQuery: { price_per_call_usd: "0.005", cost_per_call_usd: "0.0008", calls_per_month: "138000", fixed_monthly_usd: "40" },
  outputSchema: { type: "object", properties: { margin_per_call_usd: { type: "number" }, "margin_pct": { "type": "number" }, "monthly_gross_profit_usd": { "type": "number" }, "monthly_net_profit_usd": { "type": "number" }, "annual_net_profit_usd": { "type": "number" }, "break_even_calls_per_month": { "type": "number" }, "calls_per_dollar_margin": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "margin_per_call_usd": 0.0042,
      "margin_pct": 84,
      "monthly_gross_profit_usd": 579.6,
      "monthly_net_profit_usd": 539.6,
      "annual_net_profit_usd": 6475.2,
      "break_even_calls_per_month": 9524,
      "calls_per_dollar_margin": 239,
      "money_note": "$0.005 - $0.0008 = $0.0042 per call x 138000/mo = $579.6 gross, $539.6 net after $40 fixed",
      "headline": "healthy margin: $0.0042 per call (84%), $579.6/mo gross, $539.6/mo net after fixed costs, about $6475.2/yr if volume holds; this endpoint funds itself and the next one, scale volume and keep cost per call flat",
      "action": "at 84% margin the only lever left is volume: $1738.8/mo if you triple calls, so list the endpoint everywhere agents already look"
    },
  validate(q) {
    const out = {};
    for (const k of ["price_per_call_usd", "cost_per_call_usd", "calls_per_month"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.calls_per_month) || out.calls_per_month < 1) return { ok: false, error: "calls_per_month_invalid" };
    if (q?.fixed_monthly_usd !== undefined) {
      const f = Number(q.fixed_monthly_usd);
      if (!Number.isFinite(f) || f < 0) return { ok: false, error: "fixed_monthly_usd_invalid" };
      out.fixed_monthly_usd = f;
    } else out.fixed_monthly_usd = 0;
    return { ok: true, value: out };
  },
  async run(v) {
    const marginPerCall = r4(v.price_per_call_usd - v.cost_per_call_usd);
    const marginPct = v.price_per_call_usd > 0 ? r2((marginPerCall / v.price_per_call_usd) * 100) : 0;
    const grossMonthly = r2(marginPerCall * v.calls_per_month);
    const netMonthly = r2(grossMonthly - v.fixed_monthly_usd);
    const breakEvenCalls = marginPerCall > 0 ? Math.ceil(v.fixed_monthly_usd / marginPerCall) : null;
    const annualNet = Math.round(netMonthly * 12 * 100) / 100;
    let headline, lever;
    if (v.price_per_call_usd < v.cost_per_call_usd) {
      headline = `every call loses $${r4(v.cost_per_call_usd - v.price_per_call_usd)}: price below cost means volume makes it worse, not better; raise price above $${v.cost_per_call_usd} today or turn the endpoint off and stop the bleed`;
      lever = "raise price above unit cost before anything else; no volume number fixes a negative margin per call";
    } else if (netMonthly < 0) {
      headline = `gross $${grossMonthly}/mo is real but net is -$${r2(-netMonthly)} after fixed costs: you need ${breakEvenCalls} calls/mo to break even and you are at ${v.calls_per_month}; that is ${Math.ceil(breakEvenCalls / v.calls_per_month * 10) / 10}x your volume, so distribution is the job, not pricing`;
      lever = `close the ${Math.ceil((breakEvenCalls - v.calls_per_month) * 10) / 10} calls/mo gap through listings and registries before touching cost; pricing is not the problem, traffic is`;
    } else if (marginPerCall < 0.001) {
      headline = `margin is only $${marginPerCall} per call: at ${v.calls_per_month} calls/mo that is $${grossMonthly}, but a 20 percent failure rate on retries eats most of it; either raise price ${r2(Math.ceil((0.001 / marginPerCall - 1) * 100))}% or cut cost per call, there is no room between them`;
      lever = "thin-margin endpoints die on retries: even a 10 percent failure rate erases this margin, so price for the failure rate you actually have";
    } else if (marginPct < 50) {
      headline = `margin ${marginPct}%: profitable but thin, $${grossMonthly}/mo net $${netMonthly} after fixed costs; every failed call and refund comes straight out of the $${r4(marginPerCall)} cushion, so push price or cut inference cost toward 70 percent margin`;
      lever = "push toward 70 percent margin: it absorbs failures, refunds and traffic spikes without touching your profit";
    } else {
      headline = `healthy margin: $${marginPerCall} per call (${marginPct}%), $${grossMonthly}/mo gross, $${netMonthly}/mo net after fixed costs, about $${annualNet}/yr if volume holds; this endpoint funds itself and the next one, scale volume and keep cost per call flat`;
      lever = `at ${marginPct}% margin the only lever left is volume: $${r2(marginPerCall * (v.calls_per_month * 3))}/mo if you triple calls, so list the endpoint everywhere agents already look`;
    }
    return { ok: true, result: {
      margin_per_call_usd: marginPerCall,
      margin_pct: marginPct,
      monthly_gross_profit_usd: grossMonthly,
      monthly_net_profit_usd: netMonthly,
      annual_net_profit_usd: annualNet,
      break_even_calls_per_month: breakEvenCalls,
      calls_per_dollar_margin: marginPerCall > 0 ? Math.ceil(1 / marginPerCall) : null,
      money_note: `$${r4(v.price_per_call_usd)} - $${r4(v.cost_per_call_usd)} = $${marginPerCall} per call x ${v.calls_per_month}/mo = $${grossMonthly} gross, $${netMonthly} net after $${v.fixed_monthly_usd} fixed`,
      headline,
      action: lever,
    } };
  },
};
