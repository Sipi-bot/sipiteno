// x402-refund-buffer-fit: helps an x402 batch-settlement seller size the
// refund float and buyer payout UX, using the official spec model
// (x402.org/x402-batch-settlement, Cloudflare + Coinbase authors): because
// settlements are netted offchain and redeemed onchain in batches, refunds
// and withdrawals a buyer requested between closes sit as pending money.
// Two questions decide the UX: how much refund money can be pending at once
// (max in-flight exposure), and whether you pre-fund a cash float so buyers
// get instant refunds, or let refunds ride the same batch and publish the
// window. Pre-funding costs idle cash; riding the batch costs buyer trust.
// This tool prices the exposure from the seller's own numbers: escrow
// commit per session, sessions per day, and the close interval, then gives
// one verdict: buffer_small_wins (exposure tiny, no float needed),
// buffer_tiered_wins (hold one day of refunds as float), or
// buffer_escrowed_wins (exposure too big to pre-fund, refunds ride the
// batch, publish the window). Offline math, nothing stored. Send
// escrow_commit_usd and sessions_per_day.
// $0.002 on Base. Preview at /api/x402/x402-refund-buffer-fit-preview.

const r2 = (x) => Math.round(x * 100) / 100;

export const refundBufferFitTool = {
  slug: "x402-refund-buffer-fit",
  path: "/api/x402/x402-refund-buffer-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Refund Buffer Fit",
  tags: ["apis", "payment-schemes", "ai-agents"],
  description:
    "x402-refund-buffer-fit: how big is the refund float and what payout UX for a batch-settlement seller? Max in-flight refund exposure from escrow commit x sessions x close interval, and one verdict: pre-fund a small float, tier it, or let refunds ride the batch and publish the window. Send escrow_commit_usd and sessions_per_day. $0.002 on Base.",
  params: {
    escrow_commit_usd: { description: "escrow commit per session in USD, e.g. 0.40" },
    sessions_per_day: { description: "new buyer sessions per day, e.g. 4" },
    settle_interval_days: { description: "batch close interval in days 1..30, default 7" },
  },
  required: ["escrow_commit_usd", "sessions_per_day"],
  exampleQuery: { escrow_commit_usd: "0.40", sessions_per_day: "4" },
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string" }, pending_refund_exposure_usd: { type: "number" }, "escrow_commit_usd": { "type": "number" }, "sessions_per_day": { "type": "number" }, "settle_interval_days": { "type": "number" }, "daily_refund_rate_usd": { "type": "number" }, "suggested_float_usd": { "type": "number" }, "refund_window_days": { "type": "number" }, "headline": { "type": "string" }, "action": { "type": "string" }, "spec_note": { "type": "string" }, "context_note": { "type": "string" } },
  },
  outputExample: {
      "verdict": "buffer_tiered_wins",
      "escrow_commit_usd": 0.4,
      "sessions_per_day": 4,
      "settle_interval_days": 7,
      "pending_refund_exposure_usd": 11.2,
      "daily_refund_rate_usd": 1.6,
      "suggested_float_usd": 1.6,
      "refund_window_days": 0,
      "headline": "max pending refunds between closes is $11.2: real money but pre-fundable, so hold one day of refunds ($1.6) as an instant-refund float and let the rest ride the batch",
      "action": "keep $1.6 in a hot wallet for instant refunds under that size, batch anything bigger, and publish \"instant under $1.6, settled with the next batch close (max 7 days)\" - that one line is your whole payout page",
      "spec_note": "x402.org/x402-batch-settlement (Cloudflare + Coinbase authors): settlements are netted offchain and redeemed onchain in batches, so refunds requested between closes sit as pending money until the batch closes",
      "context_note": "buyer-side counterpart to x402-settle-schedule-fit (when you close) and x402-escrow-session-fit (how much is committed per session); use it to write the payout and refund page after those two picked the mechanics"
    },
  validate(q) {
    const out = {};
    if (q?.escrow_commit_usd === undefined) return { ok: false, error: "escrow_commit_usd_required" };
    const c = Number(q.escrow_commit_usd);
    if (!Number.isFinite(c)) return { ok: false, error: "escrow_commit_usd_not_a_number" };
    if (c <= 0) return { ok: false, error: "escrow_commit_usd_must_be_positive" };
    if (c > 10000) return { ok: false, error: "escrow_commit_usd_too_high_max_10000" };
    out.escrow_commit_usd = c;
    if (q?.sessions_per_day === undefined) return { ok: false, error: "sessions_per_day_required" };
    const s = Number(q.sessions_per_day);
    if (!Number.isFinite(s)) return { ok: false, error: "sessions_per_day_not_a_number" };
    if (s < 1 || s > 100) return { ok: false, error: "sessions_per_day_out_of_range_1_to_100" };
    out.sessions_per_day = Math.floor(s);
    let interval = 7;
    if (q?.settle_interval_days !== undefined) {
      const d = Number(q.settle_interval_days);
      if (!Number.isFinite(d)) return { ok: false, error: "settle_interval_days_not_a_number" };
      if (d < 1 || d > 30) return { ok: false, error: "settle_interval_days_out_of_range_1_to_30" };
      interval = d;
    }
    out.settle_interval_days = interval;
    return { ok: true, value: out };
  },
  async run(v) {
    const { escrow_commit_usd: commit, sessions_per_day: sessions, settle_interval_days: interval } = v;

    const exposure = commit * sessions * interval;
    const dailyRefunds = commit * sessions;

    let verdict;
    let headline;
    let action;

    if (exposure < 10) {
      verdict = "buffer_small_wins";
      headline = `max pending refunds between closes is $${r2(exposure)}: a rounding error, so skip the float entirely and refund instantly out of pocket`;
      action = `refund on request immediately with no dedicated buffer; if exposure ever passes $10, switch to a tiered float - at this scale the simplest UX is the cheapest`;
    } else if (exposure <= 100) {
      verdict = "buffer_tiered_wins";
      headline = `max pending refunds between closes is $${r2(exposure)}: real money but pre-fundable, so hold one day of refunds ($${r2(dailyRefunds)}) as an instant-refund float and let the rest ride the batch`;
      action = `keep $${r2(dailyRefunds)} in a hot wallet for instant refunds under that size, batch anything bigger, and publish "instant under $${r2(dailyRefunds)}, settled with the next batch close (max ${interval} days)" - that one line is your whole payout page`;
    } else {
      verdict = "buffer_escrowed_wins";
      headline = `max pending refunds between closes is $${r2(exposure)}: too big to pre-fund, so refunds ride the same batch as payouts and the UX is honesty about the window`;
      action = `no float: publish a countdown to the next batch close on the buyer's dashboard, allow refund requests only before the close cutoff, and escrow the pending amount so buyers can see it is reserved - never make them ask where their refund is`;
    }

    return {
      ok: true,
      result: {
        verdict,
        escrow_commit_usd: commit,
        sessions_per_day: sessions,
        settle_interval_days: interval,
        pending_refund_exposure_usd: r2(exposure),
        daily_refund_rate_usd: r2(dailyRefunds),
        suggested_float_usd: verdict === "buffer_small_wins" ? 0 : verdict === "buffer_tiered_wins" ? r2(dailyRefunds) : 0,
        refund_window_days: verdict === "buffer_escrowed_wins" ? interval : 0,
        headline,
        action,
        spec_note:
          "x402.org/x402-batch-settlement (Cloudflare + Coinbase authors): settlements are netted offchain and redeemed onchain in batches, so refunds requested between closes sit as pending money until the batch closes",
        context_note:
          "buyer-side counterpart to x402-settle-schedule-fit (when you close) and x402-escrow-session-fit (how much is committed per session); use it to write the payout and refund page after those two picked the mechanics",
      },
    };
  },
};
