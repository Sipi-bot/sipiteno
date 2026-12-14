// x402-mpp-fit: is a paid API ready to be discovered by MPP-family catalogs
// (MPPScan, mpp.dev services)? Grades the seller's discovery surface into one
// verdict with the exact fix list, from the real registration gates observed
// on MPPScan (mppscan.com/discovery/spec, December 2026): the openapi must
// carry x-payment-info with the canonical offers[] shape (intent, method,
// amount, currency), the 402 response must carry a WWW-Authenticate header
// preserved through proxies, and the probe must reach the 402 challenge before
// request validation rejects the call. The known rail gap: MPPScan's probe
// wants an MPP entry in the 402 challenge, so an x402-on-Base seller passes
// discovery shape but still reads as undiscoverable there until a Tempo/MPP
// rail exists; mpp.dev services directory is the open lane for x402-only
// sellers. This tool prices readiness from the seller's own answers: price,
// rail, and whether the offers shape and WWW-Authenticate are in place.
// Verdicts: mpp_ready, fix_offers_shape, add_www_auth, x402_only_rail_gap.
// Offline rules, nothing stored. Send price_amount_usd, rail, offers_shape.
// $0.002 on Base. Preview at /api/x402/x402-mpp-fit-preview.

export const mppFitTool = {
  slug: "x402-mpp-fit",
  path: "/api/x402/x402-mpp-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno MPP Fit",
  tags: ["apis", "payment-schemes", "ai-agents"],
  description:
    "x402-mpp-fit: is your paid API ready for MPP-family catalogs (MPPScan, mpp.dev)? Grades x-payment-info offers shape, WWW-Authenticate on 402, and rail fit (x402 Base vs MPP Tempo) into one verdict with the exact fix list. Send price_amount_usd, rail, offers_shape. $0.002 on Base.",
  params: {
    price_amount_usd: { description: "your per-call price in USD, e.g. 0.004" },
    rail: { description: "settlement rail: x402, mpp-tempo, or both" },
    offers_shape: { description: "yes if openapi x-payment-info carries the offers[] canonical shape, else no" },
    www_auth: { description: "yes if the 402 carries WWW-Authenticate through proxies, default no" },
    free_preview: { description: "yes if a free preview route exists, default no" },
  },
  required: ["price_amount_usd", "rail", "offers_shape"],
  exampleQuery: { price_amount_usd: "0.004", rail: "x402", offers_shape: "yes" },
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string" }, fixes: { type: "array" }, "price_amount_usd": { "type": "number" }, "rail": { "type": "string" }, "offers_shape": { "type": "boolean" }, "www_auth": { "type": "boolean" }, "fix_count": { "type": "number" }, "headline": { "type": "string" }, "action": { "type": "string" }, "spec_note": { "type": "string" }, "context_note": { "type": "string" } },
  },
  outputExample: {
      "verdict": "add_www_auth",
      "price_amount_usd": 0.004,
      "rail": "x402",
      "offers_shape": true,
      "www_auth": false,
      "fixes": [
        "serve WWW-Authenticate on every 402 response and keep the header through proxies and CDNs",
        "check the raw header with curl -D on the deployed URL, not localhost (proxy layers strip headers)",
        "add a free preview route (200, truncated output, would_charge flag): catalogs score free previews above plain example calls"
      ],
      "fix_count": 3,
      "headline": "one header away: the 402 challenge exists but WWW-Authenticate is missing, and MPP-family probes treat the header as the discovery signal",
      "action": "add the header in your payment middleware (both the challenge site and any 402 error path), deploy, curl-verify, then register",
      "spec_note": "gates observed on mppscan.com/discovery/spec (December 2026): offers[] canonical shape in x-payment-info, WWW-Authenticate preserved through proxies, probe reaches the 402 challenge before request validation",
      "context_note": "pair with x402-mpp-migration-audit for scripted full-registry shape checks, and with x402-refund-buffer-fit once you settle MPP payments in batches"
    },
  validate(q) {
    const out = {};
    if (q?.price_amount_usd === undefined) return { ok: false, error: "price_amount_usd_required" };
    const p = Number(q.price_amount_usd);
    if (!Number.isFinite(p)) return { ok: false, error: "price_amount_usd_not_a_number" };
    if (p <= 0) return { ok: false, error: "price_amount_usd_must_be_positive" };
    if (p > 1000) return { ok: false, error: "price_amount_usd_too_high_max_1000" };
    out.price_amount_usd = p;
    const rail = String(q?.rail || "").toLowerCase();
    if (!["x402", "mpp-tempo", "both"].includes(rail)) return { ok: false, error: "rail_must_be_x402_mpp_tempo_or_both" };
    out.rail = rail;
    const shape = String(q?.offers_shape || "").toLowerCase();
    if (!["yes", "no"].includes(shape)) return { ok: false, error: "offers_shape_must_be_yes_or_no" };
    out.offers_shape = shape === "yes";
    let www = "no";
    if (q?.www_auth !== undefined) {
      www = String(q.www_auth).toLowerCase();
      if (!["yes", "no"].includes(www)) return { ok: false, error: "www_auth_must_be_yes_or_no" };
    }
    out.www_auth = www === "yes";
    let preview = "no";
    if (q?.free_preview !== undefined) {
      preview = String(q.free_preview).toLowerCase();
      if (!["yes", "no"].includes(preview)) return { ok: false, error: "free_preview_must_be_yes_or_no" };
    }
    out.free_preview = preview === "yes";
    return { ok: true, value: out };
  },
  async run(v) {
    const { price_amount_usd: price, rail, offers_shape: shape, www_auth: www, free_preview: preview } = v;

    const fixes = [];
    let verdict;

    if (!shape) {
      verdict = "fix_offers_shape";
      fixes.push("rewrite x-payment-info to the canonical offers[] shape: one offer object per protocol with intent, method, amount, currency");
      fixes.push("mirror the shape on every paid path, not just new ones (older paths shipped before the extension are the usual gap)");
    }
    if (!www && shape) {
      verdict = "add_www_auth";
      fixes.push("serve WWW-Authenticate on every 402 response and keep the header through proxies and CDNs");
      fixes.push("check the raw header with curl -D on the deployed URL, not localhost (proxy layers strip headers)");
    }
    if (shape && www && rail === "x402") {
      verdict = "x402_only_rail_gap";
      fixes.push("discovery shape is clean, but MPPScan's probe wants an MPP entry inside the 402 challenge, which only a Tempo/MPP rail provides");
      fixes.push("list in the mpp.dev services directory first: its intake accepts x402 sellers, and build the Tempo rail only if that lane brings traffic");
    }
    if (shape && www && rail !== "x402") {
      verdict = "mpp_ready";
      if (rail === "mpp-tempo") fixes.push("you already settle on Tempo: run MPPScan's register flow once per origin and keep the realm aligned with the public origin");
      if (rail === "both") fixes.push("declare both protocols in protocols[] so agents pick the rail they already hold funds on");
    }
    if (!preview) fixes.push("add a free preview route (200, truncated output, would_charge flag): catalogs score free previews above plain example calls");
    if (price > 0.05 && verdict !== "fix_offers_shape") fixes.push("price above $0.05 misses nohumans' 48h free-buyer window (quotes <= $0.05 on Base qualify)");

    const headline =
      verdict === "mpp_ready"
        ? `ready: discovery shape, 402 challenge header, and the ${rail} rail all line up - register and let probes verify`
        : verdict === "x402_only_rail_gap"
          ? `discovery is clean but the rail is x402-only: MPPScan stays closed until a Tempo rail exists, mpp.dev is your open MPP-family lane today`
          : verdict === "add_www_auth"
            ? `one header away: the 402 challenge exists but WWW-Authenticate is missing, and MPP-family probes treat the header as the discovery signal`
            : `blocked at discovery: without the canonical offers[] shape, catalogs cannot parse what you sell at all`;

    const action =
      verdict === "mpp_ready"
        ? `register at the MPP-family directory, then re-run this check after any spec change; a passing probe streak flips the listing verified`
        : verdict === "x402_only_rail_gap"
          ? `submit to mpp.dev services now (cost: minutes, no rail work), park the Tempo rail decision until the directory shows real agent traffic`
          : verdict === "add_www_auth"
            ? `add the header in your payment middleware (both the challenge site and any 402 error path), deploy, curl-verify, then register`
            : `regenerate x-payment-info across every paid path in one scripted pass, deploy, then re-run this check before any registration attempt`;

    return {
      ok: true,
      result: {
        verdict,
        price_amount_usd: price,
        rail,
        offers_shape: shape,
        www_auth: www,
        fixes,
        fix_count: fixes.length,
        headline,
        action,
        spec_note:
          "gates observed on mppscan.com/discovery/spec (December 2026): offers[] canonical shape in x-payment-info, WWW-Authenticate preserved through proxies, probe reaches the 402 challenge before request validation",
        context_note:
          "pair with x402-mpp-migration-audit for scripted full-registry shape checks, and with x402-refund-buffer-fit once you settle MPP payments in batches",
      },
    };
  },
};
