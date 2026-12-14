// x402-registry-noise-index: how much of the ERC-8004 registry is dead weight?
// Reads the public Onchain Agent Intel pulse (raw registrations vs distinct agents
// vs live endpoints, per chain) and returns a buyer-side noise verdict.
// Verdicts: discovery_danger_zone / thin_market / healthy_market.
// The verified-payable gap is widening across every catalog; buyers deserve the number.

const PULSE = "https://api.onchainagentintel.io/v1/public/pulse";

// --- pure helpers (unit-tested) ---

export function pctOf(part, whole) {
  if (!Number.isFinite(part) || !Number.isFinite(whole) || whole <= 0) return null;
  return Math.round((part / whole) * 1000) / 10;
}

export function liveVerdict(liveRatioPct) {
  if (!Number.isFinite(liveRatioPct) || liveRatioPct < 0) return "thin_market";
  if (liveRatioPct < 10) return "discovery_danger_zone";
  if (liveRatioPct < 25) return "thin_market";
  return "healthy_market";
}

export function chainStats(raw, distinct, live) {
  const noisePct = pctOf(raw - distinct, raw);
  const liveRatioPct = pctOf(live, distinct);
  return {
    raw_registrations: raw,
    distinct_agents: distinct,
    live_endpoints: live,
    noise_pct: noisePct,
    live_ratio_pct: liveRatioPct,
    verdict: liveVerdict(liveRatioPct),
  };
}

export function verdictCopy(verdict, liveRatioPct, noisePct) {
  return {
    discovery_danger_zone: {
      money_note: `registry noise check: only ${liveRatioPct}% of distinct agents actually answer; ${noisePct}% of raw registrations are duplicates or bulk placeholders`,
      headline: "discovery_danger_zone: under 1 in 10 registered agents is live - discovery-first buying burns money",
      action: "demand a live probe of any endpoint before paying; never buy from an unverified catalog listing",
    },
    thin_market: {
      money_note: `registry noise check: ${liveRatioPct}% of distinct agents answer live; ${noisePct}% of raw registrations are junk or duplicates`,
      headline: "thin_market: about 1 in 10 registered agents is live - treat every listing as a claim until probed",
      action: "shortlist from discovery, but run a preflight or trust-ladder probe on each finalist before the first paid call",
    },
    healthy_market: {
      money_note: `registry noise check: ${liveRatioPct}% of distinct agents answer live; only ${noisePct}% of raw registrations are junk`,
      headline: "healthy_market: over 1 in 4 registered agents is live - discovery is workable",
      action: "discovery is viable here; still prefer endpoints that pass a live 402-challenge probe",
    },
  }[verdict];
}

// --- data read ---

async function fetchPulse() {
  const res = await fetch(PULSE, {
    headers: { "User-Agent": "sipiteno-x402-registry-noise-index/1.0", Accept: "application/json" },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) return null;
  return res.json();
}

export const registryNoiseIndexTool = {
  slug: "x402-registry-noise-index",
  path: "/api/x402/x402-registry-noise-index",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Registry Noise Index",
  tags: ["agent-tools", "trust", "erc-8004"],
  description:
    "x402-registry-noise-index How much of the ERC-8004 agent registry is dead weight? Live read: raw registrations vs distinct agents vs actually-live endpoints, overall and per chain, with a buyer-side verdict: discovery_danger_zone / thin_market / healthy_market. Every catalog counts listings; almost nobody counts the junk. Know the noise before you trust a discovery listing. $0.002 on Base. Preview at the -preview URL.",
  params: {},
  required: [],
  exampleQuery: {},
  outputSchema: { type: "object", properties: { verdict: { type: "string" }, noise_pct: { type: "number" }, live_ratio_pct: { type: "number" }, "raw_registrations": { "type": "number" }, "distinct_agents": { "type": "number" }, "live_endpoints": { "type": "number" }, "chains": { "type": "object" }, "source_updated_at": { "type": "string" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } }, required: ["verdict"] },
  outputExample: {
      "verdict": "thin_market",
      "raw_registrations": 1293074,
      "distinct_agents": 27556,
      "live_endpoints": 2819,
      "noise_pct": 97.9,
      "live_ratio_pct": 10.2,
      "chains": {
        "base": {
          "raw_registrations": 1236123,
          "distinct_agents": 24236,
          "live_endpoints": 1360,
          "noise_pct": 98,
          "live_ratio_pct": 5.6,
          "verdict": "discovery_danger_zone"
        },
        "eth": {
          "raw_registrations": 56951,
          "distinct_agents": 3320,
          "live_endpoints": 1459,
          "noise_pct": 94.2,
          "live_ratio_pct": 43.9,
          "verdict": "healthy_market"
        }
      },
      "source_updated_at": "2026-12-14T12:07:08Z",
      "money_note": "registry noise check: 10.2% of distinct agents answer live; 97.9% of raw registrations are junk or duplicates",
      "headline": "thin_market: about 1 in 10 registered agents is live - treat every listing as a claim until probed",
      "action": "shortlist from discovery, but run a preflight or trust-ladder probe on each finalist before the first paid call"
    },
  validate() {
    return { ok: true, value: {} };
  },
  async run(v, { fetchImpl = fetch } = {}) {
    let pulse = null;
    try {
      const res = await fetchImpl(PULSE, {
        headers: { "User-Agent": "sipiteno-x402-registry-noise-index/1.0", Accept: "application/json" },
        signal: AbortSignal.timeout(12000),
      });
      if (res.ok) pulse = await res.json();
    } catch { pulse = null; }
    if (!pulse || !pulse.total || !pulse.chains) {
      return {
        ok: true,
        result: {
          verdict: "thin_market",
          noise_pct: null,
          live_ratio_pct: null,
          money_note: "registry noise check: the public intel feed did not answer this second",
          headline: "feed_unavailable: retry in a minute",
          action: "retry shortly; the source refreshes around the clock",
        },
      };
    }
    const t = pulse.total;
    const overall = chainStats(t.raw_registrations, t.distinct_agents, t.live);
    const chains = {};
    for (const [name, c] of Object.entries(pulse.chains)) {
      if (c && Number.isFinite(c.raw_registrations)) {
        chains[name] = chainStats(c.raw_registrations, c.distinct_agents, c.live);
      }
    }
    const copy = verdictCopy(overall.verdict, overall.live_ratio_pct, overall.noise_pct);
    return {
      ok: true,
      result: {
        verdict: overall.verdict,
        ...overall,
        chains,
        source_updated_at: pulse.updated_at || null,
        ...copy,
      },
    };
  },
};

export default registryNoiseIndexTool;
