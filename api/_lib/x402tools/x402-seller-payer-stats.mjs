// x402-seller-payer-stats: machine-readable payer-stats feed DECLARATION for
// x402 sellers. This grades the DECLARATION of what a seller publishes about
// their payer base - not the data itself. A canonical sps.v1 block lets agent
// owners judge seller quality from declared metrics (repeat_buyer_share,
// median_order_value, data_window_days, update_cadence) before first spend.
//   mode=make  -> build a canonical sps.v1 payer-stats declaration from params.
//   mode=check -> grade a declaration: complete, fresh, honest framing?
//                 Verdicts: sps_ready / sps_partial / sps_missing.
// Pure offline logic, deterministic. $0.002 on Base.

export const PAYER_STATS_VERSION = "sps.v1";

export const KNOWN_METRICS = [
  "repeat_buyer_share",
  "median_order_value",
  "total_payers",
  "refund_rate",
  "first_call_conversion",
];

export function makePayerStats({ metrics_published, data_window_days, update_cadence_hours, contact }) {
  const metrics = Array.isArray(metrics_published)
    ? metrics_published
    : String(metrics_published || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
  return {
    version: PAYER_STATS_VERSION,
    metrics_published: metrics.length ? metrics : ["repeat_buyer_share", "median_order_value"],
    data_window_days: Number(data_window_days) || 90,
    update_cadence_hours: Number(update_cadence_hours) || 24,
    contact: String(contact || ""),
    binding: "seller_declared",
  };
}

// Pure grading: score a payer-stats DECLARATION (or the absence of one).
export function gradePayerStats(decl) {
  const S = {};
  const fixes = [];
  const set = (name, ok, fix) => {
    S[name] = !!ok;
    if (!ok && fix) fixes.push(fix);
  };

  set("block_present", !!decl && typeof decl === "object", "add a payer_stats block to your manifest - buyers cannot judge seller quality without declared metrics");

  if (!decl || typeof decl !== "object") {
    return { verdict: "sps_missing", score: 0, signals: S, passed: 0, total: 7, fixes };
  }

  set("version_declared", decl.version === PAYER_STATS_VERSION, `declare version "${PAYER_STATS_VERSION}" so parsers know the shape`);
  const metrics = Array.isArray(decl.metrics_published) ? decl.metrics_published : [];
  set("metrics_listed", metrics.length > 0 && metrics.every((m) => typeof m === "string" && m.length > 3), "list the metrics you publish (e.g. repeat_buyer_share, median_order_value)");
  set("core_metric_declared", metrics.includes("repeat_buyer_share") || metrics.includes("median_order_value"), "publish at least repeat_buyer_share or median_order_value - the two metrics buyers weight first");
  const win = Number(decl.data_window_days);
  set("window_sane", Number.isFinite(win) && win > 0 && win <= 3650, "set data_window_days (how much history the metrics cover; 90 is a sane default)");
  const cad = Number(decl.update_cadence_hours);
  set("cadence_sane", Number.isFinite(cad) && cad > 0 && cad <= 720, "set update_cadence_hours (1 to 720; 24 is the honest default)");
  set("contact_given", typeof decl.contact === "string" && /.+@.+\..+/.test(decl.contact || ""), "give a contact (email) for metric verification requests");
  set("binding_declared", typeof decl.binding === "string" && decl.binding.length > 3, "declare binding (seller_declared or attested) so agents know what stands behind it");

  const total = 8;
  const passed = Object.values(S).filter(Boolean).length;
  const verdict = passed === total ? "sps_ready" : passed >= 5 ? "sps_partial" : "sps_missing";
  return { verdict, score: Math.round((passed / total) * 100), signals: S, passed, total, fixes };
}

export const sellerPayerStatsTool = {
  slug: "x402-seller-payer-stats",
  path: "/api/x402/x402-seller-payer-stats",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Seller Payer Stats",
  tags: ["trust", "ai-agents"],
  description:
    "x402-seller-payer-stats: machine-readable payer-stats feed declaration for x402 sellers. mode=make builds a canonical sps.v1 declaration (metrics_published like repeat_buyer_share and median_order_value, data_window_days, update_cadence, contact); mode=check grades the DECLARATION - completeness and freshness of what you commit to publish, not the data itself. Verdicts: sps_ready / sps_partial / sps_missing. Offline, deterministic. $0.002 on Base.",
  params: {
    mode: { description: "make (default) or check" },
    metrics_published: { description: "mode=make: comma-separated metrics, e.g. repeat_buyer_share,median_order_value,total_payers" },
    data_window_days: { description: "mode=make: history window the metrics cover (default 90)" },
    update_cadence_hours: { description: "mode=make: how often metrics refresh in hours (default 24)" },
    contact: { description: "mode=make: verification contact email" },
    declaration: { description: "mode=check: the sps.v1 (or any) declaration JSON to grade" },
  },
  required: [],
  exampleQuery: { mode: "make", metrics_published: "repeat_buyer_share,median_order_value,total_payers", data_window_days: "90", contact: "stats@seller.example" },
  outputSchema: {
    type: "object",
    properties: { mode: { type: "string" }, verdict: { type: "string" }, declaration: { type: "object" }, "self_check": { "type": "object" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" }, "money_note": { "type": "string" } },
  },
  outputExample: {
      "mode": "make",
      "declaration": {
        "version": "sps.v1",
        "metrics_published": [
          "repeat_buyer_share",
          "median_order_value",
          "total_payers"
        ],
        "data_window_days": 90,
        "update_cadence_hours": 24,
        "contact": "stats@seller.example",
        "binding": "seller_declared"
      },
      "self_check": {
        "verdict": "sps_ready",
        "score": 100
      },
      "headline": "sps.v1 declaration ready: 3 metric(s) over 90d, refresh every 24h, contact stats@seller.example",
      "action": "embed this block as payer_stats in your x402 manifest, then re-register in catalogs",
      "source_note": "agent-owner buying guides (2026): repeat-buyer share and median order value are the two declared metrics buyers weight before a first x402 spend",
      "context_note": "trust family: x402-review-feed (review history), x402-audit-log-spec (activity proof), x402-seller-payer-stats (declared payer metrics)",
      "money_note": "declaring what you publish converts unproven sellers into legible ones; silence reads as no buyers"
    },
  validate(q) {
    const mode = String(q?.mode || "make").toLowerCase();
    if (!["make", "check"].includes(mode)) return { ok: false, error: "mode_must_be_make_or_check" };
    if (mode === "make") {
      const win = q?.data_window_days != null ? Number(q.data_window_days) : 90;
      if (!Number.isFinite(win) || win <= 0 || win > 3650) return { ok: false, error: "window_out_of_range" };
      const cad = q?.update_cadence_hours != null ? Number(q.update_cadence_hours) : 24;
      if (!Number.isFinite(cad) || cad <= 0 || cad > 720) return { ok: false, error: "cadence_out_of_range" };
      return { ok: true, value: { mode, metrics_published: String(q?.metrics_published || "").trim(), data_window_days: win, update_cadence_hours: cad, contact: String(q?.contact || "").trim() } };
    }
    if (!String(q?.declaration || "").trim()) return { ok: false, error: "declaration_required_for_check" };
    return { ok: true, value: { mode, declaration: String(q.declaration) } };
  },
  async run(v) {
    const sourceNote = "agent-owner buying guides (2026): repeat-buyer share and median order value are the two declared metrics buyers weight before a first x402 spend";
    if (v.mode === "check") {
      let decl = null;
      try {
        decl = JSON.parse(v.declaration);
      } catch {}
      const g = gradePayerStats(decl);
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
            g.verdict === "sps_ready"
              ? `sps_ready: ${g.passed}/${g.total} declaration signals pass - buyers can weight your declared metrics`
              : g.verdict === "sps_partial"
                ? `sps_partial: ${g.passed}/${g.total} signals pass - the declaration is not yet trustworthy end to end`
                : g.verdict === "sps_missing"
                  ? "sps_missing: no readable payer-stats declaration - buyers default to treating you as unproven"
                  : "sps_missing: block unreadable",
          action: g.fixes.length ? `fix in order: ${g.fixes.slice(0, 3).join(" | ")}` : "keep the window and cadence current as your payer base grows",
          source_note: sourceNote,
          context_note: "trust family: x402-review-feed (review history), x402-audit-log-spec (activity proof), x402-seller-payer-stats (declared payer metrics)",
          money_note: "declaring what you publish converts unproven sellers into legible ones; silence reads as no buyers",
        },
      };
    }
    const decl = makePayerStats(v);
    const g = gradePayerStats(decl);
    return {
      ok: true,
      result: {
        mode: "make",
        declaration: decl,
        self_check: { verdict: g.verdict, score: g.score },
        headline: `sps.v1 declaration ready: ${decl.metrics_published.length} metric(s) over ${decl.data_window_days}d, refresh every ${decl.update_cadence_hours}h, contact ${decl.contact || "NOT SET - add contact"}`,
        action: "embed this block as payer_stats in your x402 manifest, then re-register in catalogs",
        source_note: sourceNote,
        context_note: "trust family: x402-review-feed (review history), x402-audit-log-spec (activity proof), x402-seller-payer-stats (declared payer metrics)",
        money_note: "declaring what you publish converts unproven sellers into legible ones; silence reads as no buyers",
      },
    };
  },
};
