// Base Token Verdict: live Base ERC-20 contract inspection + Sourcify + DexScreener liquidity/volume -> risk verdict.
// Analog of AX1 Console ($0.02) at $0.005 USDC (4x cheaper) with on-chain RPC + DEX market facts. Signals only, not financial advice.
import { fetchJson, UPSTREAM_TIMEOUT_MS } from "./common.mjs";

// Do NOT use Coinbase's mainnet.base.org (non-production / commercial resale requires Coinbase permission).
// Set BASE_RPC_URL to a commercial RPC provider (e.g. Alchemy / QuickNode / dRPC paid tier) before scaling paid traffic.
function getBaseRpcs(env = process.env) {
  const rpcs = [];
  const custom = env && env.BASE_RPC_URL ? String(env.BASE_RPC_URL).trim() : "";
  if (custom && /^https?:\/\//i.test(custom)) {
    rpcs.push(custom);
  }
  rpcs.push("https://base-rpc.publicnode.com", "https://base.drpc.org");
  return rpcs;
}
const EVM_ADDR_RE = /^0x[0-9a-fA-F]{40}$/;
const ZERO_ADDR = "0x0000000000000000000000000000000000000000";
const DEAD_ADDR = "0x000000000000000000000000000000000000dead";
const EIP1967_IMPL_SLOT = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";

async function rpcCall(fetchImpl, method, params, env = process.env, lookup = undefined) {
  for (const url of getBaseRpcs(env)) {
    try {
      const r = await fetchJson(fetchImpl, url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        timeout: UPSTREAM_TIMEOUT_MS,
        lookup,
      });
      if (r.status === 200 && r.json && !r.json.error && r.json.result !== undefined) {
        return { ok: true, result: r.json.result, rpc: url };
      }
    } catch { /* try next RPC */ }
  }
  return { ok: false, result: null };
}

function decodeAbiString(hex) {
  if (!hex || typeof hex !== "string" || hex === "0x" || hex.length < 66) return null;
  const clean = hex.slice(2);
  try {
    // Dynamic string (offset + length + data)
    if (clean.length >= 128) {
      const offset = parseInt(clean.slice(0, 64), 16) * 2;
      if (offset === 64 && clean.length >= offset + 64) {
        const len = parseInt(clean.slice(offset, offset + 64), 16);
        if (len > 0 && len <= 128) {
          const dataHex = clean.slice(offset + 64, offset + 64 + len * 2);
          return Buffer.from(dataHex, "hex").toString("utf8").replace(/\0/g, "").trim() || null;
        }
      }
    }
    // bytes32 fallback
    if (clean.length === 64) {
      return Buffer.from(clean, "hex").toString("utf8").replace(/\0/g, "").trim() || null;
    }
  } catch { /* ignore */ }
  return null;
}

function decodeUint(hex) {
  if (!hex || typeof hex !== "string" || !/^0x[0-9a-fA-F]+$/.test(hex)) return null;
  try { return BigInt(hex); } catch { return null; }
}

function decodeAddress(hex) {
  if (!hex || typeof hex !== "string" || hex.length < 66) return null;
  const addr = "0x" + hex.slice(-40).toLowerCase();
  return EVM_ADDR_RE.test(addr) ? addr : null;
}

function formatUnits(rawBigInt, decimals) {
  if (rawBigInt === null || decimals === null || decimals < 0 || decimals > 36) return null;
  const s = rawBigInt.toString().padStart(decimals + 1, "0");
  if (decimals === 0) return s;
  const intPart = s.slice(0, -decimals);
  const fracPart = s.slice(-decimals).replace(/0+$/, "").slice(0, 6);
  return fracPart ? `${intPart}.${fracPart}` : intPart;
}

export const baseTokenVerdictTool = {
  slug: "base-token-verdict",
  path: "/api/x402/base-token-verdict",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno Base Token Verdict",
  tags: ["crypto", "base", "erc20", "token", "verdict", "defi", "trading"],
  description:
    "Instant Base ERC-20 token verdict for trading agents: live Base RPC contract inspection (bytecode, proxy, owner, ERC-20 supply), Sourcify verification, and live DexScreener pool liquidity, 24h volume, buy/sell ratio, and FDV -> safe / caution / high_risk / critical verdict. $0.005 USDC; 400/424 fails closed with $0 charged.",
  params: {
    address: {
      description: "Base ERC-20 token contract address (0x followed by 40 hex chars).",
      pattern: "^0x[0-9a-fA-F]{40}$",
    },
  },
  required: ["address"],
  exampleQuery: { address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" },
  exampleResponse: {
    address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
    chain: "base",
    verdict: "safe",
    risk_score: 10,
    summary: "USD Coin (USDC) on Base: verified proxy contract with deep DEX liquidity and balanced trading activity.",
  },
  validate(q) {
    const raw = String(q.address || q.token || "").trim();
    if (!EVM_ADDR_RE.test(raw)) {
      return { ok: false, error: "invalid_address", hint: "Provide a valid 0x Base ERC-20 contract address (40 hex chars)." };
    }
    return { ok: true, value: { address: raw.toLowerCase() } };
  },
  async run({ address }, ctx = {}) {
    const fetchImpl = typeof ctx === "function" ? ctx : (ctx && typeof ctx.fetch === "function" ? ctx.fetch : fetch);
    const env = (ctx && typeof ctx === "object" && ctx.env) ? ctx.env : process.env;
    const lookup = (ctx && typeof ctx === "object" && ctx.lookup) ? ctx.lookup : undefined;
    const t0 = Date.now();
    const [codeR, nameR, symR, decR, supR, ownerR, implR, sourcifyR, dexR] = await Promise.all([
      rpcCall(fetchImpl, "eth_getCode", [address, "latest"], env, lookup),
      rpcCall(fetchImpl, "eth_call", [{ to: address, data: "0x06fdde03" }, "latest"], env, lookup),
      rpcCall(fetchImpl, "eth_call", [{ to: address, data: "0x95d89b41" }, "latest"], env, lookup),
      rpcCall(fetchImpl, "eth_call", [{ to: address, data: "0x313ce567" }, "latest"], env, lookup),
      rpcCall(fetchImpl, "eth_call", [{ to: address, data: "0x18160ddd" }, "latest"], env, lookup),
      rpcCall(fetchImpl, "eth_call", [{ to: address, data: "0x8da5cb5b" }, "latest"], env, lookup),
      rpcCall(fetchImpl, "eth_getStorageAt", [address, EIP1967_IMPL_SLOT, "latest"], env, lookup),
      fetchJson(fetchImpl, `https://sourcify.dev/server/check-all-by-addresses?addresses=${address}&chainIds=8453`, { timeout: 3500, lookup }).catch(() => ({ status: 0, json: null })),
      fetchJson(fetchImpl, `https://api.dexscreener.com/latest/dex/tokens/${address}`, { timeout: 4500, lookup }).catch(() => ({ status: 0, json: null })),
    ]);

    const basePairs = Array.isArray(dexR.json?.pairs)
      ? dexR.json.pairs.filter((p) => String(p.chainId || "").toLowerCase() === "base")
          .sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0))
      : [];

    if (!codeR.ok && basePairs.length === 0) {
      return { ok: false, status: 424, error: "upstream_unavailable", detail: "Base RPC and DexScreener were unreachable; $0 charged." };
    }

    const bytecode = typeof codeR.result === "string" ? codeR.result : null;
    const bytecodeBytes = bytecode && bytecode.startsWith("0x") ? Math.max(0, (bytecode.length - 2) / 2) : 0;
    if (codeR.ok && bytecodeBytes === 0 && basePairs.length === 0) {
      return { ok: false, status: 400, error: "not_a_contract", detail: `Address ${address} has no contract bytecode on Base; $0 charged.` };
    }

    const topPair = basePairs[0] || null;
    const name = decodeAbiString(nameR.result) || topPair?.baseToken?.name || null;
    const symbol = decodeAbiString(symR.result) || topPair?.baseToken?.symbol || null;
    const decBig = decodeUint(decR.result);
    const decimals = decBig !== null && decBig <= 36n ? Number(decBig) : null;
    const totalSupplyRaw = decodeUint(supR.result);
    const totalSupply = formatUnits(totalSupplyRaw, decimals);

    const owner = decodeAddress(ownerR.result);
    const ownerRenounced = owner ? (owner === ZERO_ADDR || owner === DEAD_ADDR) : null;
    const impl = decodeAddress(implR.result);
    const isProxy = Boolean(impl && impl !== ZERO_ADDR);

    let sourcifyVerified = false;
    if (Array.isArray(sourcifyR.json) && sourcifyR.json[0]?.chainIds) {
      sourcifyVerified = sourcifyR.json[0].chainIds.some((c) => String(c.chainId) === "8453" && (c.status === "perfect" || c.status === "partial"));
    }

    const liquidityUsd = topPair ? Number(topPair.liquidity?.usd || 0) : 0;
    const volume24hUsd = basePairs.reduce((acc, p) => acc + Number(p.volume?.h24 || 0), 0);
    const priceUsd = topPair?.priceUsd ? Number(topPair.priceUsd) : null;
    const fdvUsd = topPair?.fdv ? Number(topPair.fdv) : null;
    const priceChange24h = topPair?.priceChange?.h24 !== undefined ? Number(topPair.priceChange.h24) : null;
    const buys24h = topPair?.txns?.h24?.buys ?? null;
    const sells24h = topPair?.txns?.h24?.sells ?? null;
    const buySellRatio = buys24h !== null && sells24h !== null && sells24h > 0 ? Number((buys24h / sells24h).toFixed(2)) : null;
    const pairAgeHours = topPair?.pairCreatedAt ? Number(((Date.now() - Number(topPair.pairCreatedAt)) / 3600000).toFixed(1)) : null;

    // Deterministic risk scoring (0 = safest, 100 = highest risk)
    let risk = 0;
    const flags = [];
    if (basePairs.length === 0) {
      risk += 45;
      flags.push("no_base_dex_liquidity");
    } else {
      if (liquidityUsd < 10000) { risk += 35; flags.push("very_low_liquidity_under_10k"); }
      else if (liquidityUsd < 50000) { risk += 15; flags.push("moderate_low_liquidity_under_50k"); }
      if (volume24hUsd < 1000) { risk += 15; flags.push("low_24h_volume_under_1k"); }
      if (pairAgeHours !== null && pairAgeHours < 24) { risk += 20; flags.push("new_pair_under_24h"); }
      if (priceChange24h !== null && priceChange24h <= -50) { risk += 20; flags.push("sharp_24h_drop_over_50pct"); }
      if (buys24h !== null && buys24h >= 20 && sells24h === 0) { risk += 35; flags.push("zero_sells_honeypot_signal"); }
    }
    if (!sourcifyVerified) { risk += 10; flags.push("unverified_on_sourcify"); }
    if (isProxy) { risk += 10; flags.push("upgradeable_eip1967_proxy"); }
    if (owner && !ownerRenounced) { risk += 10; flags.push("active_contract_owner"); }

    const riskScore = Math.min(100, risk);
    const verdict = riskScore >= 70 ? "critical" : riskScore >= 45 ? "high_risk" : riskScore >= 25 ? "caution" : "safe";

    const label = name && symbol ? `${name} (${symbol})` : symbol || name || address;
    const liqText = liquidityUsd > 0 ? `$${Math.round(liquidityUsd).toLocaleString("en-US")} top-pool liquidity and $${Math.round(volume24hUsd).toLocaleString("en-US")} 24h DEX volume` : "no active Base DEX liquidity pools";
    const summary = `${label} on Base -> ${verdict.toUpperCase()} (risk ${riskScore}/100): ${liqText}${flags.length ? `; flags: ${flags.slice(0, 3).join(", ")}` : ""}.`;

    return {
      ok: true,
      result: {
        address,
        chain: "base",
        token: { name, symbol, decimals, total_supply: totalSupply },
        contract: {
          bytecode_bytes: bytecodeBytes,
          is_proxy: isProxy,
          implementation: isProxy ? impl : null,
          owner,
          owner_renounced: ownerRenounced,
          sourcify_verified: sourcifyVerified,
        },
        market: {
          pairs_count: basePairs.length,
          price_usd: priceUsd,
          liquidity_usd: liquidityUsd,
          volume_24h_usd: Number(volume24hUsd.toFixed(2)),
          fdv_usd: fdvUsd,
          price_change_24h_pct: priceChange24h,
          pair_age_hours: pairAgeHours,
          buys_24h: buys24h,
          sells_24h: sells24h,
          buy_sell_ratio: buySellRatio,
          top_dex: topPair?.dexId || null,
          pair_url: topPair?.url || null,
        },
        risk_score: riskScore,
        verdict,
        flags,
        summary,
        disclaimer: "On-chain and DEX market signals only; not financial advice.",
        latency_ms: Date.now() - t0,
        fetched_at: new Date().toISOString(),
      },
    };
  },
};
