import { wrapFetch } from "../ssrf-guard.mjs";
// x402-quote-stability-check: hit a paid endpoint's 402 several times and
// verify the quote does not move. Dec 2026 signal: paidfor.dev's failure
// taxonomy (the niche's independent audit) flags sellers for payto_changed,
// price_discrimination and duplicate settlements - all visible as quote
// drift before anyone pays. A buyer harness re-reads quotes and treats
// instability as failure. This tool runs the same drift check on any paid
// URL: same amount and same payTo across probes, or the exact flag it trips.
// SaaS analog: price consistency monitoring. $0.002 USDC on Base.

const PROBES = 4;
const TIMEOUT_MS = 5000;

function extractQuote(text) {
  const out = { amount: null, payTo: null, raw: null };
  // x402 v2 PAYMENT-REQUIRED header is base64 JSON; body may also carry fields
  const b64 = /x-payment-required:\s*([A-Za-z0-9+/=]+)/i.exec(text);
  if (b64) {
    try {
      const j = JSON.parse(Buffer.from(b64[1], "base64").toString("utf8"));
      const acc = j?.accepts?.[0] || j;
      out.amount = acc?.maxAmountRequired ?? acc?.amount ?? null;
      out.payTo = acc?.payTo ?? null;
      out.raw = out.amount;
      return out;
    } catch { /* fall through to body */ }
  }
  try {
    const j = JSON.parse(text);
    const acc = j?.accepts?.[0] || j;
    out.amount = acc?.maxAmountRequired ?? acc?.amount ?? acc?.price ?? null;
    out.payTo = acc?.payTo ?? null;
  } catch { /* plain body */ }
  out.raw = out.amount;
  return out;
}

export const quoteStabilityCheckTool = {
  slug: "x402-quote-stability-check",
  path: "/api/x402/x402-quote-stability-check",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Quote Stability Check",
  tags: ["x402", "security", "apis"],
  description:
    "x402-quote-stability-check: Hit a paid endpoint's 402 four times and verify the quote holds. Buyer harnesses flag sellers for payto_changed, price_discrimination and duplicate settlements - all visible as quote drift before anyone pays. Returns the amounts and payTo seen across probes, a stability verdict, and the exact taxonomy flag each mismatch trips. $0.002 USDC on Base.",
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
      probes_answered: { type: "number" },
      amounts: { type: "array", items: { type: "string" } },
      paytos: { type: "array", items: { type: "string" } },
      amount_stable: { type: "boolean" },
      payto_stable: { type: "boolean" },
      flags: { type: "array", items: { type: "string" } },
      verdict: { type: "string" },
      fixes: { type: "array", items: { type: "string" } },
      checked_at: { type: "string" },
    },
    required: ["url", "probes_answered", "amounts", "paytos", "amount_stable", "payto_stable", "flags", "verdict", "fixes", "checked_at"],
  },
  outputExample: {
    url: "https://example.com/api/premium",
    probes_answered: 4,
    amounts: ["2000", "2000", "2500", "2000"],
    paytos: ["0xabc", "0xabc", "0xabc", "0xabc"],
    amount_stable: false,
    payto_stable: true,
    flags: ["price_discrimination"],
    verdict: "unstable_amount",
    fixes: ["The quoted amount changed between probes - buyer harnesses flag this as price_discrimination and treat it as a failure. Serve one deterministic price."],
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
    return { ok: true, value: { url } };
  },
  async run(v, ctx) {
    const _f = wrapFetch(ctx?.fetch || fetch);
    const amounts = [];
    const paytos = [];
    let answered = 0;
    for (let i = 0; i < PROBES; i++) {
      try {
        const res = await _f(v.url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
        const text = await res.text();
        const q = extractQuote(text);
        if (res.status === 402 && q.amount != null) {
          answered++;
          amounts.push(String(q.amount));
          paytos.push(String(q.payTo ?? "unknown"));
        }
      } catch { /* failed probe skipped */ }
      if (i < PROBES - 1 && ctx?.probeDelay !== 0) await new Promise(r => setTimeout(r, 250));
    }
    const amount_stable = answered > 0 && new Set(amounts).size === 1;
    const payto_stable = answered > 0 && new Set(paytos).size === 1;
    const flags = [];
    const fixes = [];
    if (!amount_stable && answered > 1) {
      flags.push("price_discrimination");
      fixes.push("The quoted amount changed between probes - buyer harnesses flag this as price_discrimination and treat it as a failure. Serve one deterministic price.");
    }
    if (!payto_stable && answered > 1) {
      flags.push("payto_changed");
      fixes.push("The payTo wallet changed between probes - buyer harnesses flag payto_changed as a fraud signal and stop paying. Pin one receiving wallet.");
    }
    if (answered === 0) {
      flags.push("not_paid");
      fixes.push("No payable 402 quote was returned on any probe - buyers classify this as not_paid. Check the endpoint answers GET with a 402 carrying amount and payTo.");
    } else if (answered < PROBES) {
      flags.push("slow");
      fixes.push("Some probes did not return a readable quote - intermittent 402s look like flakiness to buyer harnesses.");
    }
    let verdict = "unreachable";
    if (answered > 0) verdict = amount_stable && payto_stable ? "stable" : answered > 1 ? (amount_stable ? "unstable_payto" : "unstable_amount") : "insufficient";
    const score = answered === 0 ? 0 : Math.round((answered / PROBES) * 50) + ((amount_stable && payto_stable) ? 50 : 0);
    return {
      ok: true,
      result: {
        url: v.url,
        probes_answered: answered,
        amounts,
        paytos,
        amount_stable,
        payto_stable,
        flags,
        verdict,
        fixes,
        checked_at: new Date().toISOString(),
      },
    };
  },
};
