// DeFi Yields: per-call yield-pool rates from DeFiLlama's public aggregator (keyless).
// Filter by chain, project, minimum TVL; sorted by APY. Charged only when pools match.

const API = "https://yields.llama.fi/pools";

export const defiYieldsTool = {
  slug: "defi-yields",
  path: "/api/x402/defi-yields",
  priceAtomic: 4000,
  priceLabel: "0.004",
  serviceName: "Sipiteno DeFi Yields",
  tags: ["defi", "yields", "apy", "crypto", "farming", "agents"],
  description:
    "Per-call DeFi yield-pool rates across 14k+ pools from the DeFiLlama aggregator: APY, TVL, project and chain per pool, filterable by chain, project and minimum TVL, sorted by APY. Keyless. Covers stablecoin farms, LPs and lending pools. Charged only when pools match your filter. $0.004 USDC on Base. Free preview at /api/x402/defi-yields-preview.",
  params: {
    chain: { description: "Filter by chain name (e.g. Base, Ethereum). Optional." },
    project: { description: "Filter by project slug (e.g. aave-v3). Optional." },
    min_tvl: { description: "Minimum TVL in USD (default 100000). Optional." },
    stable_only: { description: "true to return only stablecoin pools. Optional." },
    limit: { description: "Max pools returned (default 10, max 25)." },
  },
  required: [],
  exampleQuery: { chain: "Base", min_tvl: "1000000" },
  outputSchema: {
    type: "object",
    properties: { pools: { type: "array" }, count: { type: "number" }, "filters": { "type": "object" }, "pools_matched": { "type": "number" }, "source": { "type": "string" }, "note": { "type": "string" } },
    required: ["pools"],
  },
  outputExample: {
    chain: "Base", pools_matched: 34,
    pools: [{ symbol: "WETH-USDC", project: "pancakeswap-amm-v3", chain: "Base", apy: 96.6, tvl_usd: 2400000 }],
  },
  validate(q) {
    const chain = q?.chain ? String(q.chain).trim() : null;
    const project = q?.project ? String(q.project).trim().toLowerCase() : null;
    let minTvl = 100000;
    if (q?.min_tvl !== undefined && q?.min_tvl !== "") {
      const n = parseFloat(String(q.min_tvl));
      if (!isFinite(n) || n < 0 || n > 1e12) return { ok: false, error: "invalid_min_tvl" };
      minTvl = n;
    }
    let limit = 10;
    if (q?.limit !== undefined && q?.limit !== "") {
      const n = parseInt(String(q.limit));
      if (!isFinite(n) || n < 1 || n > 25) return { ok: false, error: "invalid_limit", hint: "1-25" };
      limit = n;
    }
    const stableOnly = String(q?.stable_only ?? "").toLowerCase() === "true";
    return { ok: true, value: { chain, project, minTvl, limit, stableOnly } };
  },
  async run(v, { fetch: fetchImpl = fetch }) {
    const { chain, project, minTvl, limit, stableOnly } = v;
    let data;
    try {
      const res = await fetchImpl(API, { headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" } });
      if (!res.ok) throw new Error("upstream " + res.status);
      const j = await res.json();
      data = j?.data;
    } catch (e) {
      return { ok: false, status: 502, error: "upstream_unavailable", note: "no payment was taken", detail: String(e).slice(0, 60) };
    }
    if (!Array.isArray(data) || data.length === 0) {
      return { ok: false, status: 404, error: "no_pool_data", note: "no payment was taken" };
    }
    let matched = data.filter((p) => {
      if (chain && String(p.chain || "").toLowerCase() !== chain.toLowerCase()) return false;
      if (project && String(p.project || "").toLowerCase() !== project) return false;
      if ((p.tvlUsd || 0) < minTvl) return false;
      if (stableOnly && !(p.stablecoin === true || (Array.isArray(p.predictedClass) && p.predictedClass === "stable")) && !(p.poolMeta === "stable")) return false;
      return true;
    });
    if (matched.length === 0) {
      return { ok: false, status: 404, error: "no_matching_pools", note: "no payment was taken", hint: "try a wider chain, lower min_tvl, or drop stable_only" };
    }
    matched.sort((a, b) => (b.apy || 0) - (a.apy || 0));
    const pools = matched.slice(0, limit).map((p) => ({
      symbol: p.symbol || null, project: p.project || null, chain: p.chain || null,
      apy: Math.round((p.apy || 0) * 100) / 100,
      apy_base: p.apyBase != null ? Math.round(p.apyBase * 100) / 100 : null,
      apy_reward: p.apyReward != null ? Math.round(p.apyReward * 100) / 100 : null,
      tvl_usd: Math.round(p.tvlUsd || 0),
      stablecoin: p.stablecoin === true,
      il_risk: p.ilRisk || null,
      exposure: p.exposure || null,
    }));
    return {
      ok: true,
      result: {
        filters: { chain: chain || "all", project: project || "all", min_tvl: minTvl, stable_only: stableOnly },
        pools_matched: matched.length,
        pools,
        source: "DeFiLlama yields (public aggregator)",
        note: "apy includes base + reward APY. il_risk yes means impermanent-loss-bearing LP. Charged only when pools matched.",
      },
    };
  },
};
