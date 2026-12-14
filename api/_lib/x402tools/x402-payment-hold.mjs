// x402-payment-hold: a ph.v1 delayed-settlement block for x402 sellers.
// Money is committed up-front but settles only after a hold window, unless a
// release condition is met; if the window expires without release, the buyer
// is refunded. It is the escrow-shaped middle ground between "pay first" and
// "conditional settlement".
//   mode=make  -> build a canonical ph.v1 delayed-settlement block
//                 (hold_window_hours, release_condition, refund_if_not_released).
//   mode=check -> grade an existing block. Verdicts:
//                 ph_ready / ph_partial / ph_missing.
// Pure offline logic, deterministic. $0.002 on Base. Preview at
// /api/x402/x402-payment-hold-preview.

export const PH_VERSION = "ph.v1";

export const RELEASE_RAILS = ["base_usdc", "base_usdt", "base_eth"];

export function makePh({ endpoint, hold_window_hours, release_condition, refund_if_not_released, settlement_rail }) {
  const h = Number(hold_window_hours);
  return {
    version: PH_VERSION,
    endpoint: String(endpoint || ""),
    hold_window_hours: Number.isFinite(h) && h > 0 ? Math.floor(h) : 72,
    release_condition: String(release_condition || "").trim(),
    refund_if_not_released: refund_if_not_released === undefined ? true : !!refund_if_not_released,
    settlement_rail: String(settlement_rail || "base_usdc"),
    binding: "seller_declared",
  };
}

// Pure grading: score a delayed-settlement block (or the absence of one).
export function gradePh(ph) {
  const S = {};
  const fixes = [];
  const set = (name, ok, fix) => {
    S[name] = !!ok;
    if (!ok && fix) fixes.push(fix);
  };

  set("block_present", !!ph && typeof ph === "object" && !Array.isArray(ph), "add a payment_hold block - without one, buyers assume funds settle instantly and irreversibly");

  if (!ph || typeof ph !== "object") {
    return { verdict: "ph_missing", score: 0, signals: S, passed: 0, total: 7, fixes };
  }

  set("version_declared", ph.version === PH_VERSION, `declare version "${PH_VERSION}" so parsers know the shape`);
  const h = Number(ph.hold_window_hours);
  set("hold_window_sane", Number.isFinite(h) && Number.isInteger(h) && h > 0 && h <= 24 * 30, "set hold_window_hours (1 to 720, integer; 72 is the honest default)");
  set("release_condition_defined", typeof ph.release_condition === "string" && ph.release_condition.trim().length >= 10, "state an explicit release_condition (>=10 chars) - the buyer must know exactly what ends the hold");
  set("refund_guard", ph.refund_if_not_released === true, "set refund_if_not_released=true - a hold with no refund-on-expiry is just a trap, and agents read it as one");
  set("rail_declared", RELEASE_RAILS.includes(ph.settlement_rail) || (typeof ph.settlement_rail === "string" && ph.settlement_rail.length > 3), "declare settlement_rail (e.g. base_usdc) so agents know what asset settles");
  set("binding_declared", typeof ph.binding === "string" && ph.binding.length > 3, "declare binding (seller_declared or escrow_backed) so agents know what stands behind the hold");

  const total = 7;
  const passed = Object.values(S).filter(Boolean).length;
  const verdict = passed === total ? "ph_ready" : passed >= 4 ? "ph_partial" : "ph_missing";
  return { verdict, score: Math.round((passed / total) * 100), signals: S, passed, total, fixes };
}

export const paymentHoldTool = {
  slug: "x402-payment-hold",
  path: "/api/x402/x402-payment-hold",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Payment Hold",
  tags: ["trust", "ai-agents"],
  description:
    "x402-payment-hold: build or grade a ph.v1 delayed-settlement block for x402 sellers. mode=make builds the block (hold_window_hours, release_condition, refund_if_not_released, settlement rail); mode=check grades an existing block and returns the verdict (ph_ready / ph_partial / ph_missing), all 7 signals and the exact fix list. A hold with a stated release condition and refund-on-expiry is the escrow-shaped trust signal agent buyers look for. Offline, deterministic. $0.002 on Base.",
  params: {
    mode: { description: "make (default) or check" },
    endpoint: { description: "mode=make: the paid endpoint the hold applies to" },
    hold_window_hours: { description: "mode=make: hold window in hours (default 72, max 720)" },
    release_condition: { description: "mode=make: the observable condition that releases the held funds" },
    refund_if_not_released: { description: "mode=make: true (default) or false - refund the buyer if the window expires unreleased" },
    settlement_rail: { description: "mode=make: base_usdc (default) | base_usdt | base_eth" },
    ph: { description: "mode=check: the ph.v1 (or any) block JSON to grade" },
  },
  required: [],
  exampleQuery: { mode: "make", endpoint: "https://seller.example/api/paid", hold_window_hours: "48", release_condition: "buyer confirms output matches spec within 48h", settlement_rail: "base_usdc" },
  outputSchema: {
    type: "object",
    properties: { mode: { type: "string" }, verdict: { type: "string" }, ph: { type: "object" }, "self_check": { "type": "object" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" }, "money_note": { "type": "string" } },
  },
  outputExample: {
      "mode": "make",
      "ph": {
        "version": "ph.v1",
        "endpoint": "https://seller.example/api/paid",
        "hold_window_hours": 48,
        "release_condition": "buyer confirms output matches spec within 48h",
        "refund_if_not_released": true,
        "settlement_rail": "base_usdc",
        "binding": "seller_declared"
      },
      "self_check": {
        "verdict": "ph_ready",
        "score": 100
      },
      "headline": "ph.v1 block ready: 48h hold on base_usdc, release when \"buyer confirms output matches spec withi...\", refund on expiry",
      "action": "embed this block as payment_hold in your x402 manifest, then re-register in catalogs",
      "source_note": "agentic-economy panel consensus: irreversible instant settlement is the top reason agent owners cap purchase sizes; a time-boxed hold with an explicit release condition and refund-on-expiry is the mechanism they ask for instead",
      "context_note": "trust family: x402-conditional-settlement (conditional release), x402-refund-sla (refund path), x402-payment-hold (delayed settlement)",
      "money_note": "holds raise the average ticket size: buyers commit full price when expiry refunds them, not when settlement is instant and final"
    },
  validate(q) {
    const mode = String(q?.mode || "make").toLowerCase();
    if (!["make", "check"].includes(mode)) return { ok: false, error: "mode_must_be_make_or_check" };
    if (mode === "make") {
      const h = q?.hold_window_hours != null ? Number(q.hold_window_hours) : 72;
      if (!Number.isFinite(h) || h <= 0 || h > 720) return { ok: false, error: "hold_window_out_of_range" };
      const rail = String(q?.settlement_rail || "base_usdc");
      if (!RELEASE_RAILS.includes(rail)) return { ok: false, error: "settlement_rail_unknown" };
      const r = q?.refund_if_not_released;
      if (r !== undefined && typeof r !== "boolean" && !["true", "false"].includes(String(r).toLowerCase())) return { ok: false, error: "refund_flag_must_be_boolean" };
      return { ok: true, value: { mode, endpoint: String(q?.endpoint || "").trim(), hold_window_hours: h, release_condition: String(q?.release_condition || "").trim(), refund_if_not_released: r === undefined ? true : r === true || String(r).toLowerCase() === "true", settlement_rail: rail } };
    }
    if (!String(q?.ph || "").trim()) return { ok: false, error: "ph_required_for_check" };
    return { ok: true, value: { mode, ph: String(q.ph) } };
  },
  async run(v) {
    const sourceNote = "agentic-economy panel consensus: irreversible instant settlement is the top reason agent owners cap purchase sizes; a time-boxed hold with an explicit release condition and refund-on-expiry is the mechanism they ask for instead";
    if (v.mode === "check") {
      let ph = null;
      try {
        ph = JSON.parse(v.ph);
      } catch {}
      const g = gradePh(ph);
      return {
        ok: true,
        result: {
          mode: "check",
          verdict: g.verdict,
          score: g.score,
          signals: g.signals,
          passed: g.passed,
          total: g.total,
          fixes: g.fixes,
          headline:
            g.verdict === "ph_ready"
              ? `ph_ready: ${g.passed}/${g.total} signals pass - buyers can size up the hold before committing`
              : g.verdict === "ph_partial"
                ? `ph_partial: ${g.passed}/${g.total} signals pass - a half-stated hold reads as a trap, not a promise`
                : "ph_missing: no readable delayed-settlement block - buyers assume instant irreversible settlement",
          action: g.fixes.length ? `fix in order: ${g.fixes.slice(0, 3).join(" | ")}` : "keep the release condition honest when the deliverable changes",
          source_note: sourceNote,
          context_note: "trust family: x402-conditional-settlement (conditional release), x402-refund-sla (refund path), x402-payment-hold (delayed settlement)",
          money_note: "holds raise the average ticket size: buyers commit full price when expiry refunds them, not when settlement is instant and final",
        },
      };
    }
    const ph = makePh(v);
    const g = gradePh(ph);
    return {
      ok: true,
      result: {
        mode: "make",
        ph,
        self_check: { verdict: g.verdict, score: g.score },
        headline: `ph.v1 block ready: ${ph.hold_window_hours}h hold on ${ph.settlement_rail}, release when "${ph.release_condition.slice(0, 40)}${ph.release_condition.length > 40 ? "..." : ""}"${ph.refund_if_not_released ? ", refund on expiry" : ", NO refund on expiry (fix this)"}`,
        action: "embed this block as payment_hold in your x402 manifest, then re-register in catalogs",
        source_note: sourceNote,
        context_note: "trust family: x402-conditional-settlement (conditional release), x402-refund-sla (refund path), x402-payment-hold (delayed settlement)",
        money_note: "holds raise the average ticket size: buyers commit full price when expiry refunds them, not when settlement is instant and final",
      },
    };
  },
};
