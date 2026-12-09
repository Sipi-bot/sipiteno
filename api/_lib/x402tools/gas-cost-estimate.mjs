// Gas Cost Estimate: per-call "what will MY action cost in USD" on Base.
// Pass the target address, optional value and optional calldata; the tool estimates gas
// for the exact call, multiplies by the current gas price and the live ETH price, and
// returns the breakdown: gas units, gas price gwei, fee ETH, fee USD.
// Charged when the simulation resolves; a reverting call returns the revert reason free.

const RPCS = ["https://base-rpc.publicnode.com", "https://base.drpc.org", "https://mainnet.base.org", "https://base-mainnet.public.blastapi.io"];
async function rpc(method, params) {
  let last = null;
  for (const url of RPCS) {
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
      const d = await r.json();
      if (d.error) throw new Error(d.error.message || "rpc_error");
      return d.result;
    } catch (e) { last = e; }
  }
  throw last || new Error("all_rpcs_failed");
}
function norm(a) {
  try { return getAddress(a); } catch { return null; }
}
import { getAddress } from "viem";

export const gasCostEstimateTool = {
  slug: "gas-cost-estimate",
  path: "/api/x402/gas-cost-estimate",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Gas Cost Estimate",
  tags: ["gas", "fees", "cost", "estimate", "base", "agents"],
  description:
    "Per-call cost check for YOUR action on Base: pass the target address, optional ETH value and optional calldata, and get the real fee for that exact transaction - gas units, gas price in gwei, fee in ETH and fee in USD at the live ETH price. Use it before an agent spends or to quote a job. Charged when the simulation resolves; a reverting call returns the revert reason free. $0.002 USDC on Base. Free preview at /api/x402/gas-cost-estimate-preview.",
  params: {
    to: { description: "0x address or contract the agent would send to" },
    value: { description: "Optional ETH value to send, e.g. 0.5" },
    data: { description: "Optional calldata, e.g. the transfer/swap data" },
    from: { description: "Optional 0x sender address for the simulation (defaults to the zero address)" },
  },
  required: ["to"],
  exampleQuery: { to: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", data: "0xa9059cbb000000000000000000000000e30f9cf88d8a89b7265685318a7ab085d8e4b850000000000000000000000000000000000000000000000000de0b6b3a7640000", from: "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85" },
  outputSchema: {
    type: "object",
    properties: { gas_units: { type: "number" }, fee_usd: { type: "number" } },
    required: ["gas_units", "fee_usd"],
  },
  outputExample: {
    gas_units: 36349, gas_price_gwei: 0.05, fee_eth: 0.00000182, fee_usd: 0.0054,
    eth_price_usd: 2990,
  },
  validate(q) {
    const to = norm(String(q?.to ?? "").trim());
    if (!to) return { ok: false, error: "invalid_to", hint: "0x address or contract the agent would send to" };
    let value = 0;
    if (q?.value !== undefined && String(q.value).trim() !== "") {
      value = Number(String(q.value).trim());
      if (!isFinite(value) || value < 0 || value > 1e6) return { ok: false, error: "invalid_value", hint: "ETH value as a number, e.g. 0.5" };
    }
    let data = null;
    if (q?.data !== undefined && String(q.data).trim() !== "") {
      data = String(q.data).trim();
      if (!/^0x[0-9a-fA-F]*$/.test(data)) return { ok: false, error: "invalid_data", hint: "calldata as a 0x hex string" };
    }
    const from = q?.from ? norm(String(q.from).trim()) : null;
    if (q?.from && !from) return { ok: false, error: "invalid_from", hint: "0x sender address" };
    return { ok: true, value: { to, value, data, from } };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const _f = fetchImpl;
    const valueWei = BigInt(Math.round(v.value * 1e18));
    const tx = { to: v.to, value: "0x" + valueWei.toString(16), from: v.from || "0x0000000000000000000000000000000000000000" };
    if (v.data) tx.data = v.data;
    let gasUnits;
    try {
      gasUnits = await rpc("eth_estimateGas", [tx]);
    } catch (e) {
      const msg = String(e?.message || e);
      if (/revert|execution/i.test(msg)) return { ok: false, status: 400, error: "call_would_revert", note: "no payment was taken", detail: msg.slice(0, 200) };
      return { ok: false, status: 502, error: "rpc_unreachable", note: "no payment was taken", detail: msg.slice(0, 120) };
    }
    const gasPriceHex = await rpc("eth_gasPrice", []);
    const gasUnitsN = Number(BigInt(gasUnits));
    const gasPriceWei = BigInt(gasPriceHex);
    const feeWei = gasPriceWei * BigInt(gasUnitsN);
    const feeEth = Number(feeWei) / 1e18;
    const gasGwei = Number(gasPriceWei) / 1e9;
    let ethUsd = null;
    try {
      const r = await _f("https://coins.llama.fi/prices/current/coingecko:ethereum", { headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" } });
      if (r.ok) ethUsd = (await r.json()).coins?.["coingecko:ethereum"]?.price ?? null;
    } catch { /* fee_usd stays null */ }
    const feeUsd = ethUsd !== null ? Math.round(feeEth * ethUsd * 1e6) / 1e6 : null;
    return {
      ok: true,
      result: {
        to: v.to,
        gas_units: gasUnitsN,
        gas_price_gwei: Math.round(gasGwei * 1e9) / 1e9,
        fee_eth: Math.round(feeEth * 1e12) / 1e12,
        fee_usd: feeUsd,
        eth_price_usd: ethUsd,
        note: "Fee for the exact call simulated against Base state at the current gas price. Base fees are low and jitter; treat fee_usd as an estimate with small variance. Charged when the simulation resolves.",
        source: "PublicNode simulation + DeFiLlama ETH price (keyless)",
      },
    };
  },
};
