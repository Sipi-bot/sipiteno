// x402-eval-suite-cost: the eval battery tax. Running the full eval
// suite on every commit bills 30k tokens x 200 runs even when an 8
// percent smoke subset catches the same regressions, so 92 percent of
// the eval bill buys nothing extra. This tool prices the full-battery
// month, the smoke-per-commit month with a full nightly run, savings,
// and verdicts: more than 20 eval runs a month so smoke per run and go
// full nightly, 5 to 20 so go full weekly, or under 5 so the battery
// is cheap enough as is. Offline arithmetic. Send eval_runs_per_month=,
// suite_tokens=, smoke_pct=, price_in_per_M=. $0.002 USDC on Base.
// Preview at /api/x402/x402-eval-suite-cost-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export const evalSuiteTool = {
  slug: "x402-eval-suite-cost",
  path: "/api/x402/x402-eval-suite-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Eval Suite Cost",
  tags: ["apis", "economics", "ai-agents"],
  description: "Eval battery tax: running the full eval suite on every commit bills 30k tokens x 200 runs even when an 8 percent smoke subset catches the same regressions, so 92 percent of the eval bill buys nothing extra. Offline arithmetic, JSON, no API key, free preview endpoint. Send eval_runs_per_month=, suite_tokens=, smoke_pct=, price_in_per_M=. $0.002 USDC on Base. Preview at /api/x402/x402-eval-suite-cost-preview.",
  params: {
    eval_runs_per_month: { description: "full eval-suite runs per month, whole number" },
    suite_tokens: { description: "tokens one full-suite run bills" },
    smoke_pct: { description: "tokens the smoke subset bills, percent of a full run" },
    price_in_per_M: { description: "model input price per 1M tokens, USD" },
  },
  required: ["eval_runs_per_month", "suite_tokens", "smoke_pct", "price_in_per_M"],
  exampleQuery: { eval_runs_per_month: "200", suite_tokens: "30000", smoke_pct: "8", price_in_per_M: "3" },
  outputSchema: { type: "object", properties: { full_battery_usd: { type: "number" }, "smoke_month_usd": { "type": "number" }, "savings_smoke_usd": { "type": "number" }, "savings_share_pct": { "type": "number" }, "cost_per_run_usd": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "full_battery_usd": 18,
      "smoke_month_usd": 1.44,
      "savings_smoke_usd": 16.56,
      "savings_share_pct": 92,
      "cost_per_run_usd": 0.09,
      "money_note": "200 runs x 30000 tokens = $18/mo; 8% smoke = $1.44 (92% saved)",
      "headline": "smoke per run: 200 full-battery runs bill 30000 tokens each for $18/mo, while an 8% smoke subset guards the same code",
      "action": "run the 8% smoke subset per commit and the full battery nightly: the month drops to $1.44 plus one full run, saving $16.56 (92% of the eval bill)"
    },
  validate(q) {
    const out = {};
    for (const k of ["eval_runs_per_month", "suite_tokens", "smoke_pct", "price_in_per_M"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.eval_runs_per_month) || out.eval_runs_per_month < 1) return { ok: false, error: "eval_runs_per_month_invalid" };
    if (out.smoke_pct > 100) return { ok: false, error: "smoke_pct_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const pin = v.price_in_per_M / 1e6;
    const full = v.eval_runs_per_month * v.suite_tokens * pin;
    const smoke = v.eval_runs_per_month * v.suite_tokens * (v.smoke_pct / 100) * pin;
    const savings = Math.max(0, r4(full - smoke));
    const share = full > 0 ? Math.round(((full - smoke) / full) * 1000) / 10 : 0;
    let headline, action;
    if (v.eval_runs_per_month > 20) {
      headline = `smoke per run: ${v.eval_runs_per_month} full-battery runs bill ${v.suite_tokens} tokens each for $${r4(full)}/mo, while an ${v.smoke_pct}% smoke subset guards the same code`;
      action = `run the ${v.smoke_pct}% smoke subset per commit and the full battery nightly: the month drops to $${r4(smoke)} plus one full run, saving $${savings} (${share}% of the eval bill)`;
    } else if (v.eval_runs_per_month >= 5) {
      headline = `go full weekly: ${v.eval_runs_per_month} runs a month cost $${r4(full)}, mid-size enough that a weekly full battery with smoke in between keeps the coverage`;
      action = `keep the ${v.smoke_pct}% smoke subset per run and schedule the full battery weekly: up to $${savings}/mo back with no coverage gap beyond seven days`;
    } else {
      headline = `battery is cheap: ${v.eval_runs_per_month} full runs cost $${r4(full)}/mo, under the threshold where subsetting pays for its complexity`;
      action = `no change needed; revisit when runs pass 5 per month or the suite grows past ${v.suite_tokens} tokens, that is where the battery bill starts compounding`;
    }
    return { ok: true, result: {
      full_battery_usd: r4(full),
      smoke_month_usd: r4(smoke),
      savings_smoke_usd: savings,
      savings_share_pct: share,
      cost_per_run_usd: r4(v.suite_tokens * pin),
      money_note: `${v.eval_runs_per_month} runs x ${v.suite_tokens} tokens = $${r4(full)}/mo; ${v.smoke_pct}% smoke = $${r4(smoke)} (${share}% saved)`,
      headline,
      action,
    } };
  },
};
