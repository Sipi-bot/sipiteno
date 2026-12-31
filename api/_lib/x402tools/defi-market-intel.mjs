// DeFi Market Intel: keyless live DeFiLlama + DexScreener intelligence for chains, protocols, and DEX pools.
// Analog of CoinGecko x402 ($0.005) & Hugen DeFi Intel ($0.01) at $0.004 USDC. Fail-closed on 404/upstream errors.
import { fetchJson, UPSTREAM_TIMEOUT_MS } from "./common.mjs";

const MODES = new Set(["chain", "protocol", "pools"]);
const EVM_ADDR_RE = /^0x[0-9a-fA-F]{40}$/;

export const defiMarketIntelTool = {
  slug: "defi-market-intel",
  path: "/api/x402/defi-market-intel",
  priceAtomic: 4000,
  priceLabel: "0.004",
  serviceName: "Sipiteno DeFi Market Intel",
  tags: ["crypto", "defi", "tvl", "dex", "pools", "stablecoins", "onchain"],
  description:
    "Live multi-chain DeFi intelligence without API keys: chain TVL + stablecoin supply + 24h DEX volume (mode=chain), protocol TVL & chain breakdown (mode=protocol), or live DEX liquidity pools for any token symbol or contract (mode=pools). Powered by public DeFiLlama & DexScreener data. $0.004 USDC; fails closed with $0 charged.",
  params: {
    mode: { description: "Query mode: chain, protocol, or pools (default chain).", enum: ["chain", "protocol", "pools"] },
    query: { description: "Chain name (e.g. Base), protocol slug (e.g. aave), or token symbol/0x address (e.g. USDC)." },
    chain: { description: "Optional chain filter when mode=pools (e.g. base, ethereum, solana)." },
  },
  required: ["query"],
  exampleQuery: { mode: "chain", query: "Base" },
  exampleResponse: {
    mode: "chain",
    chain: "Base",
    tvl_usd: 3200000000,
    stablecoin_mcap_usd: 3900000000,
    dex_volume_24h_usd: 950000000,
  },
  validate(q) {
    const mode = String(q.mode || "chain").trim().toLowerCase();
    if (!MODES.has(mode)) {
      return { ok: false, error: "invalid_mode", hint: "mode must be one of: chain, protocol, pools." };
    }
    const query = String(q.query || q.q || q.token || "").trim();
    if (!query || query.length > 100 || /[<>\s]{3,}/.test(query)) {
      return { ok: false, error: "invalid_query", hint: "Provide a non-empty chain name, protocol slug, or token symbol/address." };
    }
    const chain = q.chain ? String(q.chain).trim().toLowerCase() : null;
    return { ok: true, value: { mode, query, chain } };
  },
  async run({ mode, query, chain }, ctx = {}) {
    const fetchImpl = typeof ctx === "function" ? ctx : (ctx && typeof ctx.fetch === "function" ? ctx.fetch : fetch);
    const lookup = (ctx && typeof ctx === "object" && ctx.lookup) ? ctx.lookup : undefined;
    const t0 = Date.now();

    if (mode === "chain") {
      const targetLower = query.toLowerCase();
      const [chainsR, stablesR, dexR] = await Promise.all([
        fetchJson(fetchImpl, "https://api.llama.fi/v2/chains", { timeout: UPSTREAM_TIMEOUT_MS, lookup }).catch(() => ({ status: 0, json: null })),
        fetchJson(fetchImpl, "https://stablecoins.llama.fi/stablecoinchains", { timeout: UPSTREAM_TIMEOUT_MS, lookup }).catch(() => ({ status: 0, json: null })),
        fetchJson(fetchImpl, `https://api.llama.fi/overview/dexs/${encodeURIComponent(query)}?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true`, { timeout: UPSTREAM_TIMEOUT_MS, lookup }).catch(() => ({ status: 0, json: null })),
      ]);

      const chainMatch = Array.isArray(chainsR.json)
        ? chainsR.json.find((c) => String(c.name || "").toLowerCase() === targetLower || String(c.tokenSymbol || "").toLowerCase() === targetLower)
        : null;
      const stableMatch = Array.isArray(stablesR.json)
        ? stablesR.json.find((c) => String(c.name || "").toLowerCase() === targetLower)
        : null;
      const dexOk = dexR.status === 200 && dexR.json && typeof dexR.json.total24h === "number";

      if (!chainMatch && !stableMatch && !dexOk) {
        return { ok: false, status: 404, error: "chain_not_found", detail: `No live DeFi data found for chain "${query}"; $0 charged.` };
      }

      const topDexs = Array.isArray(dexR.json?.protocols)
        ? [...dexR.json.protocols]
            .sort((a, b) => Number(b.total24h || 0) - Number(a.total24h || 0))
            .slice(0, 5)
            .map((p) => ({ name: p.name, volume_24h_usd: Number(p.total24h || 0), change_1d_pct: p.change_1d ?? null }))
        : [];

      return {
        ok: true,
        result: {
          mode: "chain",
          chain: chainMatch?.name || stableMatch?.name || query,
          token_symbol: chainMatch?.tokenSymbol || null,
          tvl_usd: chainMatch ? Number(chainMatch.tvl || 0) : null,
          stablecoin_mcap_usd: stableMatch?.totalCirculatingUSD?.peggedUSD ? Number(stableMatch.totalCirculatingUSD.peggedUSD) : null,
          dex_volume_24h_usd: dexOk ? Number(dexR.json.total24h) : null,
          dex_volume_7d_usd: dexOk && typeof dexR.json.total7d === "number" ? Number(dexR.json.total7d) : null,
          dex_change_1d_pct: dexOk ? (dexR.json.change_1d ?? null) : null,
          top_dexs: topDexs,
          source: "defillama",
          latency_ms: Date.now() - t0,
          fetched_at: new Date().toISOString(),
        },
      };
    }

    if (mode === "protocol") {
      const slug = query.toLowerCase().replace(/[^a-z0-9-]/g, "-");
      const r = await fetchJson(fetchImpl, `https://api.llama.fi/protocol/${encodeURIComponent(slug)}`, { timeout: UPSTREAM_TIMEOUT_MS, lookup }).catch(() => ({ status: 0, json: null }));
      if (r.status !== 200 || !r.json || !r.json.name) {
        return { ok: false, status: r.status === 404 ? 404 : 424, error: "protocol_not_found", detail: `Protocol "${slug}" not found on DeFiLlama; $0 charged.` };
      }
      const d = r.json;
      const chainTvls = Object.entries(d.currentChainTvls || {})
        .filter(([k]) => !k.includes("-") && k !== "borrowed" && k !== "staking" && k !== "pool2")
        .map(([k, v]) => ({ chain: k, tvl_usd: Number(v || 0) }))
        .sort((a, b) => b.tvl_usd - a.tvl_usd)
        .slice(0, 10);
      const totalTvl = chainTvls.reduce((acc, x) => acc + x.tvl_usd, 0);

      return {
        ok: true,
        result: {
          mode: "protocol",
          slug,
          name: d.name,
          symbol: d.symbol || null,
          category: d.category || null,
          url: d.url || null,
          total_tvl_usd: Number(totalTvl.toFixed(2)),
          chains_count: Array.isArray(d.chains) ? d.chains.length : chainTvls.length,
          chain_tvls: chainTvls,
          audits: d.audits ? Number(d.audits) : 0,
          source: "defillama",
          latency_ms: Date.now() - t0,
          fetched_at: new Date().toISOString(),
        },
      };
    }

    // mode === "pools"
    const url = EVM_ADDR_RE.test(query)
      ? `https://api.dexscreener.com/latest/dex/tokens/${query.toLowerCase()}`
      : `https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(query)}`;
    const r = await fetchJson(fetchImpl, url, { timeout: UPSTREAM_TIMEOUT_MS, lookup }).catch(() => ({ status: 0, json: null }));
    if (r.status !== 200 || !r.json || !Array.isArray(r.json.pairs)) {
      return { ok: false, status: 424, error: "upstream_unavailable", detail: "DexScreener pools lookup failed; $0 charged." };
    }
    let pairs = r.json.pairs;
    if (chain) pairs = pairs.filter((p) => String(p.chainId || "").toLowerCase() === chain);
    pairs = [...pairs].sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0)).slice(0, 10);

    if (pairs.length === 0) {
      return { ok: false, status: 404, error: "no_pools_found", detail: `No live DEX pools found for "${query}"${chain ? ` on ${chain}` : ""}; $0 charged.` };
    }

    return {
      ok: true,
      result: {
        mode: "pools",
        query,
        chain_filter: chain,
        pools_returned: pairs.length,
        pools: pairs.map((p) => ({
          chain: p.chainId,
          dex: p.dexId,
          pair_address: p.pairAddress,
          base_symbol: p.baseToken?.symbol || null,
          base_address: p.baseToken?.address || null,
          quote_symbol: p.quoteToken?.symbol || null,
          price_usd: p.priceUsd ? Number(p.priceUsd) : null,
          liquidity_usd: Number(p.liquidity?.usd || 0),
          volume_24h_usd: Number(p.volume?.h24 || 0),
          fdv_usd: p.fdv ? Number(p.fdv) : null,
          price_change_24h_pct: p.priceChange?.h24 ?? null,
          url: p.url || null,
        })),
        source: "dexscreener",
        latency_ms: Date.now() - t0,
        fetched_at: new Date().toISOString(),
      },
    };
  },
};
