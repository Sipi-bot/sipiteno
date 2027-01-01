// pay-guard: paid BUNDLE endpoint. One call answers the job "is this paid
// API/endpoint safe for my agent to pay right now?" by running preflight
// (live unpaid 402 challenge read), trust-check (public signals: age,
// facilitator, directories) and a security.txt audit of the endpoint's host
// internally, and returning ONE merged JSON with safe_to_pay yes/no.
// Fail closed: if a required part fails, return 424/502 and never settle.
// Free preview: /api/x402/pay-guard-preview runs preflight only.
import { capFetchTimeout } from "./common.mjs";
import { preflightTool } from "./preflight.mjs";
import { endpointTrustTool } from "./endpoint-trust.mjs";
import { securityTxtAuditTool } from "./security-txt-audit.mjs";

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

export const payGuardTool = {
  slug: "pay-guard",
  path: "/api/x402/pay-guard",
  method: "GET",
  priceAtomic: 1990000,
  priceLabel: "1.99",
  serviceName: "Sipiteno Pay Guard",
  tags: ["payments", "x402", "trust", "preflight", "agents", "bundle"],
  description:
    "pay-guard: one safe-to-pay decision before your agent sends money to a paid API. Runs preflight (reads the live unpaid 402 challenge, never pays), trust-check (public signals: domain age, facilitator, directory presence) and a security.txt audit of the host internally, then returns one merged JSON with safe_to_pay true/false, the payment challenge terms and the part results. Your agent pays a stranger's API only after the guard says yes. Fail closed: if a part cannot answer you get an error and are not charged. $1.99 USDC on Base. Preview: /api/x402/pay-guard-preview (preflight part only).",
  params: {
    url: { description: "Paid endpoint URL to guard, e.g. https://seller.example/api/v1/tool" },
    max_usd: { description: "Optional price ceiling in USD; flags endpoints above it" },
  },
  required: ["url"],
  exampleQuery: { url: "https://sipiteno.com/api/x402/fx-rate" },
  outputSchema: {
    type: "object",
    properties: {
      safe_to_pay: { type: "boolean" },
      verdict: { type: "string" },
      reasons: { type: "array" },
      checked_at: { type: "string" },
      parts: { type: "object" },
    },
    required: ["safe_to_pay", "verdict", "reasons", "checked_at", "parts"],
  },
  outputExample: {
    safe_to_pay: true,
    verdict: "safe",
    reasons: ["live 402 challenge well-formed", "price within ceiling"],
    checked_at: "2027-01-01T00:00:00.000Z",
    parts: { preflight: {}, trust_check: {}, security_txt: {} },
  },
  validate(q) {
    const url = q && q.url ? String(q.url).trim() : "";
    if (!url) return { ok: false, error: "missing_url", hint: "url=https://seller.example/api/v1/tool" };
    if (!/^https?:\/\//i.test(url)) return { ok: false, error: "invalid_url", hint: "must be an absolute http(s) URL" };
    const maxUsd = q && q.max_usd !== undefined && q.max_usd !== null && String(q.max_usd).trim() !== "" ? Number(q.max_usd) : null;
    if (maxUsd !== null && (!Number.isFinite(maxUsd) || maxUsd <= 0 || maxUsd > 1000)) return { ok: false, error: "invalid_max_usd", hint: "max_usd must be a positive number up to 1000" };
    return { ok: true, value: { url, maxUsd } };
  },
  async run(v, { fetch: fetchImpl } = {}) {
    const c = this.validate(v);
    if (!c.ok) return { ok: false, status: 400, error: c.error, hint: c.hint, note: "no payment was taken" };
    const d = c.value;
    const fetchT = capFetchTimeout(fetchImpl || globalThis.fetch);
    const host = hostOf(d.url);
    const settled = await Promise.all([
      runPart("preflight", preflightTool, { url: d.url, ...(d.maxUsd !== null ? { maxUsd: d.maxUsd } : {}) }, fetchT),
      runPart("trust_check", endpointTrustTool, { url: d.url, ...(d.maxUsd !== null ? { maxUsd: d.maxUsd } : {}) }, fetchT),
      host ? runPart("security_txt", securityTxtAuditTool, { domain: host }, fetchT) : Promise.resolve({ label: "security_txt", ok: true, result: { present: false, note: "host could not be parsed" } }),
    ]);
    const parts = {};
    const reasons = [];
    let safe = true;
    for (const p of settled) {
      if (!p.ok) return { ok: false, status: p.status || 502, error: p.error, note: p.note || "A required part did not answer, so no payment was taken.", details: p.details };
      parts[p.label] = p.result;
    }

    const pf = parts.preflight || {};
    if (pf.verdict && String(pf.verdict).toLowerCase().includes("fail")) {
      safe = false;
      reasons.push("preflight: " + pf.verdict);
    } else if (pf.verdict) {
      reasons.push("preflight: " + pf.verdict);
    }
    const tc = parts.trust_check || {};
    if (tc.verdict) {
      const risky = /risky|untrusted|block/i.test(String(tc.verdict));
      if (risky) {
        safe = false;
        reasons.push("trust-check: " + tc.verdict);
      } else {
        reasons.push("trust-check: " + tc.verdict + (tc.score !== undefined ? " (score " + tc.score + ")" : ""));
      }
    }
    if (d.maxUsd !== null && tc.payment && tc.payment.price_usd !== undefined && Number(tc.payment.price_usd) > d.maxUsd) {
      safe = false;
      reasons.push("price " + tc.payment.price_usd + " USD exceeds your ceiling " + d.maxUsd);
    } else if (tc.payment && tc.payment.price_usd !== undefined) {
      reasons.push("advertised price: " + tc.payment.price_usd + " USD" + (tc.payment.pay_to ? " to " + String(tc.payment.pay_to).slice(0, 10) + "..." : ""));
    }
    const st = parts.security_txt || {};
    if (st.present === false) reasons.push("security.txt: missing on host - not a blocker, but treat first payments as untrusted");
    if (safe && reasons.length < 2) reasons.push("no blocking signal found in the parts above");

    return {
      ok: true,
      result: {
        url: d.url,
        safe_to_pay: safe,
        verdict: safe ? "safe" : "do_not_pay",
        reasons,
        checked_at: new Date().toISOString(),
        parts,
        disclaimer: "One moment-in-time check from public signals. It does not guarantee the seller's behavior after payment.",
      },
    };
  },
};

// Free preview: preflight part only (reads the unpaid 402, never pays).
export async function servePayGuardPreview(req, res, deps = {}) {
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
  const url = raw.url ? String(raw.url).trim() : "";
  if (!url || !/^https?:\/\//i.test(url)) {
    return res.status(400).json({ ok: false, preview: true, charged: false, error: "missing_url", hint: "url=https://seller.example/api/v1/tool", example_query: payGuardTool.exampleQuery });
  }
  const fetchT = capFetchTimeout((deps && deps.fetch) || globalThis.fetch);
  const p = await runPart("preflight", preflightTool, { url }, fetchT);
  if (!p.ok) return res.status(p.status || 502).json({ ok: false, preview: true, charged: false, error: p.error, note: p.note });
  return res.status(200).json({
    ok: true,
    preview: true,
    charged: false,
    result: {
      preview: true,
      part: "preflight",
      result: p.result,
      note: "free preview runs preflight only. The paid bundle adds trust-check and a security.txt audit and returns one safe_to_pay verdict.",
    },
  });
}
