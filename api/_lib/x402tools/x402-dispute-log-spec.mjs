// x402-dispute-log-spec: machine-readable dispute event log spec for x402
// sellers - the dispute-paperwork piece the agentic-economy panel named as
// missing ("when an agent disputes a purchase, neither side has a canonical
// event format, so every dispute starts as a he-said-she-said"). A seller who
// publishes a canonical dl.v1 dispute log spec makes every dispute machine-
// processable before it opens.
//   mode=make  -> build a canonical dl.v1 dispute event schema (parties,
//                 tx_hash, evidence_links, decision, window, contact).
//   mode=check -> grade an existing spec: is it complete, agent-readable,
//                 unambiguous? Verdicts: dl_ready / dl_partial / dl_missing.
// Pure offline logic, deterministic. $0.002 on Base. Preview at
// /api/x402/x402-dispute-log-spec-preview.

export const DISPUTE_LOG_VERSION = "dl.v1";

export function makeDisputeLogSpec({ endpoint, window_days, decision_options, evidence_required, contact }) {
  const decisions = Array.isArray(decision_options)
    ? decision_options
    : String(decision_options || "refund_issued,refund_denied,escalated")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
  const evidence = Array.isArray(evidence_required)
    ? evidence_required
    : String(evidence_required || "tx_hash,endpoint_response,payment_proof")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
  return {
    version: DISPUTE_LOG_VERSION,
    endpoint: String(endpoint || ""),
    event_fields: [
      { name: "parties", type: "object", required: true, fields: ["payer_address", "seller_address"] },
      { name: "tx_hash", type: "string", required: true, format: "0x transaction hash" },
      { name: "evidence_links", type: "array", required: true, min_items: 1 },
      { name: "decision", type: "string", required: true, enum: decisions.length ? decisions : ["refund_issued"] },
      { name: "window", type: "object", required: true, fields: ["opened_at", "decided_by"] },
    ],
    dispute_window_days: Number(window_days) || 30,
    evidence_required: evidence.length ? evidence : ["tx_hash"],
    contact: String(contact || ""),
    binding: "seller_declared",
  };
}

// Pure grading: score a dispute log spec (or the absence of one).
export function gradeDisputeLogSpec(spec) {
  const S = {};
  const fixes = [];
  const set = (name, ok, fix) => {
    S[name] = !!ok;
    if (!ok && fix) fixes.push(fix);
  };

  set("block_present", !!spec && typeof spec === "object", "add a dispute_log_spec block to your manifest - without one, every dispute starts as a he-said-she-said");

  if (!spec || typeof spec !== "object") {
    return { verdict: "dl_missing", score: 0, signals: S, passed: 0, total: 7, fixes };
  }

  set("version_declared", spec.version === DISPUTE_LOG_VERSION, `declare version "${DISPUTE_LOG_VERSION}" so parsers know the shape`);
  const w = Number(spec.dispute_window_days);
  set("window_sane", Number.isFinite(w) && w >= 1 && w <= 90, "set dispute_window_days (1 to 90; 30 is the honest default)");
  set("decisions_enumerated", Array.isArray(spec.event_fields?.find((f) => f.name === "decision")?.enum) && spec.event_fields.find((f) => f.name === "decision").enum.length > 0 && spec.event_fields.find((f) => f.name === "decision").enum.every((d) => typeof d === "string" && d.length > 3), "enumerate decision options (e.g. refund_issued, refund_denied, escalated) - open-ended decisions never close");
  set("evidence_listed", Array.isArray(spec.evidence_required) && spec.evidence_required.length > 0 && spec.evidence_required.every((e) => typeof e === "string" && e.length > 3), "list required evidence (e.g. tx_hash, endpoint_response) so claims arrive complete");
  set("fields_canonical", Array.isArray(spec.event_fields) && ["parties", "tx_hash", "evidence_links", "decision", "window"].every((n) => spec.event_fields.some((f) => f.name === n)), "keep the five canonical event fields: parties, tx_hash, evidence_links, decision, window");
  set("contact_given", typeof spec.contact === "string" && /.+@.+\..+/.test(spec.contact || ""), "give a contact (email) dispute notices go to");

  const total = 7;
  const passed = Object.values(S).filter(Boolean).length;
  const verdict = passed === total ? "dl_ready" : passed >= 4 ? "dl_partial" : "dl_missing";
  return { verdict, score: Math.round((passed / total) * 100), signals: S, passed, total, fixes };
}

export const disputeLogSpecTool = {
  slug: "x402-dispute-log-spec",
  path: "/api/x402/x402-dispute-log-spec",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Dispute Log Spec",
  tags: ["trust", "ai-agents"],
  description:
    "x402-dispute-log-spec: machine-readable dispute event log spec for x402 sellers. mode=make builds a canonical dl.v1 dispute event schema (parties, tx_hash, evidence_links, decision enum, open/decide window, contact) ready to embed in your manifest; mode=check grades an existing spec and returns the verdict (dl_ready / dl_partial / dl_missing), all signals and the exact fix list. Disputes become machine-processable, not he-said-she-said. Offline, deterministic. $0.002 on Base.",
  params: {
    mode: { description: "make (default) or check" },
    endpoint: { description: "mode=make: your paid endpoint URL" },
    window_days: { description: "mode=make: dispute window in days (default 30)" },
    decision_options: { description: "mode=make: comma-separated decisions, e.g. refund_issued,refund_denied,escalated" },
    evidence_required: { description: "mode=make: comma-separated evidence, e.g. tx_hash,endpoint_response,payment_proof" },
    contact: { description: "mode=make: dispute notice contact email" },
    spec: { description: "mode=check: the dl.v1 (or any) dispute log spec JSON to grade" },
  },
  required: [],
  exampleQuery: { mode: "make", endpoint: "https://seller.example/api/paid", window_days: "30", contact: "disputes@seller.example", decision_options: "refund_issued,refund_denied,escalated" },
  outputSchema: {
    type: "object",
    properties: { mode: { type: "string" }, verdict: { type: "string" }, spec: { type: "object" }, "self_check": { "type": "object" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" }, "money_note": { "type": "string" } },
  },
  outputExample: {
      "mode": "make",
      "spec": {
        "version": "dl.v1",
        "endpoint": "https://seller.example/api/paid",
        "event_fields": [
          {
            "name": "parties",
            "type": "object",
            "required": true,
            "fields": [
              "payer_address",
              "seller_address"
            ]
          },
          {
            "name": "tx_hash",
            "type": "string",
            "required": true,
            "format": "0x transaction hash"
          },
          {
            "name": "evidence_links",
            "type": "array",
            "required": true,
            "min_items": 1
          },
          {
            "name": "decision",
            "type": "string",
            "required": true,
            "enum": [
              "refund_issued",
              "refund_denied",
              "escalated"
            ]
          },
          {
            "name": "window",
            "type": "object",
            "required": true,
            "fields": [
              "opened_at",
              "decided_by"
            ]
          }
        ],
        "dispute_window_days": 30,
        "evidence_required": [
          "tx_hash",
          "endpoint_response",
          "payment_proof"
        ],
        "contact": "disputes@seller.example",
        "binding": "seller_declared"
      },
      "self_check": {
        "verdict": "dl_ready",
        "score": 100
      },
      "headline": "dl.v1 spec ready: 30-day window, 3 evidence item(s), 3 decision option(s)",
      "action": "embed this block as dispute_log_spec in your x402 manifest, then file every dispute as an event against it",
      "source_note": "agentic-economy consensus (TechCrunch Disrupt 2026 agentic-economy panel): agent disputes stall because neither side has a canonical event format to file against",
      "context_note": "trust family: x402-dispute-pack (evidence bundle), x402-refund-sla (refund path), x402-dispute-log-spec (canonical dispute format)",
      "money_note": "a dispute answered from a canonical log closes in days; one answered from memory costs a customer"
    },
  validate(q) {
    const mode = String(q?.mode || "make").toLowerCase();
    if (!["make", "check"].includes(mode)) return { ok: false, error: "mode_must_be_make_or_check" };
    if (mode === "make") {
      const w = q?.window_days != null ? Number(q.window_days) : 30;
      if (!Number.isFinite(w) || w < 1 || w > 90) return { ok: false, error: "window_out_of_range" };
      return { ok: true, value: { mode, endpoint: String(q?.endpoint || "").trim(), window_days: w, decision_options: String(q?.decision_options || "").trim(), evidence_required: String(q?.evidence_required || "").trim(), contact: String(q?.contact || "").trim() } };
    }
    if (!String(q?.spec || "").trim()) return { ok: false, error: "spec_required_for_check" };
    return { ok: true, value: { mode, spec: String(q.spec) } };
  },
  async run(v) {
    const sourceNote = "agentic-economy consensus (TechCrunch Disrupt 2026 agentic-economy panel): agent disputes stall because neither side has a canonical event format to file against";
    if (v.mode === "check") {
      let spec = null;
      try {
        spec = JSON.parse(v.spec);
      } catch {}
      const g = gradeDisputeLogSpec(spec);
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
            g.verdict === "dl_ready"
              ? `dl_ready: ${g.passed}/${g.total} spec signals pass - agent disputes can be filed and closed against your log`
              : g.verdict === "dl_partial"
                ? `dl_partial: ${g.passed}/${g.total} signals pass - disputes against you still start as arguments`
                : "dl_missing: no readable dispute log spec - every dispute starts from zero",
          action: g.fixes.length ? `fix in order: ${g.fixes.slice(0, 3).join(" | ")}` : "keep the decision enum current when your refund process changes",
          source_note: sourceNote,
          context_note: "trust family: x402-dispute-pack (evidence bundle), x402-refund-sla (refund path), x402-dispute-log-spec (canonical dispute format)",
          money_note: "a dispute answered from a canonical log closes in days; one answered from memory costs a customer",
        },
      };
    }
    const spec = makeDisputeLogSpec(v);
    const g = gradeDisputeLogSpec(spec);
    return {
      ok: true,
      result: {
        mode: "make",
        spec,
        self_check: { verdict: g.verdict, score: g.score },
        headline: `dl.v1 spec ready: ${spec.dispute_window_days}-day window, ${spec.evidence_required.length} evidence item(s), ${spec.event_fields.find((f) => f.name === "decision").enum.length} decision option(s)`,
        action: "embed this block as dispute_log_spec in your x402 manifest, then file every dispute as an event against it",
        source_note: sourceNote,
        context_note: "trust family: x402-dispute-pack (evidence bundle), x402-refund-sla (refund path), x402-dispute-log-spec (canonical dispute format)",
        money_note: "a dispute answered from a canonical log closes in days; one answered from memory costs a customer",
      },
    };
  },
};
