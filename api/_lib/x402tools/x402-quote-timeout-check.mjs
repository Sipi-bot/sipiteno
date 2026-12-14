// x402-quote-timeout-check: how long the signature you are about to give
// stays usable, read straight off the 402 quote's maxTimeoutSeconds. A
// December 2026 sample of 90,879 public listings found 97.1% of quotes
// live 5 minutes or less, 1.8% over a day, and the longest asked for
// 37 days: an agent that signs one of those leaves an open authorization
// on its wallet for over a month. This tool grades the window
// (short_lived up to 15 min, extended_window up to 24 h,
// open_authorization beyond a day), sizes the worst-case floating
// commitment at the buyer's signing cadence, and tells the agent what a
// safe signing policy looks like. Offline arithmetic on the quote you
// paste. Send max_timeout_seconds=, quoted_amount_usd=,
// signings_per_day=. $0.002 USDC on Base. Preview at
// /api/x402/x402-quote-timeout-check-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

// December 2026 market sample: 90,879 listings read from the public
// catalog (spendctl listings snapshot, 2026-12-01). Used as the yardstick,
// not as this seller's promise.
const MARKET = {
  sample_listings: 90879,
  median_timeout_seconds: 300,
  share_within_5_min: 97.1,
  share_over_1_day: 1.8,
  longest_timeout_seconds: 3196859,
};

export const quoteTimeoutTool = {
  slug: "x402-quote-timeout-check",
  path: "/api/x402/x402-quote-timeout-check",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Quote Timeout Check",
  tags: ["apis", "security", "ai-agents"],
  description:
    "Quote timeout check: the 402 quote's maxTimeoutSeconds is how long the seller can settle your signature. December 2026 sample of 90,879 listings: 97.1% live <=5 minutes, 1.8% over a day, longest 37 days. Grades the window short_lived (<=15 min), extended_window (<=24 h), open_authorization (>1 day), sizes worst-case floating commitment and a signing policy. Send max_timeout_seconds=, quoted_amount_usd=, signings_per_day=. $0.002 on Base. Preview at /api/x402/x402-quote-timeout-check-preview.",
  params: {
    max_timeout_seconds: { description: "maxTimeoutSeconds from the 402 quote's accepts entry" },
    quoted_amount_usd: { description: "USD amount the quote asks for" },
    signings_per_day: { description: "how many such quotes your agent signs per day, whole number" },
  },
  required: ["max_timeout_seconds", "quoted_amount_usd", "signings_per_day"],
  exampleQuery: { max_timeout_seconds: "3196859", quoted_amount_usd: "0.05", signings_per_day: "20" },
  outputSchema: { type: "object", properties: { verdict: { type: "string" }, window_days: { type: "number" }, "window_seconds": { "type": "number" }, "window_hours": { "type": "number" }, "verdict_limits": { "type": "object" }, "quoted_amount_usd": { "type": "number" }, "signings_per_day": { "type": "number" }, "committed_per_day_usd": { "type": "number" }, "committed_month_usd": { "type": "number" }, "market": { "type": "object" }, "headline": { "type": "string" }, "action": { "type": "string" }, "money_note": { "type": "string" } } },
  outputExample: {
      "verdict": "open_authorization",
      "window_seconds": 3196859,
      "window_hours": 888.02,
      "window_days": 37.0007,
      "verdict_limits": {
        "short_lived_max_seconds": 900,
        "extended_window_max_seconds": 86400
      },
      "quoted_amount_usd": 0.05,
      "signings_per_day": 20,
      "committed_per_day_usd": 1,
      "committed_month_usd": 30,
      "market": {
        "sample_listings": 90879,
        "median_timeout_seconds": 300,
        "share_within_5_min": 97.1,
        "share_over_1_day": 1.8,
        "longest_timeout_seconds": 3196859
      },
      "headline": "open authorization: 37.0007 days is far past the market's 97th percentile; signing commits 0.05 USD for 37.0007 days at the seller's discretion",
      "action": "do not sign at this window without an escrow or a delivery-verified seller; ask for the same call quoted at 300 seconds, or cap signing at one quote per workflow step and log each settlement address",
      "money_note": "worst case at 20 signings/day: $1 committed per day, $30/mo floating if settlement lags the window"
    },
  validate(q) {
    const out = {};
    for (const k of ["max_timeout_seconds", "quoted_amount_usd"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v <= 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (q?.signings_per_day === undefined) return { ok: false, error: "signings_per_day_required" };
    const sp = Number(q.signings_per_day);
    if (!Number.isInteger(sp) || sp < 1) return { ok: false, error: "signings_per_day_invalid" };
    out.signings_per_day = sp;
    return { ok: true, value: out };
  },
  async run(v) {
    const secs = v.max_timeout_seconds;
    const hours = r2(secs / 3600);
    const days = r4(secs / 86400);
    // Upper bound on money floating: every quote of the day still
    // unsettled, seller may settle any of them up to the window's end.
    const committedPerDay = r4(v.quoted_amount_usd * v.signings_per_day);
    const committedMonth = r4(committedPerDay * 30);
    let verdict, headline, action;
    if (secs <= 900) {
      verdict = "short_lived";
      headline = `safe window: ${r2(secs / 60)} minutes is at or under the 15 minute safety line and matches the market median of 5 minutes`;
      action = `sign freely; standard practice is a 5 minute quote, and a seller that needs more should explain why in its listing or docs`;
    } else if (secs <= 86400) {
      verdict = "extended_window";
      headline = `extended window: ${hours} hours (${days} days) is ${Math.round((secs / 900) * 10) / 10}x the 15 minute safety line; the signature stays settleable all that time`;
      action = `sign only if the workflow needs the long tail (queued jobs, batch settlement) and the seller is delivery-verified; otherwise ask for a short re-quote per call`;
    } else {
      verdict = "open_authorization";
      headline = `open authorization: ${days} days is far past the market's 97th percentile; signing commits ${v.quoted_amount_usd} USD for ${days} days at the seller's discretion`;
      action = `do not sign at this window without an escrow or a delivery-verified seller; ask for the same call quoted at 300 seconds, or cap signing at one quote per workflow step and log each settlement address`;
    }
    const moneyNote = committedPerDay > 0
      ? `worst case at ${v.signings_per_day} signings/day: $${committedPerDay} committed per day, $${committedMonth}/mo floating if settlement lags the window`
      : "no floating commitment";
    return { ok: true, result: {
      verdict,
      window_seconds: secs,
      window_hours: hours,
      window_days: days,
      verdict_limits: { short_lived_max_seconds: 900, extended_window_max_seconds: 86400 },
      quoted_amount_usd: v.quoted_amount_usd,
      signings_per_day: v.signings_per_day,
      committed_per_day_usd: committedPerDay,
      committed_month_usd: committedMonth,
      market: MARKET,
      headline,
      action,
      money_note: moneyNote,
    } };
  },
};
