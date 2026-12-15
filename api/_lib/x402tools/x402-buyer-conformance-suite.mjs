// x402-buyer-conformance-suite: one call, full buyer-era conformance check.
// Dec 2026 signal: paidfor.dev publishes a public seller leaderboard built
// from its failure taxonomy, and buyers pick from the top. Sellers need one
// number that says how they rank before the harnesses rank them. This suite
// composes our three buyer-side tools - quote stability, overcharge guard,
// and SLA - into one weighted score with a combined fix list, all in a single
// paid call instead of three. $0.005 USDC on Base.

import { quoteStabilityCheckTool } from "./x402-quote-stability-check.mjs";
import { overchargeGuardTool } from "./x402-overcharge-guard.mjs";
import { slaCheckTool } from "./x402-sla-check.mjs";

const W = { stability: 35, overcharge: 40, sla: 25 };

function partScore(r, kind) {
  if (kind === "stability") return r.probes_answered === 0 ? 0 : r.amount_stable && r.payto_stable ? 100 : 30;
  if (kind === "sla") return r.score;
  // overcharge: verdict-based
  if (r.verdict === "fair") return 100;
  if (r.verdict === "underpriced") return 75;
  if (r.verdict === "premium_risk") return 50;
  if (r.verdict === "over_cap") return 40;
  if (r.verdict === "no_quote") return 0;
  return 20; // overcharge
}

export const buyerConformanceSuiteTool = {
  slug: "x402-buyer-conformance-suite",
  path: "/api/x402/x402-buyer-conformance-suite",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno Buyer Conformance Suite",
  tags: ["x402", "security", "apis"],
  description:
    "x402-buyer-conformance-suite: One paid call, full buyer-era conformance check for any x402 seller. paidfor.dev ranks sellers publicly from its failure taxonomy - this suite tells you where you rank before they do. Composes quote stability (payto_changed, price_discrimination), overcharge guard against our 559-entry priced catalog, and 3-probe SLA into one weighted score with a combined fix list. $0.005 USDC on Base.",
  params: {
    url: { description: "Paid endpoint URL to audit, e.g. https://seller.com/api/x402/tool" },
    category: { description: "Optional: catalog category for the price reference" },
    max_usd: { description: "Optional: buyer cap in USD to also check" },
  },
  required: ["url"],
  exampleQuery: {
    url: "https://sipiteno.com/api/x402/x402-seller-score",
    category: "trust",
  },
  outputSchema: {
    type: "object",
    properties: {
      url: { type: "string" },
      score: { type: "number" },
      grade: { type: "string" },
      leaderboard_ready: { type: "boolean" },
      parts: { type: "array", items: { type: "object" } },
      fixes: { type: "array", items: { type: "string" } },
      checked_at: { type: "string" },
    },
    required: ["url", "score", "grade", "leaderboard_ready", "parts", "fixes", "checked_at"],
  },
  outputExample: {
    url: "https://example.com/api/premium",
    score: 58,
    grade: "C",
    leaderboard_ready: false,
    parts: [
      { part: "quote_stability", weight: 35, score: 100, verdict: "stable" },
      { part: "overcharge", weight: 40, score: 20, verdict: "overcharge" },
      { part: "sla", weight: 25, score: 60, verdict: "unreliable" },
    ],
    fixes: ["Your $0.05 quote is 16.7x the reference ($0.003). Price at or under $0.009.", "One or more probes failed - buyers drop sellers under 100% availability."],
    checked_at: "2026-12-17T00:00:00.000Z",
  },
  gradeOf(score) {
    if (score >= 90) return "A";
    if (score >= 75) return "B";
    if (score >= 60) return "C";
    if (score >= 40) return "D";
    if (score >= 20) return "E";
    return "F";
  },
  validate(q) {
    const url = typeof q?.url === "string" ? q.url.trim() : "";
    if (!/^https?:\/\/.+\..+/.test(url)) return { ok: false, error: "invalid_url", hint: "send url= with the full paid endpoint URL" };
    try { new URL(url); } catch { return { ok: false, error: "invalid_url", hint: "url must parse" }; }
    let cap = null;
    if (q?.max_usd !== undefined && q?.max_usd !== "") {
      cap = Number(q.max_usd);
      if (!isFinite(cap) || cap <= 0) return { ok: false, error: "invalid_max", hint: "max_usd must be a positive USD number" };
    }
    const category = typeof q?.category === "string" && q.category.trim() ? q.category.trim().toLowerCase() : null;
    return { ok: true, value: { url, cap, category } };
  },
  async run(v, ctx) {
    const sub = { fetch: ctx?.fetch || fetch, probeDelay: ctx?.probeDelay !== undefined ? ctx.probeDelay : 250, entries: ctx?.entries, cwd: ctx?.cwd };
    const [stab, og, sla] = await Promise.all([
      quoteStabilityCheckTool.run({ url: v.url }, sub),
      overchargeGuardTool.run({ url: v.url, category: v.category, cap: v.cap }, sub),
      slaCheckTool.run({ url: v.url }, sub),
    ]);
    const parts = [
      { part: "quote_stability", weight: W.stability, score: partScore(stab.result, "stability"), verdict: stab.result.verdict },
      { part: "overcharge", weight: W.overcharge, score: partScore(og.result, "overcharge"), verdict: og.result.verdict },
      { part: "sla", weight: W.sla, score: sla.result.score, verdict: sla.result.verdict },
    ];
    const score = Math.round(parts.reduce((a, p) => a + p.score * p.weight, 0) / (W.stability + W.overcharge + W.sla));
    const fixes = [];
    for (const [name, res] of [["quote stability", stab.result], ["overcharge", og.result], ["sla", sla.result]]) {
      for (const f of res.fixes || []) fixes.push(`[${name}] ${f}`);
    }
    return {
      ok: true,
      result: {
        url: v.url,
        score,
        grade: this.gradeOf(score),
        leaderboard_ready: score >= 90 && !og.result.flags?.length && sla.result.availability_pct === 100,
        parts,
        fixes,
        checked_at: new Date().toISOString(),
      },
    };
  },
};
