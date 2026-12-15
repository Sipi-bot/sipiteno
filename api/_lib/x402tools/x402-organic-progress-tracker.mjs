// x402-organic-progress-tracker: "am I organic yet?" with week-over-week
// progress. The organic bar from the State of x402 report ($100/mo, 3+
// buyers, $0.001+ average) is a moving target you can only hit with trend.
// The one-shot bar check tells you where you are; this tracker takes this
// week's AND last week's metrics, shows the progress per criterion, and
// projects weeks-to-organic at your current growth rate - honestly, with
// "never at this rate" when the trend is flat or negative. Deterministic
// arithmetic. SaaS analog: progress tracking toward a goal (WeightWatchers
// for x402 sellers). $0.002 USDC on Base.

const BAR = { revenue_usd: 100, distinct_buyers: 3, avg_payment_usd: 0.001 };

function pct(cur, bar) { return bar > 0 ? Math.min(100, Math.round((cur / bar) * 100)) : 0; }

export const organicProgressTrackerTool = {
  slug: "x402-organic-progress-tracker",
  path: "/api/x402/x402-organic-progress-tracker",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Organic Progress Tracker",
  tags: ["x402", "security", "apis"],
  description:
    "x402-organic-progress-tracker: Am I organic yet? Send this week's AND last week's metrics (revenue_now=, buyers_now=, avg_now=, revenue_prev=, buyers_prev=, avg_prev=) and get progress toward the organic bar per criterion, week-over-week deltas, and an honest weeks-to-organic projection - including 'never at this rate' when the trend is flat. Deterministic arithmetic. $0.002 USDC on Base.",
  params: {
    revenue_now: { description: "This week's revenue, USD" },
    buyers_now: { description: "This week's distinct buyers" },
    avg_now: { description: "This week's average payment, USD" },
    revenue_prev: { description: "Last week's revenue, USD" },
    buyers_prev: { description: "Last week's distinct buyers" },
    avg_prev: { description: "Last week's average payment, USD" },
  },
  required: ["revenue_now", "buyers_now", "avg_now", "revenue_prev", "buyers_prev", "avg_prev"],
  exampleQuery: {
    revenue_now: "12.40", buyers_now: "2", avg_now: "0.002",
    revenue_prev: "8.10", buyers_prev: "1", avg_prev: "0.002",
  },
  outputSchema: {
    type: "object",
    properties: {
      organic_now: { type: "boolean" },
      criteria: { type: "array", items: { type: "object" } },
      deltas: { type: "array", items: { type: "object" } },
      weeks_to_organic: { type: "object" },
      verdict: { type: "string" },
      advice: { type: "array", items: { type: "string" } },
      checked_at: { type: "string" },
    },
    required: ["organic_now", "criteria", "deltas", "weeks_to_organic", "verdict", "advice", "checked_at"],
  },
  outputExample: {
    organic_now: false,
    criteria: [
      { key: "revenue_usd", now: 12.4, prev: 8.1, bar: 100, progress_pct: 12, weekly_growth_pct: 53 },
      { key: "distinct_buyers", now: 2, prev: 1, bar: 3, progress_pct: 67, weekly_growth_pct: 100 },
      { key: "avg_payment_usd", now: 0.002, prev: 0.002, bar: 0.001, progress_pct: 100, weekly_growth_pct: 0 },
    ],
    deltas: [{ key: "revenue_usd", delta: 4.3 }, { key: "distinct_buyers", delta: 1 }],
    weeks_to_organic: { revenue_usd: 4, distinct_buyers: 1, avg_payment_usd: 0 },
    verdict: "on_track",
    advice: ["Buyers: one more distinct buyer clears it next week.", "Revenue: at +53%/week you cross $100 in ~4 weeks."],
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
    const num = (k) => Number(q?.[k]);
    const v = {
      revenue_now: num("revenue_now"), buyers_now: num("buyers_now"), avg_now: num("avg_now"),
      revenue_prev: num("revenue_prev"), buyers_prev: num("buyers_prev"), avg_prev: num("avg_prev"),
    };
    for (const [k, x] of Object.entries(v)) {
      if (!isFinite(x) || x < 0) return { ok: false, error: "invalid_" + k, hint: `send ${k}= as a non-negative number` };
    }
    if (v.buyers_now !== Math.floor(v.buyers_now) || v.buyers_prev !== Math.floor(v.buyers_prev)) {
      return { ok: false, error: "invalid_buyers", hint: "buyers must be whole numbers" };
    }
    return { ok: true, value: v };
  },
  async run(v) {
    const keys = ["revenue_usd", "distinct_buyers", "avg_payment_usd"];
    const now = { revenue_usd: v.revenue_now, distinct_buyers: v.buyers_now, avg_payment_usd: v.avg_now };
    const prev = { revenue_usd: v.revenue_prev, distinct_buyers: v.buyers_prev, avg_payment_usd: v.avg_prev };
    const criteria = keys.map(k => {
      const growth = prev[k] > 0 ? Math.round(((now[k] - prev[k]) / prev[k]) * 100) : (now[k] > 0 ? 100 : 0);
      return { key: k, now: Number(now[k].toFixed(4)), prev: Number(prev[k].toFixed(4)), bar: BAR[k], progress_pct: pct(now[k], BAR[k]), weekly_growth_pct: growth };
    });
    const organic_now = criteria.every(c => c.now >= c.bar);
    const deltas = criteria.filter(c => Math.abs(c.now - c.prev) > 1e-9).map(c => ({ key: c.key, delta: Number((c.now - c.prev).toFixed(4)) }));
    const weeks_to_organic = {};
    for (const c of criteria) {
      if (c.now >= c.bar) { weeks_to_organic[c.key] = 0; continue; }
      const need = c.bar - c.now;
      const gain = c.now - c.prev;
      if (gain <= 0) { weeks_to_organic[c.key] = null; continue; } // flat/negative: never at this rate
      const weeklyGain = gain; // absolute gain per week, simple linear projection
      weeks_to_organic[c.key] = Math.ceil(need / weeklyGain);
    }
    const advice = [];
    for (const c of criteria) {
      if (c.now >= c.bar) continue;
      if (c.key === "distinct_buyers") advice.push(`Buyers: ${Math.ceil(BAR.distinct_buyers - c.now)} more distinct buyer${BAR.distinct_buyers - c.now > 1 ? "s" : ""} clears it${weeks_to_organic[c.key] != null ? ` next ${weeks_to_organic[c.key] <= 1 ? "week" : weeks_to_organic[c.key] + " weeks"}` : " - but buyer growth is flat, no projection possible"}.`);
      if (c.key === "avg_payment_usd") advice.push(`Average payment: raise the price floor above $${BAR.avg_payment_usd} - no buyers needed.`);
      if (c.key === "revenue_usd") advice.push(weeks_to_organic[c.key] != null
        ? `Revenue: at the current pace you cross $100 in ~${weeks_to_organic[c.key]} week${weeks_to_organic[c.key] > 1 ? "s" : ""}.`
        : "Revenue: flat or falling week-over-week - no projection at this rate. New buyers or a price lift first.");
    }
    let verdict;
    if (organic_now) verdict = "organic";
    else {
      const open = Object.entries(weeks_to_organic).filter(([k, w]) => w !== 0);
      if (open.every(([, w]) => w == null)) verdict = "stalled";
      else if (open.some(([, w]) => w != null && w <= 4)) verdict = "on_track";
      else verdict = "slow";
    }
    const score = Math.round(criteria.reduce((a, c) => a + c.progress_pct, 0) / 3);
    return {
      ok: true,
      result: { organic_now, criteria, deltas, weeks_to_organic, verdict, advice, checked_at: new Date().toISOString() },
    };
  },
};
