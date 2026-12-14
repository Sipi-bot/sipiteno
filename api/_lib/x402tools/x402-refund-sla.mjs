// x402-refund-sla: machine-readable refund SLA for x402 sellers - the piece
// the agentic-economy panel named as missing ("until there is a protocol for
// what happens when an agent makes the wrong purchase, agent payments stay
// small"). A seller who publishes a canonical refund SLA block in their
// manifest removes the trust objection before the agent's owner raises it.
//   mode=make  -> build a canonical rs.v1 refund SLA block (window, conditions,
//                 process, contact) from a few params.
//   mode=check -> grade an existing SLA block: is it complete, agent-readable,
//                 unambiguous? Verdicts: rs_ready / rs_partial / rs_missing.
// Pure offline logic, deterministic. $0.002 on Base. Preview at
// /api/x402/x402-refund-sla-preview.

export const SLA_VERSION = "rs.v1";

export function makeSla({ endpoint, window_hours, conditions, process, contact }) {
  const conds = Array.isArray(conditions)
    ? conditions
    : String(conditions || "endpoint_failed")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
  return {
    version: SLA_VERSION,
    endpoint: String(endpoint || ""),
    refund_window_hours: Number(window_hours) || 72,
    conditions: conds.length ? conds : ["endpoint_failed"],
    process: String(process || "email contact with tx hash; decision within 24h; USDC refund to payer address"),
    contact: String(contact || ""),
    binding: "seller_declared",
  };
}

// Pure grading: score an SLA block (or the absence of one).
export function gradeSla(sla) {
  const S = {};
  const fixes = [];
  const set = (name, ok, fix) => {
    S[name] = !!ok;
    if (!ok && fix) fixes.push(fix);
  };

  set("block_present", !!sla && typeof sla === "object", "add a refund_sla block to your manifest - without one, agent owners assume no refund path exists");

  if (!sla || typeof sla !== "object") {
    return { verdict: "rs_missing", score: 0, signals: S, passed: 0, total: 6, fixes };
  }

  set("version_declared", sla.version === SLA_VERSION, `declare version "${SLA_VERSION}" so parsers know the shape`);
  const w = Number(sla.refund_window_hours);
  set("window_sane", Number.isFinite(w) && w > 0 && w <= 24 * 30, "set refund_window_hours (1 to 720; 72 is the honest default)");
  set("conditions_listed", Array.isArray(sla.conditions) && sla.conditions.length > 0 && sla.conditions.every((c) => typeof c === "string" && c.length > 3), "list explicit refund conditions (e.g. endpoint_failed, wrong_output) - vague refunds are refused, explicit ones are bought");
  set("process_stated", typeof sla.process === "string" && sla.process.length >= 20, "state the refund process: how to claim, decision time, refund rail");
  set("contact_given", typeof sla.contact === "string" && /.+@.+\..+/.test(sla.contact || ""), "give a contact (email) for refund claims");
  set("binding_declared", typeof sla.binding === "string" && sla.binding.length > 3, "declare binding (seller_declared or escrow_backed) so agents know what stands behind it");

  const total = 7;
  const passed = Object.values(S).filter(Boolean).length;
  const verdict = passed === total ? "rs_ready" : passed >= 4 ? "rs_partial" : "rs_missing";
  return { verdict, score: Math.round((passed / total) * 100), signals: S, passed, total, fixes };
}

export const refundSlaTool = {
  slug: "x402-refund-sla",
  path: "/api/x402/x402-refund-sla",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Refund SLA",
  tags: ["trust", "ai-agents"],
  description:
    "x402-refund-sla: machine-readable refund SLA for x402 sellers. mode=make builds a canonical rs.v1 block (window, conditions, process, contact, binding) ready to embed in your manifest; mode=check grades an existing block and returns the verdict (rs_ready / rs_partial / rs_missing), all signals and the exact fix list. The refund path is the trust objection agent owners raise first - publish it or lose the sale. Offline, deterministic. $0.002 on Base.",
  params: {
    mode: { description: "make (default) or check" },
    endpoint: { description: "mode=make: your paid endpoint URL" },
    window_hours: { description: "mode=make: refund window in hours (default 72)" },
    conditions: { description: "mode=make: comma-separated conditions, e.g. endpoint_failed,wrong_output" },
    contact: { description: "mode=make: refund contact email" },
    sla: { description: "mode=check: the rs.v1 (or any) SLA block JSON to grade" },
  },
  required: [],
  exampleQuery: { mode: "make", endpoint: "https://sipiteno.com/api/x402/x402-manifest-diff", window_hours: "72", contact: "sales@sipiteno.com", conditions: "endpoint_failed,wrong_output" },
  outputSchema: {
    type: "object",
    properties: { mode: { type: "string" }, verdict: { type: "string" }, sla: { type: "object" }, "self_check": { "type": "object" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" }, "money_note": { "type": "string" } },
  },
  outputExample: {
      "mode": "make",
      "sla": {
        "version": "rs.v1",
        "endpoint": "https://sipiteno.com/api/x402/x402-manifest-diff",
        "refund_window_hours": 72,
        "conditions": [
          "endpoint_failed",
          "wrong_output"
        ],
        "process": "email contact with tx hash; decision within 24h; USDC refund to payer address",
        "contact": "sales@sipiteno.com",
        "binding": "seller_declared"
      },
      "self_check": {
        "verdict": "rs_ready",
        "score": 100
      },
      "headline": "rs.v1 block ready: 72h window, 2 condition(s), contact sales@sipiteno.com",
      "action": "embed this block as refund_sla in your x402 manifest, then re-register in catalogs",
      "source_note": "agentic-economy consensus (TechCrunch Disrupt 2026 money-movement panel): agent payments stay small until a refund path for agent purchases exists",
      "context_note": "trust family: x402-ontario-readiness (discovery), x402-bazaar-metadata (card), x402-refund-sla (refund path)",
      "money_note": "publishing a refund path converts hesitant agent owners; hiding one converts nobody"
    },
  validate(q) {
    const mode = String(q?.mode || "make").toLowerCase();
    if (!["make", "check"].includes(mode)) return { ok: false, error: "mode_must_be_make_or_check" };
    if (mode === "make") {
      const w = q?.window_hours != null ? Number(q.window_hours) : 72;
      if (!Number.isFinite(w) || w <= 0 || w > 720) return { ok: false, error: "window_out_of_range" };
      return { ok: true, value: { mode, endpoint: String(q?.endpoint || "").trim(), window_hours: w, conditions: String(q?.conditions || "").trim(), process: String(q?.process || "").trim(), contact: String(q?.contact || "").trim() } };
    }
    if (!String(q?.sla || "").trim()) return { ok: false, error: "sla_required_for_check" };
    return { ok: true, value: { mode, sla: String(q.sla) } };
  },
  async run(v) {
    const sourceNote = "agentic-economy consensus (TechCrunch Disrupt 2026 money-movement panel): agent payments stay small until a refund path for agent purchases exists";
    if (v.mode === "check") {
      let sla = null;
      try {
        sla = JSON.parse(v.sla);
      } catch {}
      const g = gradeSla(sla);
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
            g.verdict === "rs_ready"
              ? `rs_ready: ${g.passed}/${g.total} SLA signals pass - agents and their owners can read your refund path`
              : g.verdict === "rs_partial"
                ? `rs_partial: ${g.passed}/${g.total} signals pass - owners will still hesitate`
                : g.verdict === "rs_missing"
                  ? "rs_missing: no readable refund SLA - agent owners price that as full risk"
                  : "rs_missing: block unreadable",
          action: g.fixes.length ? `fix in order: ${g.fixes.slice(0, 3).join(" | ")}` : "keep it current when price or process changes",
          source_note: sourceNote,
          context_note: "trust family: x402-ontario-readiness (discovery), x402-bazaar-metadata (card), x402-refund-sla (refund path)",
          money_note: "publishing a refund path converts hesitant agent owners; hiding one converts nobody",
        },
      };
    }
    const sla = makeSla(v);
    const g = gradeSla(sla);
    return {
      ok: true,
      result: {
        mode: "make",
        sla,
        self_check: { verdict: g.verdict, score: g.score },
        headline: `rs.v1 block ready: ${sla.refund_window_hours}h window, ${sla.conditions.length} condition(s), contact ${sla.contact || "NOT SET - add contact"}`,
        action: "embed this block as refund_sla in your x402 manifest, then re-register in catalogs",
        source_note: sourceNote,
        context_note: "trust family: x402-ontario-readiness (discovery), x402-bazaar-metadata (card), x402-refund-sla (refund path)",
        money_note: "publishing a refund path converts hesitant agent owners; hiding one converts nobody",
      },
    };
  },
};
