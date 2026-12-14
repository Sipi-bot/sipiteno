// x402-review-feed: machine-readable seller review-feed spec for x402 sellers.
// Agents and their owners want verifiable review history, not star PNGs.
// A seller who publishes a canonical rf.v1 review-feed block lets buyers
// verify where reviews come from, how far back they reach, and how fresh
// they are - before the trust question is asked.
//   mode=make  -> build a canonical rf.v1 review-feed spec (source, coverage,
//                 update_cadence, contact) from a few params.
//   mode=check -> grade an existing spec: complete, verifiable, fresh?
//                 Verdicts: rf_ready / rf_partial / rf_missing.
// Pure offline logic, deterministic. $0.002 on Base.

export const REVIEW_FEED_VERSION = "rf.v1";

export function makeReviewFeed({ source, coverage_days, update_cadence_hours, contact }) {
  return {
    version: REVIEW_FEED_VERSION,
    source: String(source || ""),
    coverage_days: Number(coverage_days) || 180,
    update_cadence_hours: Number(update_cadence_hours) || 24,
    contact: String(contact || ""),
    binding: "seller_declared",
  };
}

// Pure grading: score a review-feed spec (or the absence of one).
export function gradeReviewFeed(feed) {
  const S = {};
  const fixes = [];
  const set = (name, ok, fix) => {
    S[name] = !!ok;
    if (!ok && fix) fixes.push(fix);
  };

  set("block_present", !!feed && typeof feed === "object", "add a review_feed block to your manifest - unverifiable reviews read as fake reviews");

  if (!feed || typeof feed !== "object") {
    return { verdict: "rf_missing", score: 0, signals: S, passed: 0, total: 6, fixes };
  }

  set("version_declared", feed.version === REVIEW_FEED_VERSION, `declare version "${REVIEW_FEED_VERSION}" so parsers know the shape`);
  set("source_given", typeof feed.source === "string" && /^https?:\/\/.+/.test(feed.source), "give a fetchable source URL for the raw review feed (https://...)");
  const cov = Number(feed.coverage_days);
  set("coverage_sane", Number.isFinite(cov) && cov > 0 && cov <= 3650, "set coverage_days (how far back the feed reaches; 180 is a sane default)");
  const cad = Number(feed.update_cadence_hours);
  set("cadence_sane", Number.isFinite(cad) && cad > 0 && cad <= 24 * 30, "set update_cadence_hours (1 to 720; 24 is the honest default)");
  set("contact_given", typeof feed.contact === "string" && /.+@.+\..+/.test(feed.contact || ""), "give a contact (email) for review disputes");
  set("binding_declared", typeof feed.binding === "string" && feed.binding.length > 3, "declare binding (seller_declared or third_party_signed) so agents know what stands behind it");

  const total = 7;
  const passed = Object.values(S).filter(Boolean).length;
  const verdict = passed === total ? "rf_ready" : passed >= 4 ? "rf_partial" : "rf_missing";
  return { verdict, score: Math.round((passed / total) * 100), signals: S, passed, total, fixes };
}

export const reviewFeedTool = {
  slug: "x402-review-feed",
  path: "/api/x402/x402-review-feed",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Review Feed",
  tags: ["trust", "ai-agents"],
  description:
    "x402-review-feed: machine-readable seller review-feed spec for x402 sellers. mode=make builds a canonical rf.v1 block (source, coverage_days, update_cadence_hours, contact, binding) ready to embed in your manifest; mode=check grades an existing spec and returns the verdict (rf_ready / rf_partial / rf_missing), all signals and the exact fix list. Verifiable review history kills the fake-review objection. Offline, deterministic. $0.002 on Base.",
  params: {
    mode: { description: "make (default) or check" },
    source: { description: "mode=make: fetchable URL of the raw review feed" },
    coverage_days: { description: "mode=make: how far back the feed reaches (default 180)" },
    update_cadence_hours: { description: "mode=make: feed update cadence in hours (default 24)" },
    contact: { description: "mode=make: dispute contact email" },
    feed: { description: "mode=check: the rf.v1 (or any) review-feed block JSON to grade" },
  },
  required: [],
  exampleQuery: { mode: "make", source: "https://seller.example/reviews.json", coverage_days: "365", update_cadence_hours: "24", contact: "reviews@seller.example" },
  outputSchema: {
    type: "object",
    properties: { mode: { type: "string" }, verdict: { type: "string" }, feed: { type: "object" }, "self_check": { "type": "object" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" }, "money_note": { "type": "string" } },
  },
  outputExample: {
      "mode": "make",
      "feed": {
        "version": "rf.v1",
        "source": "https://seller.example/reviews.json",
        "coverage_days": 365,
        "update_cadence_hours": 24,
        "contact": "reviews@seller.example",
        "binding": "seller_declared"
      },
      "self_check": {
        "verdict": "rf_ready",
        "score": 100
      },
      "headline": "rf.v1 block ready: 365d coverage, updates every 24h, contact reviews@seller.example",
      "action": "embed this block as review_feed in your x402 manifest, then re-register in catalogs",
      "source_note": "agentic-economy buyer surveys: unverifiable seller reviews are the second trust objection agent owners raise after refunds",
      "context_note": "trust family: x402-refund-sla (refund path), x402-audit-log-spec (activity proof), x402-review-feed (review history)",
      "money_note": "a verifiable review feed converts skeptical agent owners; a star PNG converts nobody"
    },
  validate(q) {
    const mode = String(q?.mode || "make").toLowerCase();
    if (!["make", "check"].includes(mode)) return { ok: false, error: "mode_must_be_make_or_check" };
    if (mode === "make") {
      const cov = q?.coverage_days != null ? Number(q.coverage_days) : 180;
      if (!Number.isFinite(cov) || cov <= 0 || cov > 3650) return { ok: false, error: "coverage_out_of_range" };
      const cad = q?.update_cadence_hours != null ? Number(q.update_cadence_hours) : 24;
      if (!Number.isFinite(cad) || cad <= 0 || cad > 720) return { ok: false, error: "cadence_out_of_range" };
      return { ok: true, value: { mode, source: String(q?.source || "").trim(), coverage_days: cov, update_cadence_hours: cad, contact: String(q?.contact || "").trim() } };
    }
    if (!String(q?.feed || "").trim()) return { ok: false, error: "feed_required_for_check" };
    return { ok: true, value: { mode, feed: String(q.feed) } };
  },
  async run(v) {
    const sourceNote = "agentic-economy buyer surveys: unverifiable seller reviews are the second trust objection agent owners raise after refunds";
    if (v.mode === "check") {
      let feed = null;
      try {
        feed = JSON.parse(v.feed);
      } catch {}
      const g = gradeReviewFeed(feed);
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
            g.verdict === "rf_ready"
              ? `rf_ready: ${g.passed}/${g.total} review-feed signals pass - buyers can verify your review history`
              : g.verdict === "rf_partial"
                ? `rf_partial: ${g.passed}/${g.total} signals pass - the feed is not yet verifiable end to end`
                : g.verdict === "rf_missing"
                  ? "rf_missing: no readable review-feed spec - star ratings without provenance read as fake"
                  : "rf_missing: block unreadable",
          action: g.fixes.length ? `fix in order: ${g.fixes.slice(0, 3).join(" | ")}` : "keep coverage_days and cadence current when the feed changes",
          source_note: sourceNote,
          context_note: "trust family: x402-refund-sla (refund path), x402-audit-log-spec (activity proof), x402-review-feed (review history)",
          money_note: "a verifiable review feed converts skeptical agent owners; a star PNG converts nobody",
        },
      };
    }
    const feed = makeReviewFeed(v);
    const g = gradeReviewFeed(feed);
    return {
      ok: true,
      result: {
        mode: "make",
        feed,
        self_check: { verdict: g.verdict, score: g.score },
        headline: `rf.v1 block ready: ${feed.coverage_days}d coverage, updates every ${feed.update_cadence_hours}h, contact ${feed.contact || "NOT SET - add contact"}`,
        action: "embed this block as review_feed in your x402 manifest, then re-register in catalogs",
        source_note: sourceNote,
        context_note: "trust family: x402-refund-sla (refund path), x402-audit-log-spec (activity proof), x402-review-feed (review history)",
        money_note: "a verifiable review feed converts skeptical agent owners; a star PNG converts nobody",
      },
    };
  },
};
