// x402-metered-session: machine-readable metered-session config for x402
// sellers, grounded in the Tempo MPP "sessions" concept - open a session once,
// meter usage continuously, settle once at close instead of paying per call.
// A seller who publishes a canonical ms.v1 session block lets agents run
// long jobs over one open session instead of a pay-per-call loop.
//   mode=make  -> build a canonical ms.v1 metered session block (unit, price,
//                 granularity, settle threshold, cap, expiry, close terms).
//   mode=check -> grade an existing block: is it complete, agent-readable,
//                 unambiguous? Verdicts: ms_ready / ms_partial / ms_missing.
// Pure offline logic, deterministic. $0.002 on Base. Preview at
// /api/x402/x402-metered-session-preview.

export const MS_VERSION = "ms.v1";

export function makeMs({ service, unit_name, unit_price_usdc, meter_granularity, settle_threshold_usdc, max_session_usdc, expiry_hours, close_terms, contact }) {
  const gran = ["per_request", "per_token", "per_second"].includes(meter_granularity)
    ? meter_granularity
    : "per_request";
  const terms = ["settle_on_close", "settle_on_expiry"].includes(close_terms)
    ? close_terms
    : "settle_on_close";
  const threshold = Math.round(Number(settle_threshold_usdc));
  return {
    version: MS_VERSION,
    service: String(service || ""),
    unit_name: String(unit_name || "request"),
    unit_price_usdc: Number(unit_price_usdc) > 0 ? Number(unit_price_usdc) : 0.002,
    meter_granularity: gran,
    settle_threshold_usdc: Number.isFinite(threshold) && threshold >= 1 && threshold <= 10000 ? threshold : 100,
    max_session_usdc: Number(max_session_usdc) > 0 ? Number(max_session_usdc) : 10,
    expiry_hours: Number(expiry_hours) > 0 && Number(expiry_hours) <= 720 ? Number(expiry_hours) : 24,
    close_terms: terms,
    contact: String(contact || ""),
    binding: "seller_declared",
  };
}

// Pure grading: score a metered-session block (or the absence of one).
export function gradeMs(ms) {
  const S = {};
  const fixes = [];
  const set = (name, ok, fix) => {
    S[name] = !!ok;
    if (!ok && fix) fixes.push(fix);
  };

  set("present", !!ms && typeof ms === "object", "add a metered_session block to your manifest - without one, agents must loop pay-per-call for long jobs");

  if (!ms || typeof ms !== "object") {
    return { verdict: "ms_missing", score: 0, signals: S, passed: 0, total: 7, fixes };
  }

  set("version", ms.version === MS_VERSION, `declare version "${MS_VERSION}" so parsers know the shape`);
  const p = Number(ms.unit_price_usdc);
  set("unit_price_positive", Number.isFinite(p) && p > 0, "set unit_price_usdc to a positive number - a session with no unit price cannot be metered");
  set("meter_granularity_valid", ["per_request", "per_token", "per_second"].includes(ms.meter_granularity), "declare meter_granularity as per_request, per_token or per_second");
  const t = Number(ms.settle_threshold_usdc);
  set("settle_threshold_sane", Number.isInteger(t) && t >= 1 && t <= 10000, "set settle_threshold_usdc as an integer 1..10000 cents-like value - it is the accrual point where pending metering settles");
  set("session_cap_present", Number(ms.max_session_usdc) > 0, "set max_session_usdc so agents know the worst-case spend before they open a session");
  set("close_terms_declared", ["settle_on_close", "settle_on_expiry"].includes(ms.close_terms), "declare close_terms as settle_on_close or settle_on_expiry so agents know when settlement fires");

  const total = 7;
  const passed = Object.values(S).filter(Boolean).length;
  const verdict = passed === total ? "ms_ready" : passed >= 4 ? "ms_partial" : "ms_missing";
  return { verdict, score: Math.round((passed / total) * 100), signals: S, passed, total, fixes };
}

export const meteredSessionTool = {
  slug: "x402-metered-session",
  path: "/api/x402/x402-metered-session",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Metered Session",
  tags: ["payments", "ai-agents"],
  description:
    "x402-metered-session: metered-session config for x402 sellers on the Tempo MPP sessions model - open once, meter continuously, settle at close. mode=make builds a canonical ms.v1 block (unit, price, granularity, settle threshold, cap, expiry, close terms); mode=check grades a block (ms_ready / ms_partial / ms_missing) with signals and fixes. Long agent jobs need one session, not a pay-per-call loop. Offline, deterministic. $0.002 on Base.",
  params: {
    mode: { description: "make (default) or check" },
    service: { description: "mode=make: your service name or endpoint" },
    unit_name: { description: "mode=make: what one unit is (request, token, second)" },
    unit_price_usdc: { description: "mode=make: price per unit in USDC" },
    meter_granularity: { description: "mode=make: per_request | per_token | per_second" },
    settle_threshold_usdc: { description: "mode=make: accrual point that triggers settlement, integer 1..10000" },
    max_session_usdc: { description: "mode=make: hard cap per session in USDC" },
    expiry_hours: { description: "mode=make: session expiry in hours (1..720)" },
    close_terms: { description: "mode=make: settle_on_close | settle_on_expiry" },
    contact: { description: "mode=make: contact email for session disputes" },
    ms: { description: "mode=check: the ms.v1 (or any) session block JSON to grade" },
  },
  required: [],
  exampleQuery: { mode: "make", service: "https://sipiteno.com/api/x402/x402-manifest-diff", unit_name: "request", unit_price_usdc: "0.002", meter_granularity: "per_request", settle_threshold_usdc: "100", max_session_usdc: "10", expiry_hours: "24", close_terms: "settle_on_close", contact: "sales@sipiteno.com" },
  outputSchema: {
    type: "object",
    properties: { mode: { type: "string" }, verdict: { type: "string" }, ms: { type: "object" }, "self_check": { "type": "object" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" }, "money_note": { "type": "string" } },
  },
  outputExample: {
      "mode": "make",
      "ms": {
        "version": "ms.v1",
        "service": "https://sipiteno.com/api/x402/x402-manifest-diff",
        "unit_name": "request",
        "unit_price_usdc": 0.002,
        "meter_granularity": "per_request",
        "settle_threshold_usdc": 100,
        "max_session_usdc": 10,
        "expiry_hours": 24,
        "close_terms": "settle_on_close",
        "contact": "sales@sipiteno.com",
        "binding": "seller_declared"
      },
      "self_check": {
        "verdict": "ms_ready",
        "score": 100
      },
      "headline": "ms.v1 block ready: 0.002 USDC/request per_request, settle at 100, cap 10 USDC, 24h expiry, settle_on_close",
      "action": "embed this block as metered_session in your x402 manifest, then re-register in catalogs",
      "source_note": "grounded in the Tempo MPP sessions concept: a metered session opens once, meters usage continuously, and settles once at close - the pattern that lets agents run long jobs without a pay-per-call loop",
      "context_note": "session family: x402-metered-session (open-meter-settle), x402-payment-hold (preauthorized cap), x402-refund-sla (refund path)",
      "money_note": "a capped, metered session converts long-run agent jobs; per-call loops bleed agents into leaving"
    },
  validate(q) {
    const mode = String(q?.mode || "make").toLowerCase();
    if (!["make", "check"].includes(mode)) return { ok: false, error: "mode_must_be_make_or_check" };
    if (mode === "make") {
      const t = q?.settle_threshold_usdc != null ? Number(q.settle_threshold_usdc) : 100;
      if (!Number.isInteger(t) || t < 1 || t > 10000) return { ok: false, error: "settle_threshold_out_of_range" };
      const e = q?.expiry_hours != null ? Number(q.expiry_hours) : 24;
      if (!Number.isFinite(e) || e <= 0 || e > 720) return { ok: false, error: "expiry_out_of_range" };
      const gran = String(q?.meter_granularity || "per_request").trim();
      if (!["per_request", "per_token", "per_second"].includes(gran)) return { ok: false, error: "granularity_invalid" };
      const terms = String(q?.close_terms || "settle_on_close").trim();
      if (!["settle_on_close", "settle_on_expiry"].includes(terms)) return { ok: false, error: "close_terms_invalid" };
      const p = Number(q?.unit_price_usdc);
      if (q?.unit_price_usdc != null && (!Number.isFinite(p) || p <= 0)) return { ok: false, error: "unit_price_must_be_positive" };
      return { ok: true, value: { mode, service: String(q?.service || "").trim(), unit_name: String(q?.unit_name || "").trim(), unit_price_usdc: q?.unit_price_usdc != null ? p : undefined, meter_granularity: gran, settle_threshold_usdc: t, max_session_usdc: String(q?.max_session_usdc || "").trim(), expiry_hours: e, close_terms: terms, contact: String(q?.contact || "").trim() } };
    }
    if (!String(q?.ms || "").trim()) return { ok: false, error: "ms_required_for_check" };
    return { ok: true, value: { mode, ms: String(q.ms) } };
  },
  async run(v) {
    const sourceNote = "grounded in the Tempo MPP sessions concept: a metered session opens once, meters usage continuously, and settles once at close - the pattern that lets agents run long jobs without a pay-per-call loop";
    if (v.mode === "check") {
      let ms = null;
      try {
        ms = JSON.parse(v.ms);
      } catch {}
      const g = gradeMs(ms);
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
            g.verdict === "ms_ready"
              ? `ms_ready: ${g.passed}/${g.total} session signals pass - agents can open, meter and settle against your service`
              : g.verdict === "ms_partial"
                ? `ms_partial: ${g.passed}/${g.total} signals pass - agents will fall back to pay-per-call`
                : g.verdict === "ms_missing"
                  ? "ms_missing: no readable session block - agents cannot meter against you at all"
                  : "ms_missing: block unreadable",
          action: g.fixes.length ? `fix in order: ${g.fixes.slice(0, 3).join(" | ")}` : "keep it current when unit price or close terms change",
          source_note: sourceNote,
          context_note: "session family: x402-metered-session (open-meter-settle), x402-payment-hold (preauthorized cap), x402-refund-sla (refund path)",
          money_note: "a capped, metered session converts long-run agent jobs; per-call loops bleed agents into leaving",
        },
      };
    }
    const ms = makeMs(v);
    const g = gradeMs(ms);
    return {
      ok: true,
      result: {
        mode: "make",
        ms,
        self_check: { verdict: g.verdict, score: g.score },
        headline: `ms.v1 block ready: ${ms.unit_price_usdc} USDC/${ms.unit_name} ${ms.meter_granularity}, settle at ${ms.settle_threshold_usdc}, cap ${ms.max_session_usdc} USDC, ${ms.expiry_hours}h expiry, ${ms.close_terms}`,
        action: "embed this block as metered_session in your x402 manifest, then re-register in catalogs",
        source_note: sourceNote,
        context_note: "session family: x402-metered-session (open-meter-settle), x402-payment-hold (preauthorized cap), x402-refund-sla (refund path)",
        money_note: "a capped, metered session converts long-run agent jobs; per-call loops bleed agents into leaving",
      },
    };
  },
};
