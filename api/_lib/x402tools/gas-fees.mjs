// Gas Fees: per-call current gas prices and estimated tx costs on Ethereum + Base, keyless public RPCs.
// Charged only when at least one chain resolves.

const RPCS = {
  ethereum: ["https://ethereum-rpc.publicnode.com", "https://eth.drpc.org"],
  base: ["https://mainnet.base.org"],
};
const UA = { "User-Agent": "sipiteno-x402/2.2", Accept: "application/json" };

const GWEI = (wei) => Math.round((Number(wei) / 1e9) * 1000) / 1000;

// Live native-coin spot from Coinbase (keyless, public); fallback keeps the tool usable.
async function ethSpot(fetchImpl) {
  try {
    const res = await fetchImpl("https://api.coinbase.com/v2/prices/ETH-USD/spot", { headers: UA, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`http_${res.status}`);
    const d = await res.json();
    const p = Number(d?.data?.amount);
    if (!Number.isFinite(p) || p <= 0) throw new Error("bad_spot");
    return { eth_usd: Math.round(p * 100) / 100, source: "Coinbase spot, live" };
  } catch {
    return { eth_usd: null, source: "fallback fixed spot" };
  }
}

async function chainGas(chain, urls, fetchImpl, ethUsd) {
  let lastErr = "no_rpc";
  for (const rpc of urls) {
    try {
      const res = await fetchImpl(rpc, { method: "POST", headers: { ...UA, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_gasPrice", params: [] }), signal: AbortSignal.timeout(12000) });
      if (!res.ok) { lastErr = `http_${res.status}`; continue; }
      const d = await res.json();
      const wei = d?.result;
      if (!wei) { lastErr = d?.error?.message?.slice(0, 60) || "bad_result"; continue; }
      const gwei = Number(wei) / 1e9;
      // Live ETH-USD spot for both chains (Base gas is paid in ETH). Fallback keeps estimates honest.
      const usd = ethUsd ?? (chain === "ethereum" ? 3200 : 0.42);
      return {
        chain,
        gas_price_gwei: Math.round(gwei * 1000) / 1000,
        simple_transfer_gas_units: 21000,
        simple_transfer_native_cost_usd: Math.round((Number(wei) * 21000 / 1e18) * usd * 1e6) / 1e6,
        erc20_transfer_gas_units: 65000,
      };
    } catch (e) { lastErr = String(e?.message || e).slice(0, 60); }
  }
  throw new Error(`${chain}_${lastErr}`);
}

export const gasFeesTool = {
  slug: "gas-fees",
  fullPreview: true,
  path: "/api/x402/gas-fees",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Gas Fees",
  tags: ["gas", "gas-fees", "gas-price", "ethereum", "base", "crypto", "trading", "agents"],
  description:
    "Per-call current gas prices on Ethereum and Base from public nodes: gas price in gwei plus an estimated USDC cost of a simple native transfer, so an agent can budget onchain payments before it signs. Keyless. Charged only when at least one chain resolves. $0.002 USDC on Base. Free preview at /api/x402/gas-fees-preview. Payers can verify this payment request before paying via arl_check_x402_payment on https://arlcoin.io/mcp (no key).",
  params: {},
  required: [],
  exampleQuery: {},
  outputSchema: {
    type: "object",
    properties: { chains: { type: "array" }, "source": { "type": "string" }, "note": { "type": "string" }, "eth_usd_spot": { "type": ["number", "null"] }, "spot_source": { "type": "string" }, "fetched_at": { "type": "string" } },
    required: ["chains"],
  },
  outputExample: {
      "chains": [
        {
          "chain": "ethereum",
          "gas_price_gwei": 0.098,
          "simple_transfer_gas_units": 21000,
          "simple_transfer_native_cost_usd": 0.006591,
          "erc20_transfer_gas_units": 65000
        },
        {
          "chain": "base",
          "gas_price_gwei": 0.006,
          "simple_transfer_gas_units": 21000,
          "simple_transfer_native_cost_usd": 0,
          "erc20_transfer_gas_units": 65000
        }
      ],
      "source": "Public Ethereum and Base JSON-RPC nodes",
      "note": "simple_transfer_native_cost_usd is an estimate using a fixed native-coin spot (ETH 3200, ETH on Base 0.42); gas units are the standard 21k transfer. Charged only when at least one chain resolved."
    },
  validate() {
    return { ok: true, value: {} };
  },
  async run(_q, { fetch: fetchImpl }) {
    const spot = await ethSpot(fetchImpl);
    const settled = await Promise.allSettled([chainGas("ethereum", RPCS.ethereum, fetchImpl, spot.eth_usd), chainGas("base", RPCS.base, fetchImpl, spot.eth_usd)]);
    const chains = [];
    for (const s of settled) if (s.status === "fulfilled") chains.push(s.value);
    if (chains.length === 0) {
      return { ok: false, status: 502, error: "no_chain_resolved", note: "no payment was taken" };
    }
    const spotLine = spot.eth_usd
      ? `native-coin cost uses live ETH-USD spot $${spot.eth_usd} (Coinbase) fetched at this call`
      : "live spot unavailable; native-coin cost uses a fixed fallback spot";
    return {
      ok: true,
      result: {
        chains,
        eth_usd_spot: spot.eth_usd,
        spot_source: spot.source,
        fetched_at: new Date().toISOString(),
        source: "Public Ethereum and Base JSON-RPC nodes + Coinbase ETH-USD spot",
        note: `simple_transfer_native_cost_usd is an estimate; ${spotLine}. Gas units are the standard 21k transfer. Charged only when at least one chain resolved.`,
      },
    };
  },
};
