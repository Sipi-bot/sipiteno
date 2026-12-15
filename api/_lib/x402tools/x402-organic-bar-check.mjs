// x402-organic-bar-check: are you a real x402 business or part of the dust?
// Dec 2026 signal: x402stats.io's State of x402 report set the de-facto bar
// for a "real" seller - organic wallets need >= $100 revenue in the window,
// >= 3 distinct buyers, and average payment >= $0.001. Only 88 of 13,933
// receiving wallets cleared it; the median wallet earned $0.01. Sellers now
// have a visible line between commerce and dust. This tool takes your month's
// numbers and tells you exactly how far you are from the bar, criterion by
// criterion, with the cheapest lever to pull first. Deterministic arithmetic,
// no chain scan needed. SaaS analog: eligibility checkers / benchmark tools.
// $0.002 USDC on Base.

const BAR = { revenue_usd: 100, distinct_buyers: 3, avg_payment_usd: 0.001 };

export const organicBarCheckTool = {
  slug: "x402-organic-bar-check",
  path: "/api/x402/x402-organic-bar-check",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Organic Bar Check",
  tags: ["x402", "security", "apis"],
  description:
    "x402-organic-bar-check: Are you a real x402 business or part of the dust? The State of x402 report set the de-facto bar - $100 monthly revenue, 3+ distinct buyers, average payment $0.001+ - and only 88 of 13,933 receiving wallets cleared it. Send revenue_usd=, buyers= and avg_payment_usd= (or total_usd and calls= and we compute it) and get a pass/fail per criterion, the exact gaps, and the cheapest lever to pull first. $0.002 USDC on Base.",
  params: {
    revenue_usd: { description: "Your revenue in the window, USD" },
    buyers: { description: "Distinct buyers in the window" },
    avg_payment_usd: { description: "Average payment size, USD (optional if calls given)" },
    calls: { description: "Optional: number of paid calls; we compute avg_payment_usd from revenue/calls" },
  },
  required: ["revenue_usd", "buyers"],
  exampleQuery: {
    revenue_usd: "42.50",
    buyers: "2",
    avg_payment_usd: "0.002",
  },
  outputSchema: {
    type: "object",
    properties: {
      revenue_usd: { type: "number" },
      buyers: { type: "number" },
      avg_payment_usd: { type: "number" },
      criteria: { type: "array", items: { type: "object" } },
      organic_pass: { type: "boolean" },
      gaps: { type: "array", items: { type: "string" } },
      cheapest_lever: { type: "string" },
      checked_at: { type: "string" },
    },
    required: ["revenue_usd", "buyers", "avg_payment_usd", "criteria", "organic_pass", "gaps", "cheapest_lever", "checked_at"],
  },
  outputExample: {
    revenue_usd: 42.5,
    buyers: 2,
    avg_payment_usd: 0.002,
    criteria: [
      { key: "revenue_usd", value: 42.5, bar: 100, pass: false },
      { key: "distinct_buyers", value: 2, bar: 3, pass: false },
      { key: "avg_payment_usd", value: 0.002, bar: 0.001, pass: true },
    ],
    organic_pass: false,
    gaps: ["Revenue $42.50 is $57.50 under the $100 bar.", "2 buyers - need 1 more distinct buyer."],
    cheapest_lever: "Get 1 more distinct buyer: one new paying customer clears the buyer criterion; revenue needs ~29 more $0.002 calls from them.",
    checked_at: "2026-12-17T00:00:00.000Z",
  },
  gradeOf(score) {
    if (score >= 90) return "A";
    if (score >= 75) return "B";
    if (score >= 60) return "C";
    if (score >= 40) return "D";
    if (score >= 20) return "E";
    return "F";
  },
  validate(q) {
    const revenue = Number(q?.revenue_usd);
    const buyers = Number(q?.buyers);
    if (!isFinite(revenue) || revenue < 0) return { ok: false, error: "invalid_revenue", hint: "send revenue_usd= your window revenue in USD" };
    if (!isFinite(buyers) || buyers < 0 || Math.floor(buyers) !== buyers) return { ok: false, error: "invalid_buyers", hint: "send buyers= distinct buyer count (whole number)" };
    let avg = Number(q?.avg_payment_usd);
    const calls = q?.calls !== undefined && q?.calls !== "" ? Number(q.calls) : null;
    if ((!q?.avg_payment_usd || !isFinite(avg)) && calls != null && isFinite(calls) && calls > 0) {
      avg = revenue / calls;
    } else if (!isFinite(avg) || avg < 0) {
      return { ok: false, error: "invalid_avg", hint: "send avg_payment_usd= or calls= so we can compute it" };
    }
    return { ok: true, value: { revenue, buyers, avg, calls } };
  },
  async run(v) {
    const revenue = Number(v.revenue), buyers = Math.floor(Number(v.buyers)), avg = Number(v.avg);
    const criteria = [
      { key: "revenue_usd", value: Number(revenue.toFixed(2)), bar: BAR.revenue_usd, pass: revenue >= BAR.revenue_usd },
      { key: "distinct_buyers", value: buyers, bar: BAR.distinct_buyers, pass: buyers >= BAR.distinct_buyers },
      { key: "avg_payment_usd", value: Number(avg.toFixed(4)), bar: BAR.avg_payment_usd, pass: avg >= BAR.avg_payment_usd },
    ];
    const organic_pass = criteria.every(c => c.pass);
    const gaps = [];
    for (const c of criteria) {
      if (c.pass) continue;
      if (c.key === "revenue_usd") gaps.push(`Revenue $${c.value.toFixed(2)} is $${(c.bar - c.value).toFixed(2)} under the $${c.bar} bar.`);
      if (c.key === "distinct_buyers") gaps.push(`${c.value} buyers - need ${c.bar - c.value} more distinct buyer${c.bar - c.value > 1 ? "s" : ""}.`);
      if (c.key === "avg_payment_usd") gaps.push(`Average payment $${c.value.toFixed(4)} is under the $${c.bar} minimum.`);
    }
    // cheapest lever: the criterion closest to passing
    let cheapest_lever = "All three criteria pass - you are an organic wallet. Keep the buyers diversified and the payments above dust.";
    if (!organic_pass) {
      const failing = criteria.filter(c => !c.pass);
      // deterministic business priority: buyers first (one new buyer can clear two criteria), then price floor, then revenue
      const priority = { distinct_buyers: 0, avg_payment_usd: 1, revenue_usd: 2 };
      const nearest = failing.sort((a, b) => priority[a.key] - priority[b.key])[0];
      if (nearest.key === "distinct_buyers") {
        const need = BAR.distinct_buyers - buyers;
        const perCall = Math.max(avg, 0.002);
        const extraRevenue = Math.max(0, BAR.revenue_usd - revenue);
        cheapest_lever = `Get ${need} more distinct buyer${need > 1 ? "s" : ""}: that clears the buyer criterion, and ~${Math.ceil(extraRevenue / perCall)} more $${perCall.toFixed(3)} calls from new buyers would also close the revenue gap.`;
      } else if (nearest.key === "avg_payment_usd") {
        cheapest_lever = `Raise the minimum price above $${BAR.avg_payment_usd}: your average payment is $${avg.toFixed(4)}; one price floor at $0.002 clears this criterion with zero new buyers.`;
      } else {
        const need = BAR.revenue_usd - revenue;
        const perCall = Math.max(avg, 0.002);
        cheapest_lever = `Close the revenue gap: ~${Math.ceil(need / perCall)} more $${perCall.toFixed(3)} paid calls (~$${need.toFixed(2)}) clears the $100 bar.`;
      }
    }
    const passed = criteria.filter(c => c.pass).length;
    const score = Math.round((passed / 3) * 100);
    return {
      ok: true,
      result: {
        revenue_usd: Number(revenue.toFixed(2)),
        buyers: buyers,
        avg_payment_usd: Number(avg.toFixed(4)),
        criteria,
        organic_pass,
        gaps,
        cheapest_lever,
        checked_at: new Date().toISOString(),
      },
    };
  },
};
