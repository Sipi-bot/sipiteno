// ERC20 Allowance: per-call approval check - how much a spender may pull from a wallet, keyless eth_call.
// Payment-safety stack: wallet-balance (has funds) -> erc20-allowance (is approved) -> base-tx (did it settle).
// Charged only when the token contract returns an allowance.

import { createPublicClient as _createPublicClient, http as _http } from "viem";
import { base as _base } from "viem/chains";
import { encodeFunctionData as _encode, getAddress as _getAddress } from "viem";

const TOKENS = {
  usdc: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  eth: "0x4200000000000000000000000000000000000006",
};
const ALLOW_ABI = [{ type: "function", name: "allowance", stateMutability: "view", inputs: [{ name: "owner", type: "address" }, { name: "spender", type: "address" }], outputs: [{ type: "uint256" }] }];
const DEC_ABI = [{ type: "function", name: "decimals", stateMutability: "view", inputs: [], outputs: [{ type: "uint8" }] }];
const SYMBOL_ABI = [{ type: "function", name: "symbol", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] }];

let _client = null;
function client() {
  if (!_client) _client = _createPublicClient({ chain: _base, transport: _http("https://mainnet.base.org") });
  return _client;
}
async function raw(to, data) {
  const hex = await client().request({ method: "eth_call", params: [{ to, data }, "latest"] });
  const w = [];
  for (let i = 2; i + 64 <= hex.length; i += 64) w.push(BigInt("0x" + hex.slice(i, i + 64)));
  return w;
}
function decodeString(w) {
  if (!w || w.length < 2 || w[1] <= 0n) return null;
  const len = Number(w[1]);
  let s = "";
  for (let i = 2; i < w.length && s.length < len; i++) {
    for (let b = 31; b >= 0 && s.length < len; b--) {
      const ch = Number((w[i] >> BigInt(b * 8)) & 0xffn);
      if (ch) s += String.fromCharCode(ch);
    }
  }
  return s || null;
}
function isAddress(s) { return /^0x[0-9a-fA-F]{40}$/.test(String(s || "").trim()); }

export const erc20AllowanceTool = {
  slug: "erc20-allowance",
  path: "/api/x402/erc20-allowance",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno ERC20 Allowance",
  tags: ["erc20", "allowance", "approval", "crypto", "agents", "payments"],
  description:
    "Per-call ERC20 approval check on Base: exactly how much of a token a spender contract may still pull from a wallet, read straight from the token contract. Keyless. Use it before spending from an approval or to audit a wallet's open approvals. Charged only when the token contract answers. $0.002 USDC on Base. Free preview at /api/x402/erc20-allowance-preview.",
  params: {
    wallet: { description: "0x owner wallet address" },
    spender: { description: "0x spender contract address whose allowance you want to see" },
    token: { description: "usdc, eth, or a 0x token address (default usdc)" },
  },
  required: ["wallet", "spender"],
  exampleQuery: { wallet: "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85", spender: "0x54e163e9a58b8b7e7581f4e564f2c58a10a53a90" },
  outputSchema: {
    type: "object",
    properties: { allowance: { type: "number" }, "wallet": { "type": "string" }, "spender": { "type": "string" }, "token": { "type": "string" }, "token_address": { "type": "string" }, "raw": { "type": "string" }, "decimals": { "type": "number" }, "unlimited": { "type": "boolean" }, "source": { "type": "string" }, "note": { "type": "string" } },
    required: ["allowance"],
  },
  outputExample: {
      "wallet": "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85",
      "spender": "0x54E163E9a58B8B7e7581F4e564F2C58A10A53A90",
      "token": "USDC",
      "token_address": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
      "allowance": 0,
      "raw": "0",
      "decimals": 6,
      "unlimited": false,
      "source": "ERC20 allowance() on Base (on-chain read)",
      "note": "allowance is what the spender can still pull without a new approval. unlimited marks near-max approvals. Charged only when the token contract answered."
    },
  validate(q) {
    const w = String(q?.wallet ?? "").trim();
    const s = String(q?.spender ?? "").trim();
    if (!isAddress(w)) return { ok: false, error: "invalid_wallet", hint: "0x owner address" };
    if (!isAddress(s)) return { ok: false, error: "invalid_spender", hint: "0x spender address" };
    const t = String(q?.token ?? "usdc").trim();
    let token;
    if (TOKENS[t.toLowerCase()]) token = { address: _getAddress(TOKENS[t.toLowerCase()]), spec: t.toUpperCase() };
    else if (isAddress(t)) token = { address: _getAddress(t), spec: t };
    else return { ok: false, error: "invalid_token", hint: "usdc, eth or 0x token address" };
    return { ok: true, value: { wallet: _getAddress(w), spender: _getAddress(s), token } };
  },
  async run(v, _deps) {
    const { wallet, spender, token } = v;
    let wa, wd;
    try {
      wa = await raw(token.address, _encode({ abi: ALLOW_ABI, functionName: "allowance", args: [wallet, spender] }));
      if (wa[0] === undefined) throw new Error("no_allowance_word");
      wd = await raw(token.address, _encode({ abi: DEC_ABI, functionName: "decimals" }));
    } catch (e) {
      return { ok: false, status: 404, error: "not_a_token_contract", note: "no payment was taken", hint: "the token address does not implement allowance(); check it is an ERC20 on Base", detail: String(e?.message || e).slice(0, 50) };
    }
    const decimals = Number(wd[0] ?? 18);
    if (decimals < 0 || decimals > 36) {
      return { ok: false, status: 404, error: "not_a_token_contract", note: "no payment was taken" };
    }
    const rawAllowance = wa[0];
    let symbol = token.spec.length > 20 ? null : token.spec;
    try {
      const ws = await raw(token.address, _encode({ abi: SYMBOL_ABI, functionName: "symbol" }));
      symbol = decodeString(ws) || symbol;
    } catch { /* optional */ }
    const unlimited = rawAllowance > (2n ** 256n - 1000n) / 2n;
    return {
      ok: true,
      result: {
        wallet, spender, token: symbol, token_address: token.address,
        allowance: Number(rawAllowance) / 10 ** decimals,
        raw: rawAllowance.toString(), decimals,
        unlimited,
        source: "ERC20 allowance() on Base (on-chain read)",
        note: "allowance is what the spender can still pull without a new approval. unlimited marks near-max approvals. Charged only when the token contract answered.",
      },
    };
  },
};
