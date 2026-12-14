// x402-settle-schedule-fit: helps an x402 batch-settlement seller pick how
// often to close settlement batches onchain, using the official spec model
// (x402.org/x402-batch-settlement, Cloudflare + Coinbase authors): the
// operator nets offchain and redeems in bulk, so each onchain close carries
// a fixed gas cost, while value held in escrow between closes carries a
// capital cost. Closing too often burns gas on tiny batches; closing too
// rarely locks revenue in escrow. This tool prices both sides from the
// seller's own numbers: daily volume, fixed gas per close, and annual
// capital cost, then gives the batch interval that minimizes total daily
// carry cost (closed form: d* = sqrt(2 x gas x 365 / (volume x rate)),
// from setting d(gas/d) = d(volume x d/2 x rate/365)). Verdicts:
// settle_daily_wins (high volume, gas amortizes inside one day),
// settle_every_n_days_wins (sweet spot between 1 and 7 days),
// settle_weekly_wins (low volume; gas saving beats capital cost even at a
// week, publish a float buffer so payouts never feel slow). Offline math,
// nothing stored. Send avg_price_per_call_usd and calls_per_day.
// $0.002 on Base. Preview at /api/x402/x402-settle-schedule-fit-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export const settleScheduleFitTool = {
  slug: "x402-settle-schedule-fit",
  path: "/api/x402/x402-settle-schedule-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Settle Schedule Fit",
  tags: ["apis", "payment-schemes", "ai-agents"],
  description:
    "x402-settle-schedule-fit: how often should a batch-settlement seller close batches onchain? Fixed gas per close vs capital cost of revenue held in escrow, minimized with a closed-form interval. Send avg_price_per_call_usd and calls_per_day, get one verdict (settle_daily_wins / settle_every_n_days_wins / settle_weekly_wins) with the interval and cost delta. $0.002 on Base.",
  params: {
    avg_price_per_call_usd: { description: "your average price per call in USD, e.g. 0.004" },
    calls_per_day: { description: "paid calls per day, e.g. 800" },
    gas_cost_per_settle_usd: { description: "fixed cost of one onchain close in USD, default 0.10" },
    capital_cost_pct_annual: { description: "annual cost of locked funds in percent, default 8" },
  },
  required: ["avg_price_per_call_usd", "calls_per_day"],
  exampleQuery: { avg_price_per_call_usd: "0.004", calls_per_day: "800" },
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string" }, optimal_interval_days: { type: "number" }, "avg_price_per_call_usd": { "type": "number" }, "calls_per_day": { "type": "number" }, "daily_volume_usd": { "type": "number" }, "gas_cost_per_settle_usd": { "type": "number" }, "capital_cost_pct_annual": { "type": "number" }, "carry_cost_daily_at_optimal_usd": { "type": "number" }, "carry_cost_daily_at_daily_usd": { "type": "number" }, "daily_saving_vs_daily_closes_usd": { "type": "number" }, "monthly_volume_usd": { "type": "number" }, "headline": { "type": "string" }, "action": { "type": "string" }, "spec_note": { "type": "string" }, "context_note": { "type": "string" } },
  },
  outputExample: {
      "verdict": "settle_weekly_wins",
      "avg_price_per_call_usd": 0.004,
      "calls_per_day": 800,
      "daily_volume_usd": 3.2,
      "gas_cost_per_settle_usd": 0.1,
      "capital_cost_pct_annual": 8,
      "optimal_interval_days": 16.89,
      "carry_cost_daily_at_optimal_usd": 0.0167,
      "carry_cost_daily_at_daily_usd": 0.1004,
      "daily_saving_vs_daily_closes_usd": 0.0836,
      "monthly_volume_usd": 96,
      "headline": "800 calls/day is $3.2/day: low volume means the optimal interval computes past a week, but operationally a week is the sane ceiling - buyers should not wait longer than that to see funds move",
      "action": "close once a week and publish it: with a weekly schedule your carry cost is $0.0167/day vs $0.1004/day at daily closes, and a small float buffer covers any payout that cannot wait",
      "spec_note": "x402.org/x402-batch-settlement (Cloudflare + Coinbase authors): the operator nets offchain and redeems in bulk, so each onchain close carries fixed gas while escrow between closes carries capital cost",
      "context_note": "use after x402-batch-settle-fit picked the batch scheme and x402-escrow-session-fit sized the sessions; this tool sets the close cadence"
    },
  validate(q) {
    const out = {};
    if (q?.avg_price_per_call_usd === undefined) return { ok: false, error: "avg_price_per_call_usd_required" };
    const p = Number(q.avg_price_per_call_usd);
    if (!Number.isFinite(p)) return { ok: false, error: "avg_price_per_call_usd_not_a_number" };
    if (p <= 0) return { ok: false, error: "avg_price_per_call_usd_must_be_positive" };
    if (p > 10000) return { ok: false, error: "avg_price_per_call_usd_too_high_max_10000" };
    out.avg_price_per_call_usd = p;
    if (q?.calls_per_day === undefined) return { ok: false, error: "calls_per_day_required" };
    const c = Number(q.calls_per_day);
    if (!Number.isFinite(c)) return { ok: false, error: "calls_per_day_not_a_number" };
    if (c < 1 || c > 10000000) return { ok: false, error: "calls_per_day_out_of_range_1_to_10000000" };
    out.calls_per_day = Math.floor(c);
    let gas = 0.1;
    if (q?.gas_cost_per_settle_usd !== undefined) {
      const g = Number(q.gas_cost_per_settle_usd);
      if (!Number.isFinite(g)) return { ok: false, error: "gas_cost_per_settle_usd_not_a_number" };
      if (g < 0 || g > 100) return { ok: false, error: "gas_cost_per_settle_usd_out_of_range_0_to_100" };
      gas = g;
    }
    out.gas_cost_per_settle_usd = gas;
    let rate = 8;
    if (q?.capital_cost_pct_annual !== undefined) {
      const r = Number(q.capital_cost_pct_annual);
      if (!Number.isFinite(r)) return { ok: false, error: "capital_cost_pct_annual_not_a_number" };
      if (r < 0 || r > 50) return { ok: false, error: "capital_cost_pct_annual_out_of_range_0_to_50" };
      rate = r;
    }
    out.capital_cost_pct_annual = rate;
    return { ok: true, value: out };
  },
  async run(v) {
    const price = Number(v.avg_price_per_call_usd);
    const calls = Math.floor(Number(v.calls_per_day));
    const gas = v.gas_cost_per_settle_usd === undefined || v.gas_cost_per_settle_usd === "" ? 0.1 : Number(v.gas_cost_per_settle_usd);
    const pct = v.capital_cost_pct_annual === undefined || v.capital_cost_pct_annual === "" ? 8 : Number(v.capital_cost_pct_annual);

    const volume = price * calls;
    const rate = pct / 100;
    const dStar = Math.sqrt((2 * gas * 365) / (volume * rate));
    const carry = (d) => gas / d + volume * (d / 2) * (rate / 365);

    let verdict;
    let headline;
    let action;

    if (dStar < 1) {
      verdict = "settle_daily_wins";
      headline = `${calls} calls/day at $${price}/call is $${r2(volume)}/day of volume: gas amortizes inside a single day, so holding escrow longer costs more than the close does`;
      action = `close the batch once per day at minimum; the optimal interval computes below 1 day, so daily is your floor and same-day is fine on busy days`;
    } else if (dStar <= 7) {
      verdict = "settle_every_n_days_wins";
      const n = Math.max(1, Math.round(dStar));
      headline = `your sweet spot is closing roughly every ${n} day${n === 1 ? "" : "s"}: at $${r2(volume)}/day of volume, that balances close gas against escrow carry almost exactly`;
      action = `set the batch close schedule to every ${n} day${n === 1 ? "" : "s"}; if a day's unnetted value passes $${r2(volume * n)}, close early - the schedule is a ceiling, not a promise`;
    } else {
      verdict = "settle_weekly_wins";
      headline = `${calls} calls/day is $${r2(volume)}/day: low volume means the optimal interval computes past a week, but operationally a week is the sane ceiling - buyers should not wait longer than that to see funds move`;
      action = `close once a week and publish it: with a weekly schedule your carry cost is $${r4(carry(7))}/day vs $${r4(carry(1))}/day at daily closes, and a small float buffer covers any payout that cannot wait`;
    }

    return {
      ok: true,
      result: {
        verdict,
        avg_price_per_call_usd: price,
        calls_per_day: calls,
        daily_volume_usd: r2(volume),
        gas_cost_per_settle_usd: gas,
        capital_cost_pct_annual: pct,
        optimal_interval_days: r2(dStar),
        carry_cost_daily_at_optimal_usd: r4(carry(Math.min(dStar, 7))),
        carry_cost_daily_at_daily_usd: r4(carry(1)),
        daily_saving_vs_daily_closes_usd: r4(carry(1) - carry(Math.min(dStar, 7))),
        monthly_volume_usd: r2(volume * 30),
        headline,
        action,
        spec_note:
          "x402.org/x402-batch-settlement (Cloudflare + Coinbase authors): the operator nets offchain and redeems in bulk, so each onchain close carries fixed gas while escrow between closes carries capital cost",
        context_note:
          "use after x402-batch-settle-fit picked the batch scheme and x402-escrow-session-fit sized the sessions; this tool sets the close cadence",
      },
    };
  },
};
