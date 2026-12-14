// x402-upto-fit: tells an x402 API seller whether the new "upto" payment
// scheme beats per-call pricing for their metered API. On 3 Dec 2026 the
// x402 repository merged an EIP-3009 path for the EVM upto scheme (pull
// request 3867, not yet in a tagged release): the buyer signs ONCE for a
// maximum in USDC, the provider is paid the metered amount and the rest is
// refunded. That changes the buyer's worst case (floating commitment at the
// cap) and the seller's ops (a refund path per call). Related on the same
// news cycle: SDK 2.33.0 (1 Dec) shipped multi-payee splits for Solana, and
// the SDKs keep multiplying rails while HIVE402's verified-payable count
// fell 31,753 in one week - proof, not multiplication, is what pays. This
// tool takes your quoted cap, your expected metered mean and your monthly
// call volume, and returns one of three verdicts (keep_per_call,
// margin_thin, upto_wins) with the exposure and refund math. Offline
// arithmetic, nothing stored. Send price_max_usd=. $0.002 on Base.
// Preview at /api/x402/x402-upto-fit-preview.

const r2 = (x) => Math.round(x * 100) / 100;

export const uptoFitTool = {
  slug: "x402-upto-fit",
  path: "/api/x402/x402-upto-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Upto Fit",
  tags: ["apis", "payment-schemes", "ai-agents"],
  description:
    "Per-call vs upto scheme fit for metered x402 APIs: the EVM upto path (EIP-3009, PR 3867) merged 3 Dec 2026 lets a buyer sign once for a maximum and get the metered amount charged, the rest refunded. Decide before you ship it: send price_max_usd, expected_usd and calls_per_month, get one verdict (keep_per_call / margin_thin / upto_wins) with buyer exposure, monthly spend per scheme and signatures saved. $0.002 on Base. Preview at /api/x402/x402-upto-fit-preview.",
  params: {
    price_max_usd: { description: "your quoted maximum per call in USD, e.g. 0.10" },
    expected_usd: { description: "expected metered amount per call, default 30% of the cap" },
    calls_per_month: { description: "expected calls per month, default 1000" },
  },
  required: ["price_max_usd"],
  exampleQuery: { price_max_usd: "0.10", expected_usd: "0.03" },
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string" }, price_max_usd: { type: "number" }, "expected_usd": { "type": "number" }, "calls_per_month": { "type": "number" }, "metered_ratio": { "type": "number" }, "worst_case_buyer_exposure_usd": { "type": "number" }, "monthly_worst_per_call_usd": { "type": "number" }, "monthly_expected_upto_usd": { "type": "number" }, "signatures_saved_per_month": { "type": "number" }, "refund_tail_pct": { "type": "number" }, "headline": { "type": "string" }, "action": { "type": "string" }, "money_note": { "type": "string" }, "news_context": { "type": "object" } },
  },
  outputExample: {
      "verdict": "upto_wins",
      "price_max_usd": 0.1,
      "expected_usd": 0.03,
      "calls_per_month": 1000,
      "metered_ratio": 0.3,
      "worst_case_buyer_exposure_usd": 0.1,
      "monthly_worst_per_call_usd": 100,
      "monthly_expected_upto_usd": 30,
      "signatures_saved_per_month": 999,
      "refund_tail_pct": 70,
      "headline": "mean is only 30% of your cap - upto saves buyers 999 signatures a month and cuts worst-case floating exposure from $100 (per-call commits) to $0.1 (one signature)",
      "action": "implement the upto path when SDK support ships: cap $0.1, expected $0.03, refund the 70% tail - and publish both schemes so buyers can choose",
      "money_note": "upto shifts risk, it does not create revenue: the buyer's cap is your income ceiling, so set the cap at the true worst case, not at a marketing-friendly round number",
      "news_context": {
        "source": "x402 PR 3867 (EIP-3009 upto path, merged 3 Dec 2026, not yet tagged); SDK 2.33.0 Solana multi-payee splits 1 Dec 2026; HIVE402 verified-payable fell 31,753 in the week to 12 Dec 2026",
        "upto_status": "merged, awaiting SDK release",
        "note": "verify the shipped SDK behaviour before going live; this tool prices the design, not the release"
      }
    },
  validate(q) {
    const out = {};
    if (q?.price_max_usd === undefined) return { ok: false, error: "price_max_usd_required" };
    const max = Number(q.price_max_usd);
    if (!Number.isFinite(max)) return { ok: false, error: "price_max_usd_not_a_number" };
    if (max <= 0) return { ok: false, error: "price_max_usd_must_be_positive" };
    if (max > 10000) return { ok: false, error: "price_max_usd_too_high_max_10000" };
    out.price_max_usd = max;
    let expected = 0.3 * max;
    if (q?.expected_usd !== undefined) {
      const e = Number(q.expected_usd);
      if (!Number.isFinite(e)) return { ok: false, error: "expected_usd_not_a_number" };
      if (e <= 0) return { ok: false, error: "expected_usd_must_be_positive" };
      if (e > max) return { ok: false, error: "expected_usd_cannot_exceed_price_max_usd" };
      expected = e;
    }
    out.expected_usd = expected;
    let calls = 1000;
    if (q?.calls_per_month !== undefined) {
      const c = Number(q.calls_per_month);
      if (!Number.isFinite(c)) return { ok: false, error: "calls_per_month_not_a_number" };
      if (c < 1 || c > 1000000) return { ok: false, error: "calls_per_month_out_of_range_1_to_1000000" };
      calls = Math.floor(c);
    }
    out.calls_per_month = calls;
    return { ok: true, value: out };
  },
  async run(v) {
    const max = Number(v.price_max_usd);
    const expected = v.expected_usd !== undefined && v.expected_usd !== "" ? Number(v.expected_usd) : 0.3 * max;
    const calls = v.calls_per_month !== undefined && v.calls_per_month !== "" ? Math.floor(Number(v.calls_per_month)) : 1000;

    const ratio = expected / max;
    const worstPerCallMonth = max * calls;
    const expectedUptoMonth = expected * calls;
    const signaturesSaved = calls - 1;
    const refundSharePct = r2((1 - ratio) * 1000) / 10;

    let verdict;
    let headline;
    let action;

    if (ratio >= 0.9) {
      verdict = "keep_per_call";
      headline = `metered mean is ${r2(ratio * 100)}% of your cap - upto would refund ${refundSharePct}% per call, not worth a refund path`;
      action = "keep per-call pricing; revisit upto only if the metered variance widens";
    } else if (ratio >= 0.6) {
      verdict = "margin_thin";
      headline = `upto works but the refund tail is thin: mean ${r2(ratio * 100)}% of cap means ${refundSharePct}% refunded per call for ${signaturesSaved} signatures saved a month`;
      action = "ship upto only if agents complain about signing every call; per-call is simpler ops until then";
    } else {
      verdict = "upto_wins";
      headline = `mean is only ${r2(ratio * 100)}% of your cap - upto saves buyers ${signaturesSaved} signatures a month and cuts worst-case floating exposure from $${r2(worstPerCallMonth)} (per-call commits) to $${r2(max)} (one signature)`;
      action = `implement the upto path when SDK support ships: cap $${r2(max)}, expected $${r2(expected)}, refund the ${refundSharePct}% tail - and publish both schemes so buyers can choose`;
    }

    return {
      ok: true,
      result: {
        verdict,
        price_max_usd: max,
        expected_usd: expected,
        calls_per_month: calls,
        metered_ratio: r2(ratio * 100) / 100,
        worst_case_buyer_exposure_usd: r2(max),
        monthly_worst_per_call_usd: r2(worstPerCallMonth),
        monthly_expected_upto_usd: r2(expectedUptoMonth),
        signatures_saved_per_month: signaturesSaved,
        refund_tail_pct: refundSharePct,
        headline,
        action,
        money_note:
          "upto shifts risk, it does not create revenue: the buyer's cap is your income ceiling, so set the cap at the true worst case, not at a marketing-friendly round number",
        news_context: {
          source:
            "x402 PR 3867 (EIP-3009 upto path, merged 3 Dec 2026, not yet tagged); SDK 2.33.0 Solana multi-payee splits 1 Dec 2026; HIVE402 verified-payable fell 31,753 in the week to 12 Dec 2026",
          upto_status: "merged, awaiting SDK release",
          note: "verify the shipped SDK behaviour before going live; this tool prices the design, not the release",
        },
      },
    };
  },
};
