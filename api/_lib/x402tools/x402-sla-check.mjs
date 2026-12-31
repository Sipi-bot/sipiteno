import { wrapFetch } from "../ssrf-guard.mjs";
// x402-sla-check: probe a paid endpoint three times and grade its agent-facing
// reliability. Dec 2026 signal: buyers run automated test-buys and publish
// vendor trust lists (Lumi Trades), and SLA/uptime reports decide which LLM
// APIs agents pick. A seller that answers slowly or drops requests loses
// buyers before price matters. Deterministic: availability %, per-probe
// latency, p50/p95, verdict with fixes. SaaS analog: UptimeRobot / DotCom
// Monitor. $0.002 USDC on Base.

const PROBES = 3;
const TIMEOUT_MS = 5000;

export const slaCheckTool = {
  slug: "x402-sla-check",
  path: "/api/x402/x402-sla-check",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno SLA Check",
  tags: ["x402", "security", "apis"],
  description:
    "x402-sla-check: Probe any paid endpoint three times and grade its agent-facing reliability: availability percent, latency per probe, p50 and p95, plus a verdict with fixes. Buyers run automated test-buys and publish vendor trust lists - a slow or dropping endpoint loses agents before price matters. Works on any URL that answers with 402 or a valid paid response. $0.002 USDC on Base.",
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
      probes: { type: "number" },
      answered: { type: "number" },
      failed_probes: { type: "number" },
      availability_pct: { type: "number" },
      latencies_ms: { type: "array", items: { type: "number" } },
      failed_probes: { type: "number" },
      p50_ms: { type: "number" },
      p95_ms: { type: "number" },
      score: { type: "number" },
      grade: { type: "string" },
      verdict: { type: "string" },
      fixes: { type: "array", items: { type: "string" } },
      checked_at: { type: "string" },
    },
    required: ["url", "probes", "answered", "availability_pct", "latencies_ms", "p50_ms", "p95_ms", "score", "grade", "verdict", "fixes", "checked_at"],
  },
  outputExample: {
    url: "https://example.com/api/premium",
    probes: 3,
    answered: 2,
    availability_pct: 67,
    latencies_ms: [210, 340],
    failed_probes: 1,
    p50_ms: 210,
    p95_ms: 340,
    score: 67,
    grade: "D",
    verdict: "unreliable",
    fixes: ["One probe timed out or errored - buyers drop sellers under 100% availability on test-buys."],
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
    const latencies = [];
    let answered = 0;
    const fixes = [];
    for (let i = 0; i < PROBES; i++) {
      const t0 = Date.now();
      try {
        const res = await _f(v.url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
        const ms = Date.now() - t0;
        const status = res.status;
        // a paid endpoint answers 402; anything 2xx-4xx that is not a hang counts as answered
        if (status >= 200 && status < 500) { answered++; latencies.push(ms); }
      } catch { /* failed probe: no latency recorded */ }
      if (i < PROBES - 1 && ctx?.probeDelay !== 0) await new Promise(r => setTimeout(r, 300));
    }
    const okMs = latencies.filter(x => x != null).sort((a, b) => a - b);
    const availability_pct = Math.round((answered / PROBES) * 100);
    const pct = (arr, p) => {
      if (!arr.length) return 0;
      const i = Math.min(arr.length - 1, Math.ceil(arr.length * p) - 1);
      return arr[i];
    };
    const p50 = pct(okMs, 0.5);
    const p95 = pct(okMs, 0.95);
    // score: availability 60 pts, speed 40 pts (p50)
    let score = Math.round((answered / PROBES) * 60);
    if (answered === PROBES) {
      if (p50 <= 500) score += 40;
      else if (p50 <= 1500) score += 30;
      else if (p50 <= 3000) score += 20;
      else score += 10;
    }
    let verdict = "down";
    if (availability_pct === 100) verdict = p50 <= 1500 ? "reliable" : "slow";
    else if (availability_pct >= 67) verdict = "unreliable";
    else if (availability_pct > 0) verdict = "flaky";
    if (answered < PROBES) fixes.push("One or more probes timed out or errored - buyers drop sellers under 100% availability on test-buys.");
    if (answered === PROBES && p50 > 1500) fixes.push("Median latency above 1.5s - agents time out well before that on short calls; cache or precompute.");
    if (answered === PROBES && p50 >= 200 && p95 >= 5 * Math.max(p50, 1)) fixes.push("p95 is 5x the median - one probe is an outlier; check cold starts.");
    return {
      ok: true,
      result: {
        url: v.url,
        probes: PROBES,
        answered,
        failed_probes: PROBES - answered,
        availability_pct,
        latencies_ms: latencies,
        p50_ms: p50,
        p95_ms: p95,
        score,
        grade: this.gradeOf(score),
        verdict,
        fixes,
        checked_at: new Date().toISOString(),
      },
    };
  },
};
