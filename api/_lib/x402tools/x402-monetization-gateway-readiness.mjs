import { wrapFetch } from "../ssrf-guard.mjs";
// x402-monetization-gateway-readiness: check whether a paid endpoint is ready
// for Cloudflare Monetization Gateway (GA docs, Dec 2026). MG settles x402 v2
// via the PAYMENT-REQUIRED response header (Base64 JSON with accepts: CAIP-2
// network, asset, atomic integer amount, payTo, maxTimeoutSeconds). Many x402
// sellers serve classic body-only 402s that MG-style buyers skip. Deterministic
// probe + grade 0-100 with a fix list. $0.003 USDC on Base.

export const mgReadinessTool = {
  slug: "x402-monetization-gateway-readiness",
  path: "/api/x402/x402-monetization-gateway-readiness",
  method: "GET",
  priceAtomic: 3000,
  priceLabel: "0.003",
  serviceName: "Sipiteno Monetization Gateway Readiness",
  tags: ["x402", "security", "apis"],
  description:
    "x402-monetization-gateway-readiness: Check whether a paid endpoint is ready for Cloudflare Monetization Gateway buyers. Probes your URL for a 402 and grades the payment challenge: PAYMENT-REQUIRED header with Base64 JSON, x402 version 2, accepts scheme exact or upto, CAIP-2 network, atomic integer amount, payTo wallet, maxTimeoutSeconds. Classic body-only 402s score lower with an upgrade fix. Score 0-100 plus fixes. $0.003 USDC on Base.",
  params: {
    url: { description: "Paid endpoint URL to probe, e.g. https://seller.com/api/x402/tool" },
  },
  required: ["url"],
  exampleQuery: {
    url: "https://sipiteno.com/api/x402/x402-seller-score",
  },
  outputSchema: {
    type: "object",
    properties: {
      url: { type: "string" },
      status: { type: "number" },
      score: { type: "number" },
      grade: { type: "string" },
      style: { type: "string" },
      checks: { type: "array", items: { type: "object" } },
      fixes: { type: "array", items: { type: "string" } },
      audited_at: { type: "string" },
    },
    required: ["url", "status", "score", "grade", "style", "checks", "fixes", "audited_at"],
  },
  outputExample: {
    url: "https://example.com/api/premium",
    status: 402,
    score: 55,
    grade: "C",
    style: "x402_classic",
    checks: [
      { key: "paid_402", present: true, weight: 20 },
      { key: "payment_required_header", present: false, weight: 30 },
      { key: "valid_accepts", present: true, weight: 25 },
      { key: "caip2_network", present: true, weight: 10 },
      { key: "atomic_amount", present: true, weight: 10 },
      { key: "max_timeout", present: false, weight: 5 },
    ],
    fixes: ["Serve the payment challenge in the PAYMENT-REQUIRED response header (Base64-encoded JSON) so Monetization Gateway buyers settle natively.", "Add maxTimeoutSeconds (>= 60) to each accept."],
    audited_at: "2026-12-16T12:00:00.000Z",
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
    if (!/^https?:\/\/.+\..+/.test(url)) return { ok: false, error: "invalid_url", hint: "send url= with the full paid endpoint URL, e.g. url=https://seller.com/api/x402/tool" };
    try { new URL(url); } catch { return { ok: false, error: "invalid_url", hint: "url must parse" }; }
    return { ok: true, value: { url } };
  },
  async run(v, ctx) {
    const _f = wrapFetch(ctx?.fetch || fetch);
    const defs = [
      { key: "paid_402", weight: 20 },
      { key: "payment_required_header", weight: 30 },
      { key: "valid_accepts", weight: 25 },
      { key: "caip2_network", weight: 10 },
      { key: "atomic_amount", weight: 10 },
      { key: "max_timeout", weight: 5 },
    ];
    const present = { paid_402: false, payment_required_header: false, valid_accepts: false, caip2_network: false, atomic_amount: false, max_timeout: false };
    const fixes = [];
    let status = 0;
    let challenge = null;
    let style = "none";
    try {
      const res = await _f(v.url, { redirect: "manual", signal: AbortSignal.timeout(5000) });
      status = res.status;
      const header = res.headers?.get ? res.headers.get("payment-required") : null;
      if (status === 402) present.paid_402 = true;
      if (header) {
        try {
          challenge = JSON.parse(Buffer.from(header, "base64").toString("utf8"));
          present.payment_required_header = !!(challenge && Array.isArray(challenge.accepts));
          if (present.payment_required_header) style = "mg_native";
        } catch { /* non-b64 header */ }
      }
      if (!challenge && status === 402) {
        const body = await res.text().catch(() => "");
        try {
          const j = JSON.parse(body);
          const acc = j.accepts || (j.error === "payment_required" && j.accepts) || null;
          if (Array.isArray(acc) && acc.length) { challenge = { x402Version: j.x402Version, accepts: acc }; style = "x402_classic"; }
        } catch { /* html or text 402 */ }
      }
    } catch { /* unreachable */ }
    const accepts = challenge && Array.isArray(challenge.accepts) ? challenge.accepts : [];
    if (accepts.length) {
      present.valid_accepts = accepts.every(a => a && ["exact", "upto"].includes(String(a.scheme)) && String(a.payTo || "").length > 10);
      const nets = accepts.map(a => String(a.network || ""));
      present.caip2_network = nets.every(n => /^[a-z][a-z0-9]*:[A-Za-z0-9\-]+$/.test(n)) && nets.length > 0;
      present.atomic_amount = accepts.every(a => /^\d+$/.test(String(a.amount)) && Number(a.amount) > 0);
      present.max_timeout = accepts.every(a => Number(a.maxTimeoutSeconds) >= 60);
    }
    const fixText = {
      payment_required_header: "Serve the payment challenge in the PAYMENT-REQUIRED response header (Base64-encoded JSON) so Monetization Gateway buyers settle natively.",
      valid_accepts: "Make every entry in accepts use scheme exact or upto with a valid payTo wallet.",
      caip2_network: "Write network in CAIP-2 form, e.g. eip155:8453 for Base.",
      atomic_amount: "Send amount as an atomic integer string (USDC cents of a cent: 0.003 USDC = 3000).",
      max_timeout: "Add maxTimeoutSeconds (>= 60) to each accept.",
      paid_402: "Endpoint did not answer 402 - Monetization Gateway can only wrap resources that charge.",
    };
    let score = 0;
    const checks = defs.map(d => {
      if (present[d.key]) { score += d.weight; } else { fixes.push(fixText[d.key]); }
      return { key: d.key, present: present[d.key], weight: d.weight };
    });
    return {
      ok: true,
      result: {
        url: v.url,
        status,
        score,
        grade: this.gradeOf(score),
        style,
        checks,
        fixes,
        audited_at: new Date().toISOString(),
      },
    };
  },
};
