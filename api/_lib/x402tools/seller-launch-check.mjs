// seller-launch-check: paid BUNDLE endpoint. One call answers the job
// "is my x402 endpoint actually ready to take buyer money?" by running
// compat-check (live 402 challenge structure), listing-quality (draft score)
// and price-rank (category median/percentile) internally, returning ONE
// merged JSON with ready_to_launch and the top fixes. Fail closed: a part
// failure returns 424/502 and never settles. The price-rank part reads our
// own catalog snapshot; if it is unavailable, the bundle fails closed too.
// Free preview: /api/x402/seller-launch-check-preview runs compat-check only.
import { capFetchTimeout } from "./common.mjs";
import { compatCheckTool } from "./x402-compat-check.mjs";
import { listingQualityTool } from "./x402-listing-quality.mjs";
import { priceRankTool } from "./x402-price-rank.mjs";

async function runPart(label, tool, input, fetchImpl) {
  let out;
  try {
    const cv = tool.validate ? tool.validate(input) : { ok: true, value: input };
    if (!cv.ok) return { label, ok: false, status: 400, error: label + "_invalid_input", note: "Part rejected the input, so no payment was taken.", details: String(cv.hint || cv.error || "").slice(0, 140) };
    out = await Promise.resolve(tool.run(cv.value, { fetch: fetchImpl }));
  } catch (e) {
    return { label, ok: false, status: 502, error: label + "_error", details: String((e && e.message) || e).slice(0, 120) };
  }
  if (!out || out.ok !== true) {
    return { label, ok: false, status: (out && out.status) || 502, error: label + "_unavailable", note: (out && out.note) || "Part did not answer, so no payment was taken.", details: String((out && out.details) || (out && out.error) || "").slice(0, 140) };
  }
  return { label, ok: true, result: out.result };
}

export const sellerLaunchCheckTool = {
  slug: "seller-launch-check",
  path: "/api/x402/seller-launch-check",
  method: "GET",
  priceAtomic: 2490000,
  priceLabel: "2.49",
  serviceName: "Sipiteno Seller Launch Check",
  tags: ["x402", "selling", "launch", "pricing", "agents", "bundle"],
  description:
    "seller-launch-check: one go / no-go before you list a paid x402 endpoint. Runs compat-check (live unpaid 402 challenge structure and fields), listing-quality (name, description, price, example, tags scoring) and price-rank (your price vs the category median and p90) internally, then returns one merged JSON with ready_to_launch true/false and the top fixes ranked first. Find the reasons buyers bounce before they do. Fail closed: if a part cannot answer you get an error and are not charged. $2.49 USDC on Base. Preview: /api/x402/seller-launch-check-preview (compat-check part only).",
  params: {
    endpoint: { description: "Your live endpoint URL, e.g. https://you.example/api/tool" },
    name: { description: "Listing name as you plan to publish it" },
    description: { description: "Listing description as you plan to publish it" },
    price: { description: "Planned price in USD, e.g. 0.01" },
    category: { description: "Optional category for price ranking, e.g. data.crypto or infra" },
  },
  required: ["endpoint", "name", "description", "price"],
  exampleQuery: { endpoint: "https://sipiteno.com/api/x402/x402-catalog-stats", name: "x402 catalog stats", description: "One call returns the size, network and price distribution of the live x402 tool market.", price: "0.01", category: "data.market" },
  outputSchema: {
    type: "object",
    properties: {
      ready_to_launch: { type: "boolean" },
      verdict: { type: "string" },
      top_fixes: { type: "array" },
      checked_at: { type: "string" },
      parts: { type: "object" },
    },
    required: ["ready_to_launch", "verdict", "top_fixes", "checked_at", "parts"],
  },
  outputExample: {
    ready_to_launch: true,
    verdict: "go",
    top_fixes: ["add an example query so agents can call it first try"],
    checked_at: "2027-01-01T00:00:00.000Z",
    parts: { compat_check: {}, listing_quality: {}, price_rank: {} },
  },
  validate(q) {
    const endpoint = q && q.endpoint ? String(q.endpoint).trim() : "";
    const name = q && q.name ? String(q.name).trim() : "";
    const description = q && q.description ? String(q.description).trim() : "";
    const price = q && q.price !== undefined && q.price !== null ? Number(q.price) : NaN;
    if (!endpoint || !/^https?:\/\//i.test(endpoint)) return { ok: false, error: "invalid_endpoint", hint: "endpoint=https://you.example/api/tool" };
    if (!name || name.length < 3 || name.length > 120) return { ok: false, error: "invalid_name", hint: "3..120 characters" };
    if (!description || description.length < 20) return { ok: false, error: "invalid_description", hint: "at least 20 characters" };
    if (!Number.isFinite(price) || price <= 0 || price > 1000) return { ok: false, error: "invalid_price", hint: "price in USD, 0 < price <= 1000" };
    const category = q && q.category ? String(q.category).trim().toLowerCase() : null;
    return { ok: true, value: { endpoint, name, description, price, category } };
  },
  async run(v, { fetch: fetchImpl } = {}) {
    const c = this.validate(v);
    if (!c.ok) return { ok: false, status: 400, error: c.error, hint: c.hint, note: "no payment was taken" };
    const d = c.value;
    const fetchT = capFetchTimeout(fetchImpl || globalThis.fetch);
    const settled = await Promise.all([
      runPart("compat_check", compatCheckTool, { endpoint: d.endpoint }, fetchT),
      runPart("listing_quality", listingQualityTool, { name: d.name, description: d.description, price: String(d.price) }, fetchT),
      runPart("price_rank", priceRankTool, { ...(d.category ? { category: d.category } : {}), endpoint: d.endpoint, price: String(d.price) }, fetchT),
    ]);
    const parts = {};
    const top_fixes = [];
    for (const p of settled) {
      if (!p.ok) return { ok: false, status: p.status || 502, error: p.error, note: p.note || "A required part did not answer, so no payment was taken.", details: p.details };
      parts[p.label] = p.result;
    }

    const cc = parts.compat_check || {};
    if (cc.challenge_ok === false) {
      top_fixes.push((cc.verdict || "no valid 402 challenge") + (Array.isArray(cc.fixes) && cc.fixes.length ? " - fix: " + cc.fixes[0] : ""));
    } else if (Array.isArray(cc.fixes) && cc.fixes.length) {
      top_fixes.push(...cc.fixes.slice(0, 3));
    }
    const lq = parts.listing_quality || {};
    if (Array.isArray(lq.issues) && lq.issues.length) top_fixes.push(...lq.issues.slice(0, 3));
    const pr = parts.price_rank || {};
    if (pr.verdict) top_fixes.push("pricing: " + pr.verdict + (pr.median !== undefined && pr.median !== null ? " (category median " + pr.median + ", p90 " + pr.p90 + ")" : ""));

    const ready = cc.challenge_ok === true && (!lq.score || lq.score >= 60);
    return {
      ok: true,
      result: {
        endpoint: d.endpoint,
        ready_to_launch: ready,
        verdict: ready ? "go" : "not_yet",
        top_fixes: top_fixes.slice(0, 8),
        checked_at: new Date().toISOString(),
        parts,
        disclaimer: "Snapshot checks at call time from public signals and our own catalog data.",
      },
    };
  },
};

// Free preview: compat-check part only (reads the unpaid 402, never pays).
export async function serveSellerLaunchCheckPreview(req, res, deps = {}) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("CDN-Cache-Control", "no-store");
  res.setHeader("Vercel-CDN-Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  const raw = { ...(req.query || {}) };
  if (String(req.method || "GET").toUpperCase() === "POST") {
    const parsed = await (await import("../json-body.mjs")).parseJsonObjectBody(req, { allowEmpty: true });
    if (!parsed.ok) return res.status(parsed.status || 400).json({ ok: false, preview: true, charged: false, error: parsed.error || "invalid_body" });
    if (!parsed.empty) Object.assign(raw, parsed.value);
  }
  const endpoint = raw.endpoint ? String(raw.endpoint).trim() : "";
  if (!endpoint || !/^https?:\/\//i.test(endpoint)) {
    return res.status(400).json({ ok: false, preview: true, charged: false, error: "missing_endpoint", hint: "endpoint=https://you.example/api/tool", example_query: sellerLaunchCheckTool.exampleQuery });
  }
  const fetchT = capFetchTimeout((deps && deps.fetch) || globalThis.fetch);
  const p = await runPart("compat_check", compatCheckTool, { endpoint }, fetchT);
  if (!p.ok) return res.status(p.status || 502).json({ ok: false, preview: true, charged: false, error: p.error, note: p.note });
  return res.status(200).json({
    ok: true,
    preview: true,
    charged: false,
    result: {
      preview: true,
      part: "compat_check",
      result: p.result,
      note: "free preview runs compat-check only. The paid bundle adds listing-quality and price-rank and returns one go / no-go verdict.",
    },
  });
}
