// x402-revenue-churn: gross vs net revenue churn, quick ratio, and the
// 12-month MRR projection if today's rates hold. Gross churn is the money
// you lost to cancellations and downgrades; net churn is what is left after
// expansion revenue from upgrades. Net churn under zero means existing
// customers grow your revenue with no new sales: the leakiest-proof state
// in SaaS. Quick ratio is expansion revenue divided by churned revenue.
// Offline arithmetic. Send starting_mrr_usd=, lost_mrr_usd=,
// expansion_mrr_usd=, period_months=. $0.002 USDC on Base. Preview at
// /api/x402/x402-revenue-churn-preview.

const r2 = (x) => Math.round(x * 100) / 100;

export const revenueChurnTool = {
  slug: "x402-revenue-churn",
  path: "/api/x402/x402-revenue-churn",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Revenue Churn",
  tags: ["saas", "retention", "revenue"],
  description: "Gross vs net revenue churn from real MRR numbers: gross churn rate, net revenue retention, net churn rate, quick ratio verdict (4+ excellent, 2-4 healthy, under 1 shrinking), projected MRR 12 months out, and a verdict: net negative churn means customers grow revenue with no new sales, under 90 percent retention means the bucket leaks faster than you pour. Works for any period length. $0.002 USDC on Base. Preview at /api/x402/x402-revenue-churn-preview.",
  params: {
    starting_mrr_usd: { description: "MRR at the start of the period, USD, positive number" },
    lost_mrr_usd: { description: "MRR lost to cancellations and downgrades in the period, USD, 0 or more" },
    expansion_mrr_usd: { description: "MRR gained from upgrades and add-ons from existing customers, USD, 0 or more" },
    period_months: { description: "length of the period in months, 1 to 12" },
  },
  required: ["starting_mrr_usd", "lost_mrr_usd", "expansion_mrr_usd", "period_months"],
  exampleQuery: { starting_mrr_usd: "20000", lost_mrr_usd: "1800", expansion_mrr_usd: "1200", period_months: "3" },
  outputSchema: { type: "object", properties: { gross_churn_pct: { type: "number" }, "net_churn_pct": { "type": "number" }, "net_revenue_retention_pct": { "type": "number" }, "quick_ratio": { "type": "number" }, "quick_ratio_band": { "type": "string" }, "projected_mrr_12mo": { "type": "number" }, "projected_growth_pct": { "type": "number" }, "end_of_period_mrr": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "gross_churn_pct": 9,
      "net_churn_pct": 3,
      "net_revenue_retention_pct": 97,
      "quick_ratio": 0.67,
      "quick_ratio_band": "shrinking",
      "projected_mrr_12mo": 17706,
      "projected_growth_pct": -11.47,
      "end_of_period_mrr": 19400,
      "money_note": "gross churn 9% vs net 3%: $20000 MRR, lost $1800, expanded $1200 over 3m, NRR 97%",
      "headline": "retention 97%: close to the 100 percent line, the base holds its own; the fastest lever is expansion revenue (upgrades, seats, add-ons) because each expansion dollar cancels a churn dollar one for one",
      "action": "quick ratio 0.67: you churn more revenue from existing customers than you expand; fix retention first, every new sale walks into a leaking bucket"
    },
  validate(q) {
    const out = {};
    for (const k of ["starting_mrr_usd", "lost_mrr_usd", "expansion_mrr_usd", "period_months"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v)) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (out.starting_mrr_usd <= 0) return { ok: false, error: "starting_mrr_usd_invalid" };
    if (out.lost_mrr_usd < 0 || out.expansion_mrr_usd < 0) return { ok: false, error: "negative_mrr" };
    if (!Number.isInteger(out.period_months) || out.period_months < 1 || out.period_months > 12) return { ok: false, error: "period_months_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const grossPct = r2((v.lost_mrr_usd / v.starting_mrr_usd) * 100);
    const nrrPct = r2(((v.starting_mrr_usd - v.lost_mrr_usd + v.expansion_mrr_usd) / v.starting_mrr_usd) * 100);
    const netPct = r2(((v.lost_mrr_usd - v.expansion_mrr_usd) / v.starting_mrr_usd) * 100);
    const quickRatio = v.lost_mrr_usd > 0 ? r2(v.expansion_mrr_usd / v.lost_mrr_usd) : null;
    const factor = 1 + (v.expansion_mrr_usd - v.lost_mrr_usd) / v.starting_mrr_usd;
    const steps = 12 / v.period_months;
    const projected = Math.round(v.starting_mrr_usd * Math.pow(factor, steps));
    const growthPct = r2(((projected / v.starting_mrr_usd) - 1) * 100);
    let qrBand, qrAction;
    if (quickRatio === null) { qrBand = "zero churn"; qrAction = "no churned revenue this period: rare and excellent, keep the survey running so a dip shows up early"; }
    else if (quickRatio >= 4) { qrBand = "excellent"; qrAction = "quick ratio " + quickRatio + ": expansion dwarfs churn, growth is self-sustaining from existing customers"; }
    else if (quickRatio >= 2) { qrBand = "healthy"; qrAction = "quick ratio " + quickRatio + ": expansion covers churn with room to spare; push annual plans and add-ons to push it above 4"; }
    else if (quickRatio >= 1) { qrBand = "watch"; qrAction = "quick ratio " + quickRatio + ": expansion barely outpaces churn, one bad month flips you negative; interview churned accounts this week before spending on new sales"; }
    else { qrBand = "shrinking"; qrAction = "quick ratio " + quickRatio + ": you churn more revenue from existing customers than you expand; fix retention first, every new sale walks into a leaking bucket"; }
    let headline;
    if (nrrPct > 100) {
      headline = `net negative churn: existing customers grew revenue ${r2(nrrPct - 100)}% net of churn, so the base itself compounds with zero new sales; this is the strongest SaaS position there is, lean into upsells and raise prices for new cohorts`;
    } else if (nrrPct >= 95) {
      headline = `retention ${nrrPct}%: close to the 100 percent line, the base holds its own; the fastest lever is expansion revenue (upgrades, seats, add-ons) because each expansion dollar cancels a churn dollar one for one`;
    } else if (nrrPct >= 90) {
      headline = `retention ${nrrPct}%: the bucket leaks faster than good benchmarks allow; over a year this base shrinks to about $${projected} with no new sales, so fix the top churn reason before buying growth`;
    } else {
      headline = `retention ${nrrPct}%: deep leak, gross churn ${grossPct}% is above healthy levels; growth spending cannot outrun this, so win-back campaigns and a fix for the top cancellation reason come first`;
    }
    return { ok: true, result: {
      gross_churn_pct: grossPct,
      net_churn_pct: netPct,
      net_revenue_retention_pct: nrrPct,
      quick_ratio: quickRatio,
      quick_ratio_band: qrBand,
      projected_mrr_12mo: projected,
      projected_growth_pct: growthPct,
      end_of_period_mrr: Math.round(v.starting_mrr_usd - v.lost_mrr_usd + v.expansion_mrr_usd),
      money_note: `gross churn ${grossPct}% vs net ${netPct}%: $${v.starting_mrr_usd} MRR, lost $${v.lost_mrr_usd}, expanded $${v.expansion_mrr_usd} over ${v.period_months}m, NRR ${nrrPct}%`,
      headline,
      action: qrAction,
    } };
  },
};
