// Gas Cost Estimate: per-call "what will MY action cost in USD" on Base.
// Pass the target address, optional value and optional calldata; the tool estimates gas
// for the exact call, multiplies by the current gas price and the live ETH price, and
// returns the breakdown: gas units, gas price gwei, fee ETH, fee USD.
// Charged when the simulation resolves; a reverting call returns the revert reason free.

const RPCS = ["https://base-pokt.nodies.app", "https://base.meowrpc.com", "https://base.drpc.org", "https://base-rpc.publicnode.com", "https://mainnet.base.org", "https://base-mainnet.public.blastapi.io"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function rpcOnce(url, method, params) {
  const r = await fetch(url, { signal: AbortSignal.timeout(5000), method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const d = await r.json();
  if (d.error) throw new Error(d.error.message || "rpc_error");
  return d.result;
}
async function rpc(method, params) {
  let last = null;
  const log = [];
  for (let round = 0; round < 3; round++) {
    for (const url of RPCS) {
      try { return await rpcOnce(url, method, params); } catch (e) {
        last = e;
        if (round === 0) log.push(url.replace("https://", "").split("/")[0] + ": " + String(e?.message || e).slice(0, 60));
      }
    }
    if (round < 2) await sleep(600 + round * 600); // per-second CU limits refill; retry the whole chain
  }
  const err = last || new Error("all_rpcs_failed");
  err.message = err.message + " [" + log.join(" | ") + "]";
  throw err;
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
    value: { description: "Optional ETH value to send as a number; use 0 for a token transfer call", example: "0" },
    data: { description: "Optional calldata, e.g. the transfer/swap data" },
    from: { description: "Optional 0x sender address for the simulation (defaults to the zero address)" },
  },
  required: ["to"],
  exampleQuery: { to: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", data: "0xa9059cbb000000000000000000000000e30f9cf88d8aa89b7265685318a7ab085d8e4b8500000000000000000000000000000000000000000000000000000000000f4240", from: "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85" },
  outputSchema: {
    type: "object",
    properties: { gas_units: { type: "number" }, fee_usd: { type: "number" }, "to": { "type": "string" }, "gas_price_gwei": { "type": "number" }, "fee_eth": { "type": "number" }, "eth_price_usd": { "type": "number" }, "note": { "type": "string" }, "source": { "type": "string" } },
    required: ["gas_units", "fee_usd"],
  },
  outputExample: {
      "to": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
      "gas_units": 40707,
      "gas_price_gwei": 0.006,
      "fee_eth": 2.44242e-7,
      "fee_usd": 0.000354,
      "eth_price_usd": 1449.8318100000001,
      "note": "Fee for the exact call simulated against Base state at the current gas price. Base fees are low and jitter; treat fee_usd as an estimate with small variance. Charged when the simulation resolves.",
      "source": "PublicNode simulation + DeFiLlama ETH price (keyless)"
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
    if (!v || typeof v !== "object" || typeof v.value !== "number") {
      const c = this.validate(v && typeof v === "object" ? v : {});
      if (!c.ok) return { ok: false, status: 400, error: c.error, hint: c.hint, note: "no payment was taken" };
      v = c.value;
    }
    const valueWei = BigInt(Math.round(v.value * 1e18));
    const tx = { to: v.to, value: "0x" + valueWei.toString(16) };
    if (v.from) tx.from = v.from;
    if (v.data) tx.data = v.data;
    let gasUnits;
    try {
      gasUnits = await rpc("eth_estimateGas", [tx]);
    } catch (e) {
      const msg = String(e?.message || e);
      let conn = null;
      try { conn = await rpc("eth_getBalance", ["0x0000000000000000000000000000000000000000", "latest"]); } catch (e2) { conn = "conn_fail: " + String(e2?.message || e2).slice(0, 80); }
      if (/revert|execution|insufficient funds/i.test(msg)) return { ok: false, status: 400, error: "call_would_revert", note: "no payment was taken", detail: msg.slice(0, 200) };
      return { ok: false, status: 502, error: "rpc_unreachable", note: "no payment was taken", detail: msg.slice(0, 400), body: { estimate_gas_error: msg.slice(0, 400), conn_check: conn } };
    }
    const gasPriceHex = await rpc("eth_gasPrice", []);
    const gasUnitsN = Number(BigInt(gasUnits));
    const gasPriceWei = BigInt(gasPriceHex);
    const feeWei = gasPriceWei * BigInt(gasUnitsN);
    const feeEth = Number(feeWei) / 1e18;
    const gasGwei = Number(gasPriceWei) / 1e9;
    let ethUsd = null;
    try {
      const r = await _f("https://coins.llama.fi/prices/current/coingecko:ethereum", { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" } });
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
