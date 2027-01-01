// store-buy-check: paid BUNDLE endpoint. One call answers the job "is this
// online store safe for my shopping agent to buy from?" by running store
// policy answers (six checkout questions from the store's own Shopify data),
// a checkout trust audit, a social-proof audit and domain trust internally,
// and returning ONE merged JSON with a safe_to_buy verdict.
// Fail closed: if a required part fails, return 424/502 and never settle.
// Free preview: /api/x402/store-buy-check-preview runs store policy answers
// only, under the shared -preview rate limit.
import { capFetchTimeout } from "./common.mjs";
import { storePolicyTool } from "./store-policy.mjs";
import { checkoutTrustAuditTool } from "./checkout-trust-audit.mjs";
import { storeSocialProofAuditTool } from "./store-social-proof-audit.mjs";
import { domainTrustTool } from "./domain-trust.mjs";

function hostOf(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.hostname.toLowerCase();
  } catch {
    return null;
  }
}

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

export const storeBuyCheckTool = {
  slug: "store-buy-check",
  path: "/api/x402/store-buy-check",
  method: "GET",
  priceAtomic: 2990000,
  priceLabel: "2.99",
  serviceName: "Sipiteno Store Buy Check",
  tags: ["shopping", "checkout", "trust", "fraud", "agents", "bundle"],
  description:
    "store-buy-check: one safe-to-buy verdict before your shopping agent pays a store. Runs six checkout policy answers from the store's own data (shipping, returns, contact), a checkout trust audit, a social-proof audit and domain trust internally, then returns one merged JSON with safe_to_buy true/false, the reasons that matter and the part results. A missing returns policy or fresh domain with no reviews shows up before the card is charged, not after. Fail closed: if a part cannot answer you get an error and are not charged. $2.99 USDC on Base. Preview: /api/x402/store-buy-check-preview (store policy answers only).",
  params: {
    url: { description: "Store URL, e.g. https://mudwtr.com/" },
  },
  required: ["url"],
  exampleQuery: { url: "https://mudwtr.com/" },
  outputSchema: {
    type: "object",
    properties: {
      safe_to_buy: { type: "boolean" },
      verdict: { type: "string" },
      reasons: { type: "array" },
      checked_at: { type: "string" },
      parts: { type: "object" },
    },
    required: ["safe_to_buy", "verdict", "reasons", "checked_at", "parts"],
  },
  outputExample: {
    safe_to_buy: true,
    verdict: "safe",
    reasons: ["returns policy published", "contact page reachable"],
    checked_at: "2027-01-01T00:00:00.000Z",
    parts: { store_policy: {}, checkout_trust: {}, social_proof: {}, domain_trust: {} },
  },
  validate(q) {
    const url = q && q.url ? String(q.url).trim() : "";
    if (!url || !/^https?:\/\//i.test(url)) return { ok: false, error: "invalid_url", hint: "url=https://store.example/" };
    const host = hostOf(url);
    if (!host || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) return { ok: false, error: "invalid_host", hint: "absolute http(s) URL" };
    return { ok: true, value: { url, domain: host } };
  },
  async run(v, { fetch: fetchImpl } = {}) {
    const c = this.validate(v);
    if (!c.ok) return { ok: false, status: 400, error: c.error, hint: c.hint, note: "no payment was taken" };
    const d = c.value;
    const fetchT = capFetchTimeout(fetchImpl || globalThis.fetch);
    const settled = await Promise.all([
      runPart("store_policy", storePolicyTool, { domain: d.domain }, fetchT),
      runPart("checkout_trust", checkoutTrustAuditTool, { url: d.url }, fetchT),
      runPart("social_proof", storeSocialProofAuditTool, { url: d.url }, fetchT),
      runPart("domain_trust", domainTrustTool, { domain: d.domain }, fetchT),
    ]);
    const parts = {};
    const reasons = [];
    let safe = true;
    for (const p of settled) {
      if (!p.ok) return { ok: false, status: p.status || 502, error: p.error, note: p.note || "A required part did not answer, so no payment was taken.", details: p.details };
      parts[p.label] = p.result;
    }

    const sp = parts.store_policy || {};
    if (sp.verdict_label) reasons.push("store policy: " + sp.verdict_label + (sp.score !== undefined ? " (score " + sp.score + ")" : ""));
    const missing = Array.isArray(sp.answers) ? sp.answers.filter((a) => a.verdict === "missing").map((a) => a.key) : [];
    if (missing.length >= 3) {
      safe = false;
      reasons.push("checkout answers missing: " + missing.slice(0, 4).join(", "));
    }
    const ct = parts.checkout_trust || {};
    if (ct.verdict) {
      const risky = /risky|fail|block/i.test(String(ct.verdict));
      if (risky) {
        safe = false;
        reasons.push("checkout trust: " + ct.verdict);
      } else {
        reasons.push("checkout trust: " + ct.verdict + (ct.score !== undefined ? " (score " + ct.score + ")" : ""));
      }
    }
    const soc = parts.social_proof || {};
    if (soc.verdict) reasons.push("social proof: " + soc.verdict + (soc.score !== undefined ? " (score " + soc.score + ")" : ""));
    const dt = parts.domain_trust || {};
    if (dt.verdict === "block" || (dt.flags && dt.flags.block)) {
      safe = false;
      reasons.push("domain trust: " + (dt.verdict || "block"));
    } else if (dt.age_days !== undefined && dt.age_days < 90) {
      if (safe && soc.score !== undefined && Number(soc.score) < 50) {
        safe = false;
        reasons.push("domain is " + dt.age_days + " days old with weak social proof");
      } else {
        reasons.push("domain is " + dt.age_days + " days old - fine for a purchase, not for a subscription");
      }
    }
    if (safe && !reasons.length) reasons.push("no blocking signal found in the parts above");

    return {
      ok: true,
      result: {
        url: d.url,
        safe_to_buy: safe,
        verdict: safe ? "safe" : "do_not_buy",
        reasons,
        checked_at: new Date().toISOString(),
        parts,
        disclaimer: "One moment-in-time check from the store's own published data and public signals.",
      },
    };
  },
};

// Free preview: store policy answers only.
export async function serveStoreBuyCheckPreview(req, res, deps = {}) {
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
  const rawUrl = raw.url ? String(raw.url).trim() : "";
  const domain = rawUrl ? hostOf(rawUrl) : null;
  if (!domain) {
    return res.status(400).json({ ok: false, preview: true, charged: false, error: "missing_url", hint: "url=https://store.example/", example_query: storeBuyCheckTool.exampleQuery });
  }
  const fetchT = capFetchTimeout((deps && deps.fetch) || globalThis.fetch);
  const p = await runPart("store_policy", storePolicyTool, { domain }, fetchT);
  if (!p.ok) return res.status(p.status || 502).json({ ok: false, preview: true, charged: false, error: p.error, note: p.note });
  return res.status(200).json({
    ok: true,
    preview: true,
    charged: false,
    result: {
      preview: true,
      part: "store_policy",
      result: p.result,
      note: "free preview runs the store policy answers only. The paid bundle adds checkout trust, social proof and domain trust and returns one safe_to_buy verdict.",
    },
  });
}
