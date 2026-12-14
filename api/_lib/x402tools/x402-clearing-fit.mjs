// x402-clearing-fit: tells an x402 API seller whether the brand-new "clearing"
// payment scheme fits their API, or whether upto / batch-settlement / plain
// per-call payment is the better move. On 12 Dec 2026 the x402 repository
// merged the clearing scheme specification (PR 4619, commit 557f566) and the
// @x402/base TypeScript client and server (PR 4620, commit 5a74911). Clearing
// settles payments through an offchain clearing operator that countersigns
// payment states drawn from pre-funded client balances, nets obligations
// across counterparties offchain, and periodically anchors netted closes on a
// backing network ledger. It targets high-frequency, low-value payments where
// per-payment ledger transactions are too slow or expensive, while avoiding
// per-merchant payment channels: one deposit funds a client's balance. The
// tradeoffs are real: buyers and sellers take counterparty exposure to the
// operator, sellers receive netted closes periodically instead of per-payment
// settlement, and reconciliation uses an offchain payment digest (the spec
// says callers MUST NOT treat `transaction` as an onchain hash) with
// settlement_pending resolved by retrying the identical signed payload.
// This tool prices that decision from your price per call, daily call
// volume and current settlement latency. Offline arithmetic, nothing stored.
// Send avg_price_usd=. $0.002 on Base. Preview at /api/x402/x402-clearing-fit-preview.

const r2 = (x) => Math.round(x * 100) / 100;

export const clearingFitTool = {
  slug: "x402-clearing-fit",
  path: "/api/x402/x402-clearing-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Clearing Fit",
  tags: ["apis", "payment-schemes", "ai-agents"],
  description:
    "Clearing scheme fit for x402 APIs: the clearing spec and @x402/base client (PR 4619/4620, merged 12 Dec 2026) settle through an offchain operator with pre-funded balances and netted closes - built for high-frequency low-value calls; tradeoffs: operator holds deposits, reconciliation by offchain digest not a tx hash. Send avg_price_usd and calls_per_day, get one verdict (clearing_wins / upto_instead / batch_instead / keep_direct). $0.002 on Base. Preview at /api/x402/x402-clearing-fit-preview.",
  params: {
    avg_price_usd: { description: "your average price per call in USD, e.g. 0.004" },
    calls_per_day: { description: "expected paid calls per day, default 200" },
    settle_latency_s: { description: "your current onchain settlement latency in seconds (Base ~2-5, Cardano ~20 for one confirmation), default 20" },
  },
  required: ["avg_price_usd"],
  exampleQuery: { avg_price_usd: "0.004", calls_per_day: "800" },
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string" }, avg_price_usd: { type: "number" }, "calls_per_day": { "type": "number" }, "settle_latency_s": { "type": "number" }, "monthly_volume_usd": { "type": "number" }, "worst_case_serial_settle_minutes_per_day": { "type": "number" }, "latency_share_of_call_second": { "type": "number" }, "headline": { "type": "string" }, "action": { "type": "string" }, "counterparty_note": { "type": "string" }, "money_note": { "type": "string" }, "news_context": { "type": "object" } },
  },
  outputExample: {
      "verdict": "clearing_wins",
      "avg_price_usd": 0.004,
      "calls_per_day": 800,
      "settle_latency_s": 20,
      "monthly_volume_usd": 96,
      "worst_case_serial_settle_minutes_per_day": 267,
      "latency_share_of_call_second": 33.333,
      "headline": "this is the spec's target profile: $0.004/call at 800 calls/day is high-frequency low-value - clearing gives preconfirmation before the resource ships, vs 20s onchain per call today (267 min/day of worst-case serial wait)",
      "action": "pilot clearing on the Base scheme (@x402/base, PR 4620): one deposit per buyer funds every call, you receive periodic netted closes, and reconciliation keys on the offchain payment digest - never query a block explorer for it; keep your direct rail as fallback while the scheme is new",
      "counterparty_note": "buyers pre-fund with the operator and you get netted closes, not per-payment settlement - that is operator credit exposure plus payout lag on $96/month of volume",
      "money_note": "clearing does not make payments cheaper, it moves where you wait and who you trust: preconfirmation replaces block waits, but operator credit exposure and digest-based reconciliation replace per-payment settlement you can audit on-chain",
      "news_context": {
        "source": "x402 clearing scheme spec PR 4619 (commit 557f566) and @x402/base TypeScript client/server PR 4620 (commit 5a74911), both merged 12 Dec 2026; spec: offchain operator countersigns pre-funded payment states, periodic netted onchain closes, upfront payment flow required, settlement_pending resolved by retrying the identical signed payload",
        "clearing_status": "spec merged 12 Dec 2026, Base TypeScript binding shipped same day - shipping-grade on Base only",
        "note": "verify the released SDK behaviour before going live; this tool prices the design, not the release"
      }
    },
  validate(q) {
    const out = {};
    if (q?.avg_price_usd === undefined) return { ok: false, error: "avg_price_usd_required" };
    const p = Number(q.avg_price_usd);
    if (!Number.isFinite(p)) return { ok: false, error: "avg_price_usd_not_a_number" };
    if (p <= 0) return { ok: false, error: "avg_price_usd_must_be_positive" };
    if (p > 10000) return { ok: false, error: "avg_price_usd_too_high_max_10000" };
    out.avg_price_usd = p;
    let calls = 200;
    if (q?.calls_per_day !== undefined) {
      const c = Number(q.calls_per_day);
      if (!Number.isFinite(c)) return { ok: false, error: "calls_per_day_not_a_number" };
      if (c < 1 || c > 1000000) return { ok: false, error: "calls_per_day_out_of_range_1_to_1000000" };
      calls = Math.floor(c);
    }
    out.calls_per_day = calls;
    let lat = 20;
    if (q?.settle_latency_s !== undefined) {
      const l = Number(q.settle_latency_s);
      if (!Number.isFinite(l)) return { ok: false, error: "settle_latency_s_not_a_number" };
      if (l < 0 || l > 3600) return { ok: false, error: "settle_latency_s_out_of_range_0_to_3600" };
      lat = l;
    }
    out.settle_latency_s = lat;
    return { ok: true, value: out };
  },
  async run(v) {
    const { avg_price_usd: price, calls_per_day: calls, settle_latency_s: lat } = v;

    const monthlyVolume = price * calls * 30;
    // Worst case if every call waits on its own onchain confirmation before
    // the buyer gets the response (preconfirmation schemes cut this to ~0).
    const latencyMinutesPerDay = Math.round((calls * lat) / 60);
    const latencySharePct = r2((Math.min(lat, 60) / 60) * 1000) / 10;

    let verdict;
    let headline;
    let action;
    let counterparty_note;

    if (price > 0.5) {
      verdict = "keep_direct";
      headline = `at $${price}/call the per-payment ledger transaction is cheap noise, not a bottleneck - clearing's operator custody and digest reconciliation are overhead you would take for nothing`;
      action = "keep direct per-payment settlement; re-check clearing only if you add a high-volume micro-priced tier";
      counterparty_note = "none taken today - that is exactly the point at this price";
    } else if (price <= 0.01 && calls >= 500) {
      verdict = "clearing_wins";
      headline = `this is the spec's target profile: $${price}/call at ${calls} calls/day is high-frequency low-value - clearing gives preconfirmation before the resource ships, vs ${lat}s onchain per call today (${latencyMinutesPerDay} min/day of worst-case serial wait)`;
      action = `pilot clearing on the Base scheme (@x402/base, PR 4620): one deposit per buyer funds every call, you receive periodic netted closes, and reconciliation keys on the offchain payment digest - never query a block explorer for it; keep your direct rail as fallback while the scheme is new`;
      counterparty_note = `buyers pre-fund with the operator and you get netted closes, not per-payment settlement - that is operator credit exposure plus payout lag on $${r2(monthlyVolume)}/month of volume`;
    } else if (price <= 0.01) {
      verdict = "upto_instead";
      headline = `$${price}/call is micro-priced but ${calls} calls/day does not need an operator: the upto scheme (EIP-3009 path merged 3 Dec) already cuts per-call signing to one capped signature, with no counterparty to trust`;
      action = `ship upto for the signing savings first; move to clearing when volume grows past ~500 calls/day or buyers start funding balances anyway`;
      counterparty_note = "upto keeps funds on the rail with no operator in the middle - strictly less trust";
    } else {
      verdict = "batch_instead";
      headline = `mid-band price $${price}/call: per-payment settlement is affordable, so the batching schemes fit better than clearing - batch-settlement grants access immediately and settles later in batches, no operator custody`;
      action = "use batch-settlement for the ops relief; revisit clearing only for a dedicated micro-priced tier";
      counterparty_note = "batching keeps settlement on the ledger between you and the buyer - no operator credit risk";
    }

    return {
      ok: true,
      result: {
        verdict,
        avg_price_usd: price,
        calls_per_day: calls,
        settle_latency_s: lat,
        monthly_volume_usd: r2(monthlyVolume),
        worst_case_serial_settle_minutes_per_day: latencyMinutesPerDay,
        latency_share_of_call_second: latencySharePct,
        headline,
        action,
        counterparty_note,
        money_note:
          "clearing does not make payments cheaper, it moves where you wait and who you trust: preconfirmation replaces block waits, but operator credit exposure and digest-based reconciliation replace per-payment settlement you can audit on-chain",
        news_context: {
          source:
            "x402 clearing scheme spec PR 4619 (commit 557f566) and @x402/base TypeScript client/server PR 4620 (commit 5a74911), both merged 12 Dec 2026; spec: offchain operator countersigns pre-funded payment states, periodic netted onchain closes, upfront payment flow required, settlement_pending resolved by retrying the identical signed payload",
          clearing_status: "spec merged 12 Dec 2026, Base TypeScript binding shipped same day - shipping-grade on Base only",
          note: "verify the released SDK behaviour before going live; this tool prices the design, not the release",
        },
      },
    };
  },
};
