// x402-runway: how many months your company lives. Runway is the
// scariest number in business and the simplest: cash divided by net
// burn. From cash, MRR and monthly expenses it returns net burn,
// months of runway, the cash-out month, the extra MRR that extends
// you to a target horizon, and a verdict on earning versus raising.
// Offline arithmetic. Send cash_usd=, mrr_usd=, monthly_expenses_usd=,
// target_runway_months=. $0.002 USDC on Base. Preview at
// /api/x402/x402-runway-preview.

const r2 = (x) => Math.round(x * 100) / 100;

export const runwayTool = {
  slug: "x402-runway",
  path: "/api/x402/x402-runway",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Runway",
  tags: ["startup", "finance", "runway"],
  description:
    "x402 runway calculator: How many months your company lives: net burn from cash, MRR and expenses, months of runway, the month you run out, extra MRR needed to reach a target horizon, and a verdict on earning your way out versus raising. Offline arithmetic. Send cash_usd=, mrr_usd=, monthly_expenses_usd=, target_runway_months=. $0.002 USDC on Base. Preview at /api/x402/x402-runway-preview.",
  params: {
    cash_usd: { description: "cash in the bank now, USD" },
    mrr_usd: { description: "monthly recurring revenue, USD" },
    monthly_expenses_usd: { description: "all monthly costs, USD" },
    target_runway_months: { description: "runway horizon you want, months (18 recommended)" },
  },
  required: ["cash_usd", "mrr_usd", "monthly_expenses_usd", "target_runway_months"],
  exampleQuery: { cash_usd: "45000", mrr_usd: "6000", monthly_expenses_usd: "11000", target_runway_months: "18" },
  outputSchema: { type: "object", properties: { runway_months: { type: "number" }, "net_burn_usd_monthly": { "type": "number" }, "cash_out_month": { "type": "string" }, "profitable": { "type": "boolean" }, "target_mrr_usd": { "type": "number" }, "mrr_gap_usd": { "type": "number" }, "money_note": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "net_burn_usd_monthly": 5000,
      "runway_months": 9,
      "cash_out_month": "2027-09",
      "profitable": false,
      "target_mrr_usd": 8500,
      "mrr_gap_usd": 2500,
      "money_note": "runway 9 months: $45000 cash over $5000/mo burn; 18-month target needs $8500 MRR ($2500/mo gap)",
      "action": "tight but fixable: 9 months of runway from $45000 cash and $5000/mo burn; to live 18 months you need $8500 MRR, that is $2500/mo more revenue, which at your scale is roughly 50 small customers; earning it is slower than raising but keeps 100% of the company"
    },
  validate(q) {
    for (const k of ["cash_usd", "mrr_usd", "monthly_expenses_usd", "target_runway_months"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
    }
    const cash = Number(q.cash_usd);
    const mrr = Number(q.mrr_usd);
    const expenses = Number(q.monthly_expenses_usd);
    const target = Number(q.target_runway_months);
    if (!Number.isFinite(cash) || cash < 0) return { ok: false, error: "cash_usd_invalid" };
    if (!Number.isFinite(mrr) || mrr < 0) return { ok: false, error: "mrr_usd_invalid" };
    if (!Number.isFinite(expenses) || expenses < 0) return { ok: false, error: "monthly_expenses_usd_invalid" };
    if (!Number.isFinite(target) || target <= 0) return { ok: false, error: "target_runway_months_invalid" };
    return { ok: true, value: { cash, mrr, expenses, target } };
  },
  async run(v) {
    if (!v || typeof v !== "object" || typeof v.cash !== "number") {
      const c = this.validate(v && typeof v === "object" ? v : {});
      if (!c.ok) return { ok: false, status: 400, error: c.error, hint: c.hint, note: "no payment was taken" };
      v = c.value;
    }
    const burn = r2(v.expenses - v.mrr);
    const profitable = burn <= 0;
    const runway = profitable ? Infinity : r2(v.cash / burn);
    const targetMrr = r2(Math.max(v.mrr, v.expenses - v.cash / v.target));
    const mrrGap = r2(targetMrr - v.mrr);
    const now = new Date();
    const out = new Date(now);
    if (!profitable) out.setMonth(out.getMonth() + Math.floor(runway));
    const cashOutMonth = profitable ? null : out.toISOString().slice(0, 7);
    let action;
    if (profitable) {
      action = `profitable, runway is infinite: MRR $${v.mrr} covers all $${v.expenses} of costs with $${r2(v.mrr - v.expenses)}/mo spare, so your only job is to keep the margin, not to raise; use the surplus $${r2(v.cash + (v.mrr - v.expenses) * v.target)} you will have in ${v.target} months to fund growth instead of giving up equity`;
    } else if (runway >= v.target) {
      action = `safe: $${v.cash} cash over $${burn}/mo burn gives ${runway} months, past your ${v.target}-month target; do not raise and do not panic, spend the energy on revenue, because every $${r2(burn * v.target / 100)} of extra MRR per month adds months without selling equity`;
    } else if (runway >= 6) {
      action = `tight but fixable: ${runway} months of runway from $${v.cash} cash and $${burn}/mo burn; to live ${v.target} months you need $${targetMrr} MRR, that is $${mrrGap}/mo more revenue, which at your scale is roughly ${Math.ceil(mrrGap / 50)} small customers; earning it is slower than raising but keeps 100% of the company`;
    } else {
      action = `emergency: ${runway} months left, cash-out around ${cashOutMonth}; you have two moves and no third: cut $${r2(burn * 6)} of monthly costs this week to buy 6 months, or start selling hard for the $${mrrGap}/mo gap that gets you to ${v.target} months ($${targetMrr} MRR); raising money now, with ${runway} months left, will price your company cheaply, because investors can see the same calendar you can`;
    }
    return { ok: true, result: {
      net_burn_usd_monthly: burn,
      runway_months: profitable ? null : runway,
      cash_out_month: cashOutMonth,
      profitable: profitable,
      target_mrr_usd: targetMrr,
      mrr_gap_usd: mrrGap,
      money_note: profitable
        ? `profitable: MRR $${v.mrr} beats $${v.expenses} costs; cash $${v.cash} grows by $${r2(v.mrr - v.expenses)}/mo`
        : `runway ${runway} months: $${v.cash} cash over $${burn}/mo burn; ${v.target}-month target needs $${targetMrr} MRR ($${mrrGap}/mo gap)`,
      action,
    } };
  },
};
