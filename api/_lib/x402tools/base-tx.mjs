// Base Tx Check: per-call transaction receipt lookup on Base via keyless eth_getTransactionReceipt.
// Use case: an agent verifies its x402 settlement or any payment actually landed before acting.
// Charged only when the tx reached a final state (success or reverted).

import { createPublicClient as _createPublicClient, http as _http } from "viem";
import { base as _base } from "viem/chains";

const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

let _client = null;
function client() {
  if (!_client) _client = _createPublicClient({ chain: _base, transport: _http("https://mainnet.base.org") });
  return _client;
}

export const baseTxTool = {
  slug: "base-tx",
  path: "/api/x402/base-tx",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Base Tx Check",
  tags: ["base", "tx", "receipt", "payment", "agents", "settlement"],
  description:
    "Use when you need to confirm that a Base transaction (for example an x402 settlement) succeeded. Per-call transaction receipt check on Base, read straight from the node: success or reverted status, block, timestamp, gas used, value, and USDC Transfer events decoded (from, to, amount). Keyless. Use it to confirm an x402 settlement actually landed. Charged only when the tx has a final status. $0.002 USDC on Base. Free preview at /api/x402/base-tx-preview.",
  params: {
    tx: { description: "Transaction hash (0x...)" },
  },
  required: ["tx"],
  exampleQuery: { tx: "0xdc1ccfff15cee77cb33498d2cb04647029e3c50462d6d5cd592de866d0ebb730" },
  outputSchema: {
    type: "object",
    properties: { status: { type: "string" }, "block": { "type": "number" }, "timestamp": { "type": "number" }, "gas_used": { "type": "number" }, "gas_cost_eth": { "type": "number" }, "from": { "type": "string" }, "to": { "type": "string" }, "value_eth": { "type": "number" }, "logs": { "type": "number" }, "usdc_like_transfers": { "type": "array" }, "source": { "type": "string" }, "note": { "type": "string" } },
    required: ["status"],
  },
  outputExample: {
      "status": "success",
      "block": 70248072,
      "timestamp": 1797239990,
      "gas_used": 40259,
      "gas_cost_eth": 2.41693980543e-7,
      "from": "0xf0c793636277356dc2c12f215e770e415957edbf",
      "to": "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
      "value_eth": 0,
      "logs": 1,
      "usdc_like_transfers": [
        {
          "from": "0xf0c793636277356dc2c12f215e770e415957edbf",
          "to": "0xe30f9cf88d8aa89b7265685318a7ab085d8e4b85",
          "amount_raw": "5653541",
          "contract": "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913"
        }
      ],
      "source": "Base node via eth_getTransactionReceipt (on-chain read)",
      "note": "usdc_like_transfers decodes ERC20 Transfer events, contract address tells which token. Charged only when the tx had a final status."
    },
  validate(q) {
    const tx = String(q?.tx ?? "").trim();
    if (!/^0x[0-9a-fA-F]{64}$/.test(tx)) {
      return { ok: false, error: "invalid_tx_hash", hint: "full 0x transaction hash, 64 hex chars" };
    }
    return { ok: true, value: { tx: tx.toLowerCase() } };
  },
  async run(v, _deps) {
    let r;
    try {
      r = await client().request({ method: "eth_getTransactionReceipt", params: [v.tx] });
    } catch (e) {
      return { ok: false, status: 502, error: "node_unreachable", note: "no payment was taken", detail: String(e).slice(0, 60) };
    }
    if (!r) {
      // A missing/pending tx is a valid audit answer, not a route failure.
      return { ok: true, result: { tx: v.tx, status: "not_found_or_pending", on_chain: false, note: "wrong chain (this checks Base) or the tx is not mined yet; retry after confirmation" } };
    }
    const status = r.status === "0x1" ? "success" : "reverted";
    const blk = Number(BigInt(r.blockNumber));
    let ts = null;
    try {
      const b = await client().request({ method: "eth_getBlockByNumber", params: ["0x" + blk.toString(16), false] });
      ts = Number(BigInt(b.timestamp));
    } catch { /* optional */ }
    const gasUsed = Number(BigInt(r.gasUsed || "0x0"));
    const effectiveGasPrice = Number(BigInt(r.effectiveGasPrice || "0x0"));
    const txr = await client().request({ method: "eth_getTransactionByHash", params: [v.tx] }).catch(() => null);
    const transfers = [];
    for (const l of r.logs || []) {
      if (l.topics && l.topics[0] === TRANSFER_TOPIC && l.topics.length >= 3) {
        const from = "0x" + l.topics[1].slice(26);
        const to = "0x" + l.topics[2].slice(26);
        const amt = BigInt("0x" + (l.data && l.data.length >= 66 ? l.data.slice(2, 66) : "0")).toString();
        transfers.push({ from, to, amount_raw: amt, contract: l.address });
        if (transfers.length >= 20) break;
      }
    }
    const result = {
      status, block: blk, timestamp: ts,
      gas_used: gasUsed,
      gas_cost_eth: effectiveGasPrice ? gasUsed * effectiveGasPrice / 1e18 : null,
      from: r.from || (txr && txr.from) || null,
      to: (txr && txr.to) || null,
      value_eth: txr && txr.value ? Number(BigInt(txr.value)) / 1e18 : 0,
      logs: (r.logs || []).length,
      usdc_like_transfers: transfers,
      source: "Base node via eth_getTransactionReceipt (on-chain read)",
      note: "usdc_like_transfers decodes ERC20 Transfer events, contract address tells which token. Charged only when the tx had a final status.",
    };
    return { ok: true, result };
  },
};
