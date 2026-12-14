// x402-escrow-session-fit: helps an x402 API seller shape escrow session
// lifecycle params (commit size, tiering, expiry) for the batch-settlement
// scheme, using the official spec model (x402.org/x402-batch-settlement,
// Cloudflare + Coinbase authors): the buyer opens a session by committing
// funds into EVM escrow or a channel; every interaction carries a signed
// cumulative voucher; the 402 header advertises a signed "up to" ceiling per
// interaction and the seller captures only actual usage against the escrow.
// Sessions have explicit limits, signed ceilings, and defined buyer refund
// and withdrawal exit ramps. This tool answers the seller's lifecycle design
// question: how big should the per-session escrow commit be, one tier or
// several, and when a long-lived session with top-up beats fresh short
// sessions. Arithmetic on the seller's own numbers: commit = price x usage
// ceiling per session; monthly volume = commit x sessions/day x 30; max
// locked funds = concurrent exposure (sessions/day in flight during commit
// round-trip). Verdicts: single_session_wins (one small session per task
// run), tiered_sessions_wins (light/heavy signed ceilings), live_topup_wins
// (long-lived session + top-up without re-auth). Offline math, nothing
// stored. Send price_per_call_usd and calls_per_session.
// $0.002 on Base. Preview at /api/x402/x402-escrow-session-fit-preview.

const r2 = (x) => Math.round(x * 100) / 100;

export const escrowSessionFitTool = {
  slug: "x402-escrow-session-fit",
  path: "/api/x402/x402-escrow-session-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Escrow Session Fit",
  tags: ["apis", "payment-schemes", "ai-agents"],
  description:
    "Escrow session lifecycle fit for x402 batch-settlement sellers: how big the per-session escrow commit should be (price x signed usage ceiling), one tier or several, and when a long-lived session with top-up beats fresh short sessions - with monthly volume and max-locked-funds math. Send price_per_call_usd and calls_per_session, get one verdict (single_session_wins / tiered_sessions_wins / live_topup_wins) plus refund exposure. $0.002 on Base. Preview at /api/x402/x402-escrow-session-fit-preview.",
  params: {
    price_per_call_usd: { description: "your average price per call in USD, e.g. 0.004" },
    calls_per_session: { description: "calls a typical buyer session consumes, e.g. 100" },
    sessions_per_day: { description: "escrow sessions your typical buyer opens per day, default 4" },
  },
  required: ["price_per_call_usd", "calls_per_session"],
  exampleQuery: { price_per_call_usd: "0.004", calls_per_session: "100" },
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string" }, escrow_commit_usd: { type: "number" }, "price_per_call_usd": { "type": "number" }, "calls_per_session": { "type": "number" }, "sessions_per_day": { "type": "number" }, "max_locked_funds_usd": { "type": "number" }, "monthly_volume_usd": { "type": "number" }, "headline": { "type": "string" }, "action": { "type": "string" }, "refund_note": { "type": "string" }, "spec_note": { "type": "string" }, "context_note": { "type": "string" } },
  },
  outputExample: {
      "verdict": "tiered_sessions_wins",
      "price_per_call_usd": 0.004,
      "calls_per_session": 100,
      "sessions_per_day": 4,
      "escrow_commit_usd": 0.4,
      "max_locked_funds_usd": 1.6,
      "monthly_volume_usd": 48,
      "headline": "usage varies too much for one ceiling: at $0.004/call a flat $0.4 commit either locks too much for light buyers or cuts off heavy ones mid-session - two signed tiers fit both",
      "action": "ship two tiers, e.g. light $0.1 (up to 25 calls) and heavy $0.4 (up to 100 calls), each its own signed session ceiling - the 402 header advertises the ceiling, unused escrow returns via the refund exit ramp",
      "refund_note": "max locked per buyer is $1.6 at the heavy tier (4 concurrent x $0.4); keep refunds at the tier ceiling so partial-session math never enters your dispute flow",
      "spec_note": "x402.org/x402-batch-settlement (Cloudflare + Coinbase authors): buyer commits into EVM escrow or channel, every interaction carries a signed cumulative voucher, 402 header advertises signed up-to ceilings, seller captures actual usage, buyers keep defined refund and withdrawal exit ramps",
      "context_note": "use after x402-batch-settle-fit picked the batch scheme; this tool sizes its session lifecycle"
    },
  validate(q) {
    const out = {};
    if (q?.price_per_call_usd === undefined) return { ok: false, error: "price_per_call_usd_required" };
    const p = Number(q.price_per_call_usd);
    if (!Number.isFinite(p)) return { ok: false, error: "price_per_call_usd_not_a_number" };
    if (p <= 0) return { ok: false, error: "price_per_call_usd_must_be_positive" };
    if (p > 10000) return { ok: false, error: "price_per_call_usd_too_high_max_10000" };
    out.price_per_call_usd = p;
    if (q?.calls_per_session === undefined) return { ok: false, error: "calls_per_session_required" };
    const c = Number(q.calls_per_session);
    if (!Number.isFinite(c)) return { ok: false, error: "calls_per_session_not_a_number" };
    if (c < 1 || c > 100000) return { ok: false, error: "calls_per_session_out_of_range_1_to_100000" };
    out.calls_per_session = Math.floor(c);
    let s = 4;
    if (q?.sessions_per_day !== undefined) {
      const sd = Number(q.sessions_per_day);
      if (!Number.isFinite(sd)) return { ok: false, error: "sessions_per_day_not_a_number" };
      if (sd < 1 || sd > 100) return { ok: false, error: "sessions_per_day_out_of_range_1_to_100" };
      s = Math.floor(sd);
    }
    out.sessions_per_day = s;
    return { ok: true, value: out };
  },
  async run(v) {
    const { price_per_call_usd: price, calls_per_session: calls, sessions_per_day: sessions } = v;

    const commit = price * calls;
    const monthlyVolume = commit * sessions * 30;
    const maxLocked = commit * sessions;

    let verdict;
    let headline;
    let action;
    let refund_note;

    if (calls <= 50) {
      verdict = "single_session_wins";
      headline = `${calls} calls/session at $${price}/call means one small escrow commit of $${r2(commit)} covers a whole session - a single tier is easier to reason about and refund than any tier table`;
      action = `advertise one signed ceiling of $${r2(commit)} per session, settle in bulk on your schedule, and let unused escrow flow back through the spec's refund exit ramp`;
      refund_note = `max locked per buyer at any time is $${r2(maxLocked)} (${sessions} concurrent session${sessions === 1 ? "" : "s"} x $${r2(commit)}) - small enough to refund in full on every complaint without dispute math`;
    } else if (calls <= 2000) {
      verdict = "tiered_sessions_wins";
      headline = `usage varies too much for one ceiling: at $${price}/call a flat $${r2(commit)} commit either locks too much for light buyers or cuts off heavy ones mid-session - two signed tiers fit both`;
      action = `ship two tiers, e.g. light $${r2(commit * 0.25)} (up to ${Math.floor(calls * 0.25)} calls) and heavy $${r2(commit)} (up to ${calls} calls), each its own signed session ceiling - the 402 header advertises the ceiling, unused escrow returns via the refund exit ramp`;
      refund_note = `max locked per buyer is $${r2(maxLocked)} at the heavy tier (${sessions} concurrent x $${r2(commit)}); keep refunds at the tier ceiling so partial-session math never enters your dispute flow`;
    } else {
      verdict = "live_topup_wins";
      headline = `${calls} calls/session is a long-running workload: $${r2(commit)} commits and $${r2(maxLocked)} locked per buyer turn session management into an ops chore, and expiry mid-job kills long tasks`;
      action = `run one long-lived session per buyer with signed limits and in-session top-up instead of fresh commits: the spec's session model keeps the voucher hot path unchanged while the escrow grows on demand - set expiry long enough to cover a full job and honor withdrawal as the buyer's exit`;
      refund_note = `locked funds scale to $${r2(maxLocked)} (${sessions} concurrent x $${r2(commit)}) - top-up means locks grow with real usage, so publish a plain refund policy for the session remainder before you take the first commit`;
    }

    return {
      ok: true,
      result: {
        verdict,
        price_per_call_usd: price,
        calls_per_session: calls,
        sessions_per_day: sessions,
        escrow_commit_usd: r2(commit),
        max_locked_funds_usd: r2(maxLocked),
        monthly_volume_usd: r2(monthlyVolume),
        headline,
        action,
        refund_note,
        spec_note:
          "x402.org/x402-batch-settlement (Cloudflare + Coinbase authors): buyer commits into EVM escrow or channel, every interaction carries a signed cumulative voucher, 402 header advertises signed up-to ceilings, seller captures actual usage, buyers keep defined refund and withdrawal exit ramps",
        context_note:
          "use after x402-batch-settle-fit picked the batch scheme; this tool sizes its session lifecycle",
      },
    };
  },
};
