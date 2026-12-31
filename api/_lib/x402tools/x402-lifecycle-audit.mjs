import { guardedFetch, wrapFetch } from "../ssrf-guard.mjs";
// x402-lifecycle-audit: seller-side self-audit of a paid x402 endpoint's
// payment lifecycle, inspired by Dec 2026 lifecycle-security research (RelPay).
// Five keyless bare GETs, no payment header sent:
//   1. bare GET answers 402 with a parseable challenge
//   2. two consecutive bare GETs quote the same amount+payTo (replay-stable
//      pricing - catches A/B charge manipulation and replay double-charges)
//   3. the -preview variant (same url with "-preview" appended to the trailing
//      path segment, e.g. /x402/<slug> -> /x402/<slug>-preview) returns 200
//      JSON with a "preview" or "error" key - the free tier must not be the
//      paid endpoint in disguise (silent data leak)
//   4. the challenge offers a support path (feedback field or howto mentioning
//      feedback or refund)
//   5. the challenge declares paymentHeader and facilitator
// Verdict: sound (5/5) / risky (charge, gate or leak failure) / partial
// (support or declaration gaps). Cached 5 min per URL.
// Charged $0.003 when the audit resolves. Preview at
// /api/x402/x402-lifecycle-audit-preview.

const TTL_MS = 5 * 60 * 1000;
let cache = { at: 0, byUrl: null };
export function _setCache(next) { cache = next ? { at: next.at, byUrl: next.byUrl } : { at: 0, byUrl: null }; }

function previewUrl(url) {
  try {
    const u = new URL(String(url));
    const segs = u.pathname.split("/");
    for (let i = segs.length - 1; i >= 0; i--) {
      if (segs[i]) { segs[i] = segs[i] + "-preview"; break; }
    }
    u.pathname = segs.join("/");
    return u.toString();
  } catch { return null; }
}

async function parseChallenge(res) {
  let raw = null;
  for (const h of ["payment-required", "x-payment-required"]) {
    const val = res.headers.get(h);
    if (val) { raw = val; break; }
  }
  if (raw) {
    try {
      const ch = JSON.parse(raw.trim().startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8"));
      if (ch && typeof ch === "object") return ch;
    } catch { /* fall through to body */ }
  }
  try {
    const b = await res.json();
    if (b && typeof b === "object") return b;
  } catch { /* no challenge */ }
  return null;
}

function termsOf(challenge) {
  const a = (challenge && challenge.accepts && challenge.accepts[0]) || null;
  if (!a) return null;
  return { amount: a.amount != null ? String(a.amount) : (a.maxAmountRequired != null ? String(a.maxAmountRequired) : null), payTo: a.payTo != null ? String(a.payTo) : null };
}

export const lifecycleAuditTool = {
  slug: "x402-lifecycle-audit",
  path: "/api/x402/x402-lifecycle-audit",
  method: "GET",
  priceAtomic: 3000,
  priceLabel: "0.003",
  serviceName: "Sipiteno x402 Lifecycle Audit",
  tags: ["x402", "security", "lifecycle", "audit", "sellers", "agents"],
  description:
    "x402-lifecycle-audit: seller-side self-audit of a paid x402 endpoint's payment lifecycle, inspired by Dec 2026 lifecycle-security research (RelPay). Five keyless bare GETs: 402 with a challenge, replay-stable pricing (same amount+payTo twice, no A/B double-charge), no paid-output leak in the -preview tier, a feedback/refund path, and paymentHeader+facilitator declared. Verdict: sound / partial / risky. $0.003 USDC on Base. Free preview at /api/x402/x402-lifecycle-audit-preview.",
  params: {
    url: { description: "paid x402 endpoint to audit, e.g. https://seller.com/api/x402/tool" },
  },
  required: ["url"],
  exampleQuery: { url: "https://sipiteno.com/api/x402/x402-hash" },
  outputSchema: {
    type: "object",
    properties: { url: { type: "string" }, checks: { type: "array" }, passed: { type: "number" }, verdict: { type: "string" }, "checked_at": { "type": "string" } },
    required: ["url", "checks", "passed", "verdict"],
  },
  outputExample: {
      "url": "https://sipiteno.com/api/x402/x402-hash",
      "checks": [
        { "id": "challenge_402", "ok": true, "detail": "HTTP 402 with a parsed challenge" },
        { "id": "replay_stable_pricing", "ok": true, "detail": "replay-stable: amount 2000 to 0xD9F5...3ef2 on both consecutive GETs" },
        { "id": "preview_no_leak", "ok": true, "detail": "-preview returned 200 JSON with a preview key (teaser, not the paid output)" },
        { "id": "support_path", "ok": true, "detail": "challenge offers a feedback/refund path" },
        { "id": "challenge_declarations", "ok": true, "detail": "challenge declares paymentHeader and facilitator" }
      ],
      "passed": 5,
      "verdict": "sound",
      "checked_at": "2026-12-15T10:00:00.000Z"
    },
  validate(q) {
    const url = String(q?.url || "").trim();
    if (!url) return { ok: false, error: "invalid_url", hint: "a paid x402 endpoint URL is required, e.g. https://seller.com/api/x402/tool" };
    if (!/^https?:\/\//i.test(url)) return { ok: false, error: "invalid_url", hint: "must be http(s)" };
    if (url.length > 500) return { ok: false, error: "invalid_url", hint: "url too long" };
    try { new URL(url); } catch { return { ok: false, error: "invalid_url", hint: "unparseable URL" }; }
    return { ok: true, value: { url } };
  },
  async run(v, { fetch: fetchImpl } = {}) {
    const _f = wrapFetch(fetchImpl || fetch);
    const now = Date.now();
    const hit = cache.byUrl instanceof Map ? cache.byUrl.get(v.url) : null;
    if (hit && now - hit.at < TTL_MS) return { ok: true, cached: true, result: hit.result };

    const opts = { headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" }, signal: AbortSignal.timeout(5000) };
    const checks = [];
    let challenge = null;

    // 1. bare GET answers 402 with a challenge
    let res1;
    try {
      res1 = await _f(v.url, opts);
    } catch (e) {
      return { ok: false, status: 502, error: "endpoint_unreachable", note: "no payment was taken", detail: String(e && e.message || e).slice(0, 120) };
    }
    if (res1.status === 402) {
      challenge = await parseChallenge(res1);
      checks.push(challenge
        ? { id: "challenge_402", ok: true, detail: "HTTP 402 with a parsed challenge" }
        : { id: "challenge_402", ok: false, detail: "HTTP 402 but the challenge is missing or unparseable" });
    } else {
      checks.push({ id: "challenge_402", ok: false, detail: "expected 402 on a bare GET, got HTTP " + res1.status + (res1.status < 400 ? " (answers without charging)" : "") });
    }

    // 2. replay-stable pricing: two consecutive bare GETs quote the same amount+payTo
    const t1 = termsOf(challenge);
    if (challenge && res1.status === 402) {
      let challenge2 = null, t2 = null;
      try {
        const res2 = await _f(v.url, opts);
        challenge2 = res2.status === 402 ? await parseChallenge(res2) : null;
        if (!challenge2) challenge2 = null;
      } catch { /* network hiccup counts as unstable evidence below */ }
      t2 = termsOf(challenge2);
      if (t1 && t2 && t1.amount === t2.amount && t1.payTo === t2.payTo) {
        checks.push({ id: "replay_stable_pricing", ok: true, detail: "replay-stable: amount " + t1.amount + " to " + String(t1.payTo || "").slice(0, 10) + "... on both consecutive GETs" });
      } else {
        checks.push({ id: "replay_stable_pricing", ok: false, detail: "double-charge risk: quotes differ on replay - call 1 amount " + (t1 && t1.amount) + " payTo " + (t1 && t1.payTo) + " vs call 2 amount " + (t2 && t2.amount) + " payTo " + (t2 && t2.payTo) });
      }
    } else {
      checks.push({ id: "replay_stable_pricing", ok: false, detail: "skipped: no 402 challenge from the first GET, nothing to replay" });
    }

    // 3. -preview tier exists and is a teaser, not the paid output in disguise
    const pUrl = previewUrl(v.url);
    if (pUrl) {
      try {
        const pr = await _f(pUrl, opts);
        if (pr.status !== 200) {
          checks.push({ id: "preview_no_leak", ok: false, detail: "-preview " + pUrl + " answered HTTP " + pr.status + ", expected 200 JSON" });
        } else {
          const pj = await pr.json().catch(() => null);
          if (!pj || typeof pj !== "object" || Array.isArray(pj)) {
            checks.push({ id: "preview_no_leak", ok: false, detail: "-preview returned 200 but not a JSON object" });
          } else if (!("preview" in pj) && !("error" in pj)) {
            checks.push({ id: "preview_no_leak", ok: false, detail: "-preview JSON has neither a preview nor an error key - free tier looks like the paid output (silent data leak)" });
          } else {
            checks.push({ id: "preview_no_leak", ok: true, detail: "-preview returned 200 JSON with a " + ("preview" in pj ? "preview" : "error") + " key (teaser, not the paid output)" });
          }
        }
      } catch (e) {
        checks.push({ id: "preview_no_leak", ok: false, detail: "-preview unreachable: " + String(e && e.message || e).slice(0, 80) });
      }
    } else {
      checks.push({ id: "preview_no_leak", ok: false, detail: "could not derive a -preview variant from " + v.url });
    }

    // 4. challenge offers a support path
    if (challenge) {
      const s = JSON.stringify(challenge).toLowerCase();
      if (s.includes("feedback") || s.includes("refund")) {
        checks.push({ id: "support_path", ok: true, detail: "challenge offers a feedback/refund path" });
      } else {
        checks.push({ id: "support_path", ok: false, detail: "no support affordance in the challenge: add a feedback field or a howto mentioning feedback or refund" });
      }
    } else {
      checks.push({ id: "support_path", ok: false, detail: "skipped: no challenge to inspect" });
    }

    // 5. challenge declares paymentHeader and facilitator
    if (challenge) {
      const s = JSON.stringify(challenge).toLowerCase();
      const hasHdr = s.includes("paymentheader");
      const hasFac = s.includes("facilitator");
      checks.push(hasHdr && hasFac
        ? { id: "challenge_declarations", ok: true, detail: "challenge declares paymentHeader and facilitator" }
        : { id: "challenge_declarations", ok: false, detail: "challenge missing declaration(s): " + [!hasHdr && "paymentHeader", !hasFac && "facilitator"].filter(Boolean).join(", ") });
    } else {
      checks.push({ id: "challenge_declarations", ok: false, detail: "skipped: no challenge to inspect" });
    }

    const passed = checks.filter((c) => c.ok).length;
    const severeFail = checks.some((c) => !c.ok && ["challenge_402", "replay_stable_pricing", "preview_no_leak"].includes(c.id));
    const verdict = severeFail ? "risky" : passed === checks.length ? "sound" : "partial";
    const result = { url: v.url, checks, passed, verdict, checked_at: new Date().toISOString() };
    if (!(cache.byUrl instanceof Map)) cache = { at: now, byUrl: new Map() };
    cache.byUrl.set(v.url, { at: now, result });
    return { ok: true, result };
  },
};
