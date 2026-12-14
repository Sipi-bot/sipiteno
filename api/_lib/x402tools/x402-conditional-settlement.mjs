// x402-conditional-settlement: a cs.v1 "pay only when Y" block for x402
// sellers and buyers. Agents hesitate at up-front settlement when the result
// is unverified; a conditional-settlement spec states the trigger condition,
// the max at risk, how the condition is verified and what happens on fail -
// so the agent can commit without trusting blindly.
//   mode=make  -> build a canonical cs.v1 conditional-settlement spec.
//   mode=check -> grade an existing spec. Verdicts:
//                 cs_ready / cs_partial / cs_missing.
// Pure offline logic, deterministic. $0.002 on Base. Preview at
// /api/x402/x402-conditional-settlement-preview.

export const CS_VERSION = "cs.v1";

export const VERIFY_METHODS = ["response_hash_match", "oracle_confirm", "buyer_confirm", "second_endpoint_probe"];
export const ON_FAIL_ACTIONS = ["auto_refund", "release_anyway", "escalate_to_seller"];

export function makeCs({ endpoint, trigger_condition, max_amount, verify_method, on_fail, expires_hours }) {
  return {
    version: CS_VERSION,
    endpoint: String(endpoint || ""),
    trigger_condition: String(trigger_condition || "").trim(),
    max_amount: Number.isFinite(Number(max_amount)) && Number(max_amount) > 0 ? Math.floor(Number(max_amount)) : 0,
    verify_method: String(verify_method || "response_hash_match"),
    on_fail: String(on_fail || "auto_refund"),
    expires_hours: Number.isFinite(Number(expires_hours)) && Number(expires_hours) > 0 ? Math.floor(Number(expires_hours)) : 24,
    binding: "seller_declared",
  };
}

// Pure grading: score a conditional-settlement spec (or the absence of one).
export function gradeCs(cs) {
  const S = {};
  const fixes = [];
  const set = (name, ok, fix) => {
    S[name] = !!ok;
    if (!ok && fix) fixes.push(fix);
  };

  set("block_present", !!cs && typeof cs === "object" && !Array.isArray(cs), "add a conditional_settlement block - without one, agents either overpay on trust or refuse to buy");

  if (!cs || typeof cs !== "object") {
    return { verdict: "cs_missing", score: 0, signals: S, passed: 0, total: 7, fixes };
  }

  set("version_declared", cs.version === CS_VERSION, `declare version "${CS_VERSION}" so parsers know the shape`);
  set("trigger_defined", typeof cs.trigger_condition === "string" && cs.trigger_condition.trim().length >= 10, "state a specific trigger_condition (>=10 chars) - 'good response' is not a condition, 'HTTP 200 and result.items.length >= 3' is");
  const m = Number(cs.max_amount);
  set("max_amount_sane", Number.isInteger(m) && m > 0, "set max_amount in atomic units (integer > 0) - the cap is what makes the agent's risk calculable");
  set("verify_method_known", VERIFY_METHODS.includes(cs.verify_method), `use a known verify_method: ${VERIFY_METHODS.join(", ")}`);
  set("on_fail_known", ON_FAIL_ACTIONS.includes(cs.on_fail), `use a known on_fail action: ${ON_FAIL_ACTIONS.join(", ")}`);
  set("binding_declared", typeof cs.binding === "string" && cs.binding.length > 3, "declare binding (seller_declared or escrow_backed) so agents know what stands behind the trigger");

  const total = 7;
  const passed = Object.values(S).filter(Boolean).length;
  const verdict = passed === total ? "cs_ready" : passed >= 4 ? "cs_partial" : "cs_missing";
  return { verdict, score: Math.round((passed / total) * 100), signals: S, passed, total, fixes };
}

export const conditionalSettlementTool = {
  slug: "x402-conditional-settlement",
  path: "/api/x402/x402-conditional-settlement",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Conditional Settlement",
  tags: ["trust", "ai-agents"],
  description:
    "x402-conditional-settlement: build or grade a cs.v1 'pay only when Y' spec for x402 endpoints. mode=make builds the block (trigger condition, max_amount cap, verify_method, on_fail action, expiry); mode=check grades an existing spec and returns the verdict (cs_ready / cs_partial / cs_missing), all 7 signals and the exact fix list. Conditional settlement removes the blind-trust objection that keeps agent purchases small. Offline, deterministic. $0.002 on Base.",
  params: {
    mode: { description: "make (default) or check" },
    endpoint: { description: "mode=make: the paid endpoint the condition applies to" },
    trigger_condition: { description: "mode=make: the observable condition that releases payment" },
    max_amount: { description: "mode=make: max at risk, atomic units (integer)" },
    verify_method: { description: "mode=make: response_hash_match | oracle_confirm | buyer_confirm | second_endpoint_probe" },
    on_fail: { description: "mode=make: auto_refund | release_anyway | escalate_to_seller" },
    cs: { description: "mode=check: the cs.v1 (or any) spec JSON to grade" },
  },
  required: [],
  exampleQuery: { mode: "make", endpoint: "https://seller.example/api/paid", trigger_condition: "HTTP 200 and result.items.length >= 3", max_amount: "5000", verify_method: "response_hash_match", on_fail: "auto_refund" },
  outputSchema: {
    type: "object",
    properties: { mode: { type: "string" }, verdict: { type: "string" }, cs: { type: "object" }, "self_check": { "type": "object" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" }, "money_note": { "type": "string" } },
  },
  outputExample: {
      "mode": "make",
      "cs": {
        "version": "cs.v1",
        "endpoint": "https://seller.example/api/paid",
        "trigger_condition": "HTTP 200 and result.items.length >= 3",
        "max_amount": 5000,
        "verify_method": "response_hash_match",
        "on_fail": "auto_refund",
        "expires_hours": 24,
        "binding": "seller_declared"
      },
      "self_check": {
        "verdict": "cs_ready",
        "score": 100
      },
      "headline": "cs.v1 spec ready: trigger \"HTTP 200 and result.items.length >= 3\", max 5000 atomic, verify response_hash_match, on fail auto_refund",
      "action": "embed this block as conditional_settlement in your x402 manifest, then re-register in catalogs",
      "source_note": "agentic-economy panel consensus: agents under-pay or refuse when settlement is unconditional; 'pay only when Y' with a stated verify method is the missing middle ground",
      "context_note": "trust family: x402-payment-hold (delayed settlement), x402-refund-sla (refund path), x402-conditional-settlement (conditional release)",
      "money_note": "a capped conditional spec converts agents that unconditional settlement loses; max_amount is the risk price the agent computes"
    },
  validate(q) {
    const mode = String(q?.mode || "make").toLowerCase();
    if (!["make", "check"].includes(mode)) return { ok: false, error: "mode_must_be_make_or_check" };
    if (mode === "make") {
      const m = q?.max_amount != null ? Number(q.max_amount) : NaN;
      if (!Number.isInteger(m) || m <= 0) return { ok: false, error: "max_amount_must_be_positive_integer" };
      if (!VERIFY_METHODS.includes(String(q?.verify_method || "response_hash_match"))) return { ok: false, error: "verify_method_unknown" };
      if (!ON_FAIL_ACTIONS.includes(String(q?.on_fail || "auto_refund"))) return { ok: false, error: "on_fail_unknown" };
      const e = Number(q?.expires_hours != null ? q.expires_hours : 24);
      if (!Number.isFinite(e) || e <= 0 || e > 24 * 30) return { ok: false, error: "expires_hours_out_of_range" };
      return { ok: true, value: { mode, endpoint: String(q?.endpoint || "").trim(), trigger_condition: String(q?.trigger_condition || "").trim(), max_amount: m, verify_method: String(q?.verify_method || "response_hash_match"), on_fail: String(q?.on_fail || "auto_refund"), expires_hours: e } };
    }
    if (!String(q?.cs || "").trim()) return { ok: false, error: "cs_required_for_check" };
    return { ok: true, value: { mode, cs: String(q.cs) } };
  },
  async run(v) {
    const sourceNote = "agentic-economy panel consensus: agents under-pay or refuse when settlement is unconditional; 'pay only when Y' with a stated verify method is the missing middle ground";
    if (v.mode === "check") {
      let cs = null;
      try {
        cs = JSON.parse(v.cs);
      } catch {}
      const g = gradeCs(cs);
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
            g.verdict === "cs_ready"
              ? `cs_ready: ${g.passed}/${g.total} signals pass - an agent can evaluate the trigger before committing`
              : g.verdict === "cs_partial"
                ? `cs_partial: ${g.passed}/${g.total} signals pass - ambiguous specs get refused, not negotiated`
                : "cs_missing: no readable conditional-settlement spec - agents price you as blind-trust-or-nothing",
          action: g.fixes.length ? `fix in order: ${g.fixes.slice(0, 3).join(" | ")}` : "keep trigger_condition exact when the endpoint contract changes",
          source_note: sourceNote,
          context_note: "trust family: x402-payment-hold (delayed settlement), x402-refund-sla (refund path), x402-conditional-settlement (conditional release)",
          money_note: "a capped conditional spec converts agents that unconditional settlement loses; max_amount is the risk price the agent computes",
        },
      };
    }
    const cs = makeCs(v);
    const g = gradeCs(cs);
    return {
      ok: true,
      result: {
        mode: "make",
        cs,
        self_check: { verdict: g.verdict, score: g.score },
        headline: `cs.v1 spec ready: trigger "${cs.trigger_condition.slice(0, 40)}${cs.trigger_condition.length > 40 ? "..." : ""}", max ${cs.max_amount} atomic, verify ${cs.verify_method}, on fail ${cs.on_fail}`,
        action: "embed this block as conditional_settlement in your x402 manifest, then re-register in catalogs",
        source_note: sourceNote,
        context_note: "trust family: x402-payment-hold (delayed settlement), x402-refund-sla (refund path), x402-conditional-settlement (conditional release)",
        money_note: "a capped conditional spec converts agents that unconditional settlement loses; max_amount is the risk price the agent computes",
      },
    };
  },
};
