// x402-retention-bar-check: are your buyers recurring, or one-and-done?
// Dec 2026 signal: Fireblocks' "Agent Economy by the Numbers" put real
// benchmarks on x402 buyer quality - 89% of Q2-2026 funded wallets topped up
// again within 30 days (up from 71% for the 2025 cohort, "the onchain
// equivalent of renewing a subscription after a trial"), and the median
// wallet now makes its first payment 18 minutes after funding (was 73 days
// in late 2025). This tool checks a seller's buyer cohort against those two
// bars: 30-day top-up rate and funding-to-first-payment latency. The
// industry bar is the floor - repeatable commerce lives above it.
// Deterministic arithmetic. SaaS analog: retention benchmark tools.
// $0.002 USDC on Base.

const BAR = { topup_rate_pct: 89, minutes_to_first_payment: 18 };

export const retentionBarCheckTool = {
  slug: "x402-retention-bar-check",
  path: "/api/x402/x402-retention-bar-check",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Retention Bar Check",
  tags: ["x402", "security", "apis"],
  description:
    "x402-retention-bar-check: Are your buyers recurring or one-and-done? Fireblocks' Agent Economy report set the bars: 89% of funded wallets top up within 30 days, and the median wallet pays 18 minutes after funding. Send funded_wallets=, topped_up_within_30d= and minutes_to_first_payment= and get pass/fail against both bars, your cohort quality vs the industry floor, and what one-and-done buyers cost you. Deterministic arithmetic. $0.002 USDC on Base.",
  params: {
    funded_wallets: { description: "Wallets funded to use your endpoint in the period" },
    topped_up_within_30d: { description: "Of those, how many topped up again within 30 days" },
    minutes_to_first_payment: { description: "Median minutes from funding to first payment on your endpoint" },
  },
  required: ["funded_wallets", "topped_up_within_30d", "minutes_to_first_payment"],
  exampleQuery: {
    funded_wallets: "40",
    topped_up_within_30d: "29",
    minutes_to_first_payment: "35",
  },
  outputSchema: {
    type: "object",
    properties: {
      funded_wallets: { type: "number" },
      topup_rate_pct: { type: "number" },
      minutes_to_first_payment: { type: "number" },
      topup_pass: { type: "boolean" },
      latency_pass: { type: "boolean" },
      industry_bar: { type: "object" },
      verdict: { type: "string" },
      fixes: { type: "array", items: { type: "string" } },
      checked_at: { type: "string" },
    },
    required: ["funded_wallets", "topup_rate_pct", "minutes_to_first_payment", "topup_pass", "latency_pass", "industry_bar", "verdict", "fixes", "checked_at"],
  },
  outputExample: {
    funded_wallets: 40,
    topup_rate_pct: 73,
    minutes_to_first_payment: 35,
    topup_pass: false,
    latency_pass: false,
    industry_bar: { topup_rate_pct: 89, minutes_to_first_payment: 18, source: "Fireblocks Agent Economy by the Numbers, Dec 2026" },
    verdict: "below_bar",
    fixes: ["Top-up rate 73% vs the 89% industry bar: 16 wallets did not return. One-off buyers at a $0.002 price fund themselves once - add a reason to come back (fresh data, quota packages, webhooks).", "Median 35 min funding-to-first-payment vs the 18 min industry bar: shorten your onboarding - the buyers now arrive pre-funded to execute one workflow."],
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
    const funded = Number(q?.funded_wallets);
    const topped = Number(q?.topped_up_within_30d);
    const minutes = Number(q?.minutes_to_first_payment);
    if (!isFinite(funded) || funded <= 0 || Math.floor(funded) !== funded) return { ok: false, error: "invalid_funded", hint: "send funded_wallets= as a positive whole number" };
    if (!isFinite(topped) || topped < 0 || Math.floor(topped) !== topped || topped > funded) return { ok: false, error: "invalid_topped", hint: "send topped_up_within_30d= as a whole number 0..funded_wallets" };
    if (!isFinite(minutes) || minutes < 0) return { ok: false, error: "invalid_minutes", hint: "send minutes_to_first_payment= as a non-negative number" };
    return { ok: true, value: { funded, topped, minutes } };
  },
  async run(v) {
    const topup_rate_pct = Math.round((v.topped / v.funded) * 100);
    const topup_pass = topup_rate_pct >= BAR.topup_rate_pct;
    const latency_pass = v.minutes <= BAR.minutes_to_first_payment;
    const verdict = topup_pass && latency_pass ? "above_bar" : "below_bar";
    const fixes = [];
    if (!topup_pass) {
      const lost = v.funded - v.topped;
      fixes.push(`Top-up rate ${topup_rate_pct}% vs the ${BAR.topup_rate_pct}% industry bar: ${lost} wallet${lost === 1 ? "" : "s"} did not return. One-off buyers at a $0.002 price fund themselves once - add a reason to come back (fresh data, quota packages, webhooks).`);
    }
    if (!latency_pass) {
      fixes.push(`Median ${Math.round(v.minutes)} min funding-to-first-payment vs the ${BAR.minutes_to_first_payment} min industry bar: shorten your onboarding - buyers now arrive pre-funded to execute one specific workflow.`);
    }
    if (topup_pass && !latency_pass) fixes.push("Retention is healthy; the gap is onboarding speed only.");
    if (verdict === "above_bar") fixes.push("Both bars cleared: your cohort renews like the industry's stickiest wallets.");
    const score = Math.round(((topup_rate_pct / BAR.topup_rate_pct) * 50) + ((Math.max(0, 1 - v.minutes / (BAR.minutes_to_first_payment * 3))) * 50));
    return {
      ok: true,
      result: {
        funded_wallets: v.funded,
        topup_rate_pct,
        minutes_to_first_payment: Math.round(v.minutes),
        topup_pass,
        latency_pass,
        industry_bar: { ...BAR, source: "Fireblocks Agent Economy by the Numbers, Dec 2026" },
        verdict,
        fixes,
        checked_at: new Date().toISOString(),
      },
    };
  },
};
