// x402-batch-settle-fit: tells an x402 API seller whether the batch-settlement
// scheme fits their API, versus upto, direct per-call, or the clearing scheme.
// Basis: the official x402 batch-settlement announcement (x402.org/x402-batch-settlement,
// by Cloudflare + Coinbase authors): the buyer opens a session by committing funds
// (EVM escrow or channel); every HTTP interaction carries a cryptographic voucher,
// a cumulative IOU that increments with usage; the seller verifies vouchers with
// simple signature math - no chain lookups on the request path - and settles onchain
// in bulk, compressing many logical payments into one transaction. The 402 header can
// advertise a per-interaction ceiling (the "up to" model), and the seller captures only
// actual usage against the escrow. Escrow is explicit, limits are signed, and buyers
// keep defined refund and withdrawal semantics - trust-minimized, no operator in the
// middle (that is the key difference from the clearing scheme, where an offchain
// operator holds pre-funded buyer deposits). TS and Go SDKs ship batch-settlement
// support; Python is in development. Unlike x402-batch-cost-compare (buyer-side
// pricing-plan math), this tool prices the seller's architecture choice. Offline
// arithmetic, nothing stored. Send price_per_call_usd and calls_per_day.
// $0.002 on Base. Preview at /api/x402/x402-batch-settle-fit-preview.

const r2 = (x) => Math.round(x * 100) / 100;

export const batchSettleFitTool = {
  slug: "x402-batch-settle-fit",
  path: "/api/x402/x402-batch-settle-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Batch Settle Fit",
  tags: ["apis", "payment-schemes", "ai-agents"],
  description:
    "Batch-settlement scheme fit for x402 API sellers: buyer commits an escrow session, every call carries a signed cumulative voucher (signature math only, no chain lookups on the hot path), and you settle onchain in bulk - no operator holds funds, unlike clearing. Send price_per_call_usd and calls_per_day, get one verdict (batch_wins / upto_instead / direct_instead) with volume and settlement math. $0.002 on Base. Preview at /api/x402/x402-batch-settle-fit-preview.",
  params: {
    price_per_call_usd: { description: "your average price per call in USD, e.g. 0.004" },
    calls_per_day: { description: "expected paid calls per day, default 200" },
    batch_settlements_per_day: { description: "how often you plan to settle onchain per day, default 1" },
  },
  required: ["price_per_call_usd"],
  exampleQuery: { price_per_call_usd: "0.004", calls_per_day: "800" },
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string" }, price_per_call_usd: { type: "number" }, "calls_per_day": { "type": "number" }, "batch_settlements_per_day": { "type": "number" }, "monthly_volume_usd": { "type": "number" }, "onchain_tx_per_month_with_batch": { "type": "number" }, "onchain_tx_saved_per_month": { "type": "number" }, "compression_ratio_x": { "type": "number" }, "headline": { "type": "string" }, "action": { "type": "string" }, "counterparty_note": { "type": "string" }, "scheme_map_note": { "type": "string" }, "news_context": { "type": "object" } },
  },
  outputExample: {
      "verdict": "batch_wins",
      "price_per_call_usd": 0.004,
      "calls_per_day": 800,
      "batch_settlements_per_day": 1,
      "monthly_volume_usd": 96,
      "onchain_tx_per_month_with_batch": 30,
      "onchain_tx_saved_per_month": 23970,
      "compression_ratio_x": 800,
      "headline": "the spec's target profile: $0.004/call at 800 calls/day compresses to ~1 onchain settlement/day (800x compression, ~23970 onchain tx skipped per month) while the hot path stays signature-math only - sub-cent economics without per-request gas",
      "action": "ship batch-settlement from the TS or Go SDK (Python still in development): advertise a signed per-interaction ceiling in your 402 header, capture actual usage against the escrow, settle in bulk on your schedule, and honor the spec's refund and withdrawal exit ramps",
      "counterparty_note": "no operator credit risk - funds sit in an explicit escrow with signed limits and defined buyer refund semantics; your risk is escrow bookkeeping discipline, not someone else's balance sheet",
      "scheme_map_note": "batch = your escrow + vouchers + bulk settlement (trust-minimized, no operator); clearing = offchain operator holds pre-funded buyer deposits and nets closes (operator credit risk); upto = one capped signature, individual settlement",
      "news_context": {
        "source": "x402.org/x402-batch-settlement (Cloudflare + Coinbase authors): session escrow, signed cumulative vouchers, signature-math hot path with no chain lookups, amortized bulk onchain redemption, up-to ceilings per interaction; TS and Go SDK support shipped, Python in development",
        "note": "protocol-level announcement and SDK support - verify current SDK release behaviour before going live"
      }
    },
  validate(q) {
    const out = {};
    if (q?.price_per_call_usd === undefined) return { ok: false, error: "price_per_call_usd_required" };
    const p = Number(q.price_per_call_usd);
    if (!Number.isFinite(p)) return { ok: false, error: "price_per_call_usd_not_a_number" };
    if (p <= 0) return { ok: false, error: "price_per_call_usd_must_be_positive" };
    if (p > 10000) return { ok: false, error: "price_per_call_usd_too_high_max_10000" };
    out.price_per_call_usd = p;
    let calls = 200;
    if (q?.calls_per_day !== undefined) {
      const c = Number(q.calls_per_day);
      if (!Number.isFinite(c)) return { ok: false, error: "calls_per_day_not_a_number" };
      if (c < 1 || c > 1000000) return { ok: false, error: "calls_per_day_out_of_range_1_to_1000000" };
      calls = Math.floor(c);
    }
    out.calls_per_day = calls;
    let s = 1;
    if (q?.batch_settlements_per_day !== undefined) {
      const b = Number(q.batch_settlements_per_day);
      if (!Number.isFinite(b)) return { ok: false, error: "batch_settlements_per_day_not_a_number" };
      if (b < 1 || b > 1000) return { ok: false, error: "batch_settlements_per_day_out_of_range_1_to_1000" };
      s = Math.floor(b);
    }
    out.batch_settlements_per_day = s;
    return { ok: true, value: out };
  },
  async run(v) {
    const { price_per_call_usd: price, calls_per_day: calls, batch_settlements_per_day: settles } = v;

    const monthlyVolume = price * calls * 30;
    // Each batch settlement compresses the day's logical payments into one
    // onchain transaction, so the onchain work drops from `calls` tx/day to
    // `settles` tx/day.
    const onchainTxPerMonth = settles * 30;
    const onchainTxSavedPerMonth = calls * 30 - onchainTxPerMonth;
    const compressionRatio = Math.round((calls / settles) * 10) / 10;

    let verdict;
    let headline;
    let action;
    let counterparty_note;

    if (price > 0.5) {
      verdict = "direct_instead";
      headline = `at $${price}/call each per-call payment is worth its own onchain settlement - batch's escrow session, voucher bookkeeping and bulk redemption are machinery you would run to save nothing`;
      action = "keep direct per-payment settlement; revisit batch if you add a micro-priced high-volume tier";
      counterparty_note = "no escrow session to manage - that is the benefit at this price";
    } else if (price <= 0.05 && calls >= 200) {
      verdict = "batch_wins";
      headline = `the spec's target profile: $${price}/call at ${calls} calls/day compresses to ~${settles} onchain settlement${settles === 1 ? "" : "s"}/day (${compressionRatio}x compression, ~${r2(onchainTxSavedPerMonth)} onchain tx skipped per month) while the hot path stays signature-math only - sub-cent economics without per-request gas`;
      action = `ship batch-settlement from the TS or Go SDK (Python still in development): advertise a signed per-interaction ceiling in your 402 header, capture actual usage against the escrow, settle in bulk on your schedule, and honor the spec's refund and withdrawal exit ramps`;
      counterparty_note = "no operator credit risk - funds sit in an explicit escrow with signed limits and defined buyer refund semantics; your risk is escrow bookkeeping discipline, not someone else's balance sheet";
    } else if (price <= 0.05) {
      verdict = "upto_instead";
      headline = `$${price}/call is micro-priced but ${calls} calls/day does not fill a batch: the upto scheme already cuts per-call signing to one capped signature with individual settlement, no escrow session to redeem`;
      action = "ship upto first; move to batch-settlement when volume passes ~200 calls/day";
      counterparty_note = "upto settles each payment on the rail - strictly less machinery than an escrow session";
    } else {
      verdict = calls >= 500 ? "batch_wins" : "upto_instead";
      headline = calls >= 500
        ? `mid-band price $${price}/call but ${calls} calls/day is enough flow to amortize: batch compresses to ~${settles} onchain settlement${settles === 1 ? "" : "s"}/day and keeps the hot path at signature speed`
        : `mid-band price $${price}/call at ${calls} calls/day: volume does not yet amortize an escrow session, upto gives the signing savings with none of the batch bookkeeping`;
      action = calls >= 500
        ? "batch-settlement pays off here; if you would rather not run escrow redemption, the clearing scheme moves that job to an operator at the cost of operator counterparty risk"
        : "ship upto now; re-check batch when daily calls pass ~500";
      counterparty_note = calls >= 500
        ? "escrow is trust-minimized (signed limits, refund exit ramps) - compare against clearing only if you specifically want an operator to hold buyer deposits"
        : "no escrow session at upto - less state, less risk";
    }

    return {
      ok: true,
      result: {
        verdict,
        price_per_call_usd: price,
        calls_per_day: calls,
        batch_settlements_per_day: settles,
        monthly_volume_usd: r2(monthlyVolume),
        onchain_tx_per_month_with_batch: onchainTxPerMonth,
        onchain_tx_saved_per_month: onchainTxSavedPerMonth,
        compression_ratio_x: compressionRatio,
        headline,
        action,
        counterparty_note,
        scheme_map_note:
          "batch = your escrow + vouchers + bulk settlement (trust-minimized, no operator); clearing = offchain operator holds pre-funded buyer deposits and nets closes (operator credit risk); upto = one capped signature, individual settlement",
        news_context: {
          source:
            "x402.org/x402-batch-settlement (Cloudflare + Coinbase authors): session escrow, signed cumulative vouchers, signature-math hot path with no chain lookups, amortized bulk onchain redemption, up-to ceilings per interaction; TS and Go SDK support shipped, Python in development",
          note: "protocol-level announcement and SDK support - verify current SDK release behaviour before going live",
        },
      },
    };
  },
};
