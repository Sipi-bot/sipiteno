import { wrapFetch } from "../ssrf-guard.mjs";
// x402-overcharge-guard: catch the overcharge flag before a buyer harness
// does. paidfor.dev - the niche's independent audit - classifies any paid
// call whose quote exceeds a reference price as `overcharge`, a headline
// failure that costs the seller future buyers. Reference prices are hard to
// get: we run the largest open priced-catalog of x402 tools (558 entries with
// real per-call prices), so this tool reads the live 402 quote and benchmarks
// it against the category median from our own snapshot. Deterministic, no
// payment needed. SaaS analog: price fairness auditing. $0.002 USDC on Base.

const TIMEOUT_MS = 5000;

function extractAmount(text) {
  const b64 = /x-payment-required:\s*([A-Za-z0-9+/=]+)/i.exec(text);
  if (b64) {
    try {
      const j = JSON.parse(Buffer.from(b64[1], "base64").toString("utf8"));
      const acc = j?.accepts?.[0] || j;
      const a = acc?.maxAmountRequired ?? acc?.amount ?? null;
      if (a != null) return String(a);
    } catch { /* fall through */ }
  }
  try {
    const j = JSON.parse(text);
    const acc = j?.accepts?.[0] || j;
    const a = acc?.maxAmountRequired ?? acc?.amount ?? acc?.price ?? null;
    if (a != null) return String(a);
  } catch { /* plain body */ }
  return null;
}

function median(arr) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const i = Math.floor((s.length - 1) / 2);
  return s.length % 2 ? s[i] : (s[i] + s[i + 1]) / 2;
}

export const overchargeGuardTool = {
  slug: "x402-overcharge-guard",
  path: "/api/x402/x402-overcharge-guard",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Overcharge Guard",
  tags: ["x402", "security", "apis"],
  description:
    "x402-overcharge-guard: Catch the overcharge flag before a buyer harness does. paidfor.dev classifies any call priced above a reference price as overcharge - a headline seller failure. This tool reads your live 402 quote and benchmarks it against the category median from our 558-entry priced catalog. Send url= and optionally category= or max_usd=. Returns your quote, the reference, the multiple, verdict and fixes. $0.002 USDC on Base.",
  params: {
    url: { description: "Paid endpoint URL whose 402 quote to check" },
    category: { description: "Optional: catalog category for the reference median" },
    max_usd: { description: "Optional: your own hard cap in USD to also check against" },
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
      quote_usd: { type: "number" },
      reference_usd: { type: "number" },
      reference_basis: { type: "string" },
      multiple_of_reference: { type: "number" },
      your_cap_usd: { type: ["number", "null"] },
      verdict: { type: "string" },
      flags: { type: "array", items: { type: "string" } },
      fixes: { type: "array", items: { type: "string" } },
      checked_at: { type: "string" },
    },
    required: ["url", "quote_usd", "reference_usd", "reference_basis", "multiple_of_reference", "your_cap_usd", "verdict", "flags", "fixes", "checked_at"],
  },
  outputExample: {
    url: "https://example.com/api/premium",
    quote_usd: 0.05,
    reference_usd: 0.003,
    reference_basis: "category median from 8 catalog entries",
    multiple_of_reference: 16.7,
    your_cap_usd: 0.05,
    verdict: "overcharge",
    flags: ["overcharge"],
    fixes: ["Your $0.05 quote is 16.7x the category median ($0.003). Buyer harnesses log this as overcharge. Either add visible premium value or price at or under $0.009 (3x median)."],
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
    const _f = wrapFetch(ctx?.fetch || fetch);
    const fs = await import("node:fs");
    const path = await import("node:path");
    // reference prices from our own catalog snapshot (entries or remote)
    let entries = Array.isArray(ctx?.entries) ? ctx.entries : [];
    let snapErr = false;
    if (!entries.length) {
      try {
        const local = JSON.parse(fs.readFileSync(path.join(ctx?.cwd || process.cwd(), "public/data/x402-price-snapshot.json"), "utf8"));
        entries = local.entries || [];
      } catch {
        snapErr = true;
        try {
          const res = await _f("https://sipiteno.com/data/x402-price-snapshot.json", { signal: AbortSignal.timeout(5000) });
          entries = (await res.json()).entries || [];
        } catch { /* no reference available */ }
      }
    }
    const cat = v.category;
    const pool = cat ? entries.filter(e => e.category === cat) : [];
    const basis = pool.length
      ? `category median from ${pool.length} catalog entries`
      : `whole-catalog median from ${entries.length} entries`;
    const prices = (pool.length ? pool : entries).map(e => e.price_usd);
    const reference_usd = median(prices);

    // read the live quote
    let quote_usd = null;
    let no402 = false;
    try {
      const res = await _f(v.url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      const text = await res.text();
      if (res.status === 402) {
        const a = extractAmount(text);
        if (a != null) quote_usd = Number(a) / 1e6;
      } else no402 = true;
    } catch { no402 = true; }

    const flags = [];
    const fixes = [];
    let verdict = "no_quote";
    let multiple = null;
    let score = 0;
    if (quote_usd != null && reference_usd > 0) {
      multiple = Math.round((quote_usd / reference_usd) * 100) / 100;
      if (multiple > 10) {
        verdict = "overcharge";
        flags.push("overcharge");
        fixes.push(`Your $${quote_usd} quote is ${multiple}x the reference ($${reference_usd}). Buyer harnesses log this as overcharge - a headline failure. Either add visible premium value or price at or under $${(reference_usd * 3).toFixed(3)} (3x reference).`);
        score = 20;
      } else if (multiple > 3) {
        verdict = "premium_risk";
        flags.push("overcharge_risk");
        fixes.push(`$${quote_usd} is ${multiple}x the reference ($${reference_usd}). Some harnesses flag above 3x. Add visible premium value or consider $${(reference_usd * 3).toFixed(3)}.`);
        score = 50;
      } else if (multiple < 0.1) {
        verdict = "underpriced";
        fixes.push(`$${quote_usd} is far below the reference ($${reference_usd}). Not a failure, but you are leaving money on the table.`);
        score = 75;
      } else {
        verdict = "fair";
        score = 100;
      }
      if (v.cap != null && quote_usd > v.cap) {
        flags.push("buyer_cap_exceeded");
        fixes.push(`Your quote $${quote_usd} exceeds the stated buyer cap of $${v.cap} - harnesses with a cap skip or abort here.`);
        verdict = verdict === "fair" ? "over_cap" : verdict;
        score = Math.min(score, 40);
      }
    } else if (quote_usd == null) {
      fixes.push(no402
        ? "No readable 402 quote was returned - buyers cannot benchmark a quote they never see. Answer GET with a 402 carrying maxAmountRequired."
        : "No readable 402 quote was returned.");
      if (snapErr && !entries.length) fixes.push("Reference snapshot was unavailable - result is a fail-open check, re-run later.");
    }
    return {
      ok: true,
      result: {
        url: v.url,
        quote_usd,
        reference_usd: Number(reference_usd.toFixed(4)),
        reference_basis: basis,
        multiple_of_reference: multiple,
        your_cap_usd: v.cap,
        verdict,
        flags,
        fixes,
        checked_at: new Date().toISOString(),
      },
    };
  },
};
