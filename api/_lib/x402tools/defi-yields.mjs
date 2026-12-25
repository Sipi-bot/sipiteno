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
      "filters": {
        "chain": "Base",
        "project": "all",
        "min_tvl": 1000000,
        "stable_only": false
      },
      "pools_matched": 195,
      "pools": [
        {
          "symbol": "AERO-WETH",
          "project": "aero-slipstream",
          "chain": "Base",
          "apy": 242.71,
          "apy_base": 3.97,
          "apy_reward": 238.74,
          "tvl_usd": 1988857,
          "stablecoin": false,
          "il_risk": "yes",
          "exposure": "multi"
        },
        {
          "symbol": "WETH-USDC",
          "project": "aero-slipstream",
          "chain": "Base",
          "apy": 217.88,
          "apy_base": 53.42,
          "apy_reward": 164.46,
          "tvl_usd": 5904103,
          "stablecoin": false,
          "il_risk": "yes",
          "exposure": "multi"
        },
        {
          "symbol": "WETH-VVV",
          "project": "aero-slipstream",
          "chain": "Base",
          "apy": 208.67,
          "apy_base": 33.35,
          "apy_reward": 175.32,
          "tvl_usd": 2552444,
          "stablecoin": false,
          "il_risk": "yes",
          "exposure": "multi"
        },
        {
          "symbol": "USDC-SNDKC",
          "project": "aero-slipstream",
          "chain": "Base",
          "apy": 189.8,
          "apy_base": 5.24,
          "apy_reward": 184.56,
          "tvl_usd": 1037875,
          "stablecoin": false,
          "il_risk": "yes",
          "exposure": "multi"
        },
        {
          "symbol": "USDC-CBBTC",
          "project": "aero-slipstream",
          "chain": "Base",
          "apy": 106.5,
          "apy_base": 11.94,
          "apy_reward": 94.57,
          "tvl_usd": 5202546,
          "stablecoin": false,
          "il_risk": "yes",
          "exposure": "multi"
        },
        {
          "symbol": "WETH-CBBTC",
          "project": "aero-slipstream",
          "chain": "Base",
          "apy": 92.75,
          "apy_base": 3.14,
          "apy_reward": 89.61,
          "tvl_usd": 6341037,
          "stablecoin": false,
          "il_risk": "yes",
          "exposure": "multi"
        },
        {
          "symbol": "USDC-NVDAC",
          "project": "aero-slipstream",
          "chain": "Base",
          "apy": 85.3,
          "apy_base": 1.55,
          "apy_reward": 83.75,
          "tvl_usd": 4217543,
          "stablecoin": false,
          "il_risk": "yes",
          "exposure": "multi"
        },
        {
          "symbol": "USDC-METAC",
          "project": "aero-slipstream",
          "chain": "Base",
          "apy": 79.33,
          "apy_base": 0.14,
          "apy_reward": 79.18,
          "tvl_usd": 1190083,
          "stablecoin": false,
          "il_risk": "yes",
          "exposure": "multi"
        },
        {
          "symbol": "AERO-USDC",
          "project": "aero-slipstream",
          "chain": "Base",
          "apy": 77.41,
          "apy_base": 0,
          "apy_reward": 77.41,
          "tvl_usd": 3925877,
          "stablecoin": false,
          "il_risk": "yes",
          "exposure": "multi"
        },
        {
          "symbol": "USDC-SPCXC",
          "project": "aero-slipstream",
          "chain": "Base",
          "apy": 77.11,
          "apy_base": 4.19,
          "apy_reward": 72.93,
          "tvl_usd": 1200371,
          "stablecoin": false,
          "il_risk": "yes",
          "exposure": "multi"
        }
      ],
      "source": "DeFiLlama yields (public aggregator)",
      "note": "apy includes base + reward APY. il_risk yes means impermanent-loss-bearing LP. Charged only when pools matched."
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
      const res = await fetchImpl(API, { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" } });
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
