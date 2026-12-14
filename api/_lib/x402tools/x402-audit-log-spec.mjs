// x402-audit-log-spec: machine-readable agent-activity audit log schema for
// x402 sellers. Enterprise and agent-owner buyers ask "can you show what the
// agent actually did?" - a canonical al.v1 audit log schema makes activity
// replayable and auditable instead of a black box.
//   mode=make  -> build a canonical al.v1 audit-log schema (event fields:
//                 ts, agent_id, endpoint, amount, decision; retention_days,
//                 storage_hint) from a few params.
//   mode=check -> grade an existing schema: are the canonical fields declared,
//                 is retention sane? Verdicts: al_ready / al_partial / al_missing.
// Pure offline logic, deterministic. $0.002 on Base.

export const AUDIT_SPEC_VERSION = "al.v1";

export const CANONICAL_EVENT_FIELDS = ["ts", "agent_id", "endpoint", "amount", "decision"];

export function makeAuditSpec({ retention_days, storage_hint, log_url }) {
  return {
    version: AUDIT_SPEC_VERSION,
    event_fields: [...CANONICAL_EVENT_FIELDS],
    retention_days: Number(retention_days) || 365,
    storage_hint: String(storage_hint || "append-only JSONL, one event per line, immutable"),
    log_url: String(log_url || ""),
    binding: "seller_declared",
  };
}

// Pure grading: score an audit-log schema (or the absence of one).
export function gradeAuditSpec(spec) {
  const S = {};
  const fixes = [];
  const set = (name, ok, fix) => {
    S[name] = !!ok;
    if (!ok && fix) fixes.push(fix);
  };

  set("block_present", !!spec && typeof spec === "object", "add an audit_log block to your manifest - without one, agent activity is a black box");

  if (!spec || typeof spec !== "object") {
    return { verdict: "al_missing", score: 0, signals: S, passed: 0, total: 6, fixes };
  }

  set("version_declared", spec.version === AUDIT_SPEC_VERSION, `declare version "${AUDIT_SPEC_VERSION}" so parsers know the shape`);
  const fields = Array.isArray(spec.event_fields) ? spec.event_fields : [];
  const missing = CANONICAL_EVENT_FIELDS.filter((f) => !fields.includes(f));
  set("canonical_fields", missing.length === 0, `declare all canonical event fields (ts, agent_id, endpoint, amount, decision) - missing: ${missing.join(", ") || "none"}`);
  const ret = Number(spec.retention_days);
  set("retention_sane", Number.isFinite(ret) && ret >= 30 && ret <= 3650, "set retention_days (30 to 3650; 365 is the honest default)");
  set("storage_hinted", typeof spec.storage_hint === "string" && spec.storage_hint.length >= 15, "give a storage_hint (format + immutability, e.g. append-only JSONL)");
  set("binding_declared", typeof spec.binding === "string" && spec.binding.length > 3, "declare binding (seller_declared or third_party_attested) so agents know what stands behind it");

  const total = 6;
  const passed = Object.values(S).filter(Boolean).length;
  const verdict = passed === total ? "al_ready" : passed >= 4 ? "al_partial" : "al_missing";
  return { verdict, score: Math.round((passed / total) * 100), signals: S, passed, total, fixes };
}

export const auditLogSpecTool = {
  slug: "x402-audit-log-spec",
  path: "/api/x402/x402-audit-log-spec",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Audit Log Spec",
  tags: ["trust", "ai-agents"],
  description:
    "x402-audit-log-spec: canonical agent-activity audit log schema for x402 sellers. mode=make builds an al.v1 schema (event fields ts, agent_id, endpoint, amount, decision; retention_days, storage_hint); mode=check grades a schema and returns the verdict (al_ready / al_partial / al_missing), signals and fix list. Replayable activity history is what turns agent pilots into contracts. Offline, deterministic. $0.002 on Base.",
  params: {
    mode: { description: "make (default) or check" },
    retention_days: { description: "mode=make: log retention in days (default 365)" },
    storage_hint: { description: "mode=make: storage format and immutability note" },
    log_url: { description: "mode=make: optional URL where the log can be inspected" },
    spec: { description: "mode=check: the al.v1 (or any) audit-log schema JSON to grade" },
  },
  required: [],
  exampleQuery: { mode: "make", retention_days: "365", storage_hint: "append-only JSONL, immutable", log_url: "https://seller.example/audit" },
  outputSchema: {
    type: "object",
    properties: { mode: { type: "string" }, verdict: { type: "string" }, spec: { type: "object" }, "self_check": { "type": "object" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" }, "money_note": { "type": "string" } },
  },
  outputExample: {
      "mode": "make",
      "spec": {
        "version": "al.v1",
        "event_fields": [
          "ts",
          "agent_id",
          "endpoint",
          "amount",
          "decision"
        ],
        "retention_days": 365,
        "storage_hint": "append-only JSONL, immutable",
        "log_url": "https://seller.example/audit",
        "binding": "seller_declared"
      },
      "self_check": {
        "verdict": "al_ready",
        "score": 100
      },
      "headline": "al.v1 schema ready: 5 canonical event fields, 365d retention, storage \"append-only JSONL, immutable\"",
      "action": "embed this block as audit_log in your x402 manifest, then re-register in catalogs",
      "source_note": "agent-owner procurement checklists (2026): auditable agent activity history is a purchase gate for any x402 endpoint above pilot spend",
      "context_note": "trust family: x402-refund-sla (refund path), x402-audit-log-spec (activity proof), x402-review-feed (review history)",
      "money_note": "auditable activity history turns agent pilots into paid contracts; opacity keeps you in pilot forever"
    },
  validate(q) {
    const mode = String(q?.mode || "make").toLowerCase();
    if (!["make", "check"].includes(mode)) return { ok: false, error: "mode_must_be_make_or_check" };
    if (mode === "make") {
      const ret = q?.retention_days != null ? Number(q.retention_days) : 365;
      if (!Number.isFinite(ret) || ret < 1 || ret > 3650) return { ok: false, error: "retention_out_of_range" };
      return { ok: true, value: { mode, retention_days: ret, storage_hint: String(q?.storage_hint || "").trim(), log_url: String(q?.log_url || "").trim() } };
    }
    if (!String(q?.spec || "").trim()) return { ok: false, error: "spec_required_for_check" };
    return { ok: true, value: { mode, spec: String(q.spec) } };
  },
  async run(v) {
    const sourceNote = "agent-owner procurement checklists (2026): auditable agent activity history is a purchase gate for any x402 endpoint above pilot spend";
    if (v.mode === "check") {
      let spec = null;
      try {
        spec = JSON.parse(v.spec);
      } catch {}
      const g = gradeAuditSpec(spec);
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
            g.verdict === "al_ready"
              ? `al_ready: ${g.passed}/${g.total} audit signals pass - agent activity on your endpoint is replayable`
              : g.verdict === "al_partial"
                ? `al_partial: ${g.passed}/${g.total} signals pass - auditors will still ask questions`
                : g.verdict === "al_missing"
                  ? "al_missing: no readable audit-log schema - buyers treat your endpoint as a black box"
                  : "al_missing: block unreadable",
          action: g.fixes.length ? `fix in order: ${g.fixes.slice(0, 3).join(" | ")}` : "keep retention_days current when your data policy changes",
          source_note: sourceNote,
          context_note: "trust family: x402-refund-sla (refund path), x402-audit-log-spec (activity proof), x402-review-feed (review history)",
          money_note: "auditable activity history turns agent pilots into paid contracts; opacity keeps you in pilot forever",
        },
      };
    }
    const spec = makeAuditSpec(v);
    const g = gradeAuditSpec(spec);
    return {
      ok: true,
      result: {
        mode: "make",
        spec,
        self_check: { verdict: g.verdict, score: g.score },
        headline: `al.v1 schema ready: ${spec.event_fields.length} canonical event fields, ${spec.retention_days}d retention, storage "${spec.storage_hint}"`,
        action: "embed this block as audit_log in your x402 manifest, then re-register in catalogs",
        source_note: sourceNote,
        context_note: "trust family: x402-refund-sla (refund path), x402-audit-log-spec (activity proof), x402-review-feed (review history)",
        money_note: "auditable activity history turns agent pilots into paid contracts; opacity keeps you in pilot forever",
      },
    };
  },
};
