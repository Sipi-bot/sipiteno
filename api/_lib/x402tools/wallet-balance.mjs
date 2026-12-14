// Wallet Balance: per-call on-chain token balances for any wallet on Base via read-only eth_call.
// Supports usdc/eth symbols and arbitrary token addresses (decimals auto-read from the token).
// Charged only when at least one balance is read.

const TOKENS = {
  usdc: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  eth: "0x4200000000000000000000000000000000000006",
};
import { createPublicClient as _createPublicClient, http as _http } from "viem";
import { base as _base } from "viem/chains";
import { encodeFunctionData as _encode, getAddress as _getAddress } from "viem";

const BAL_ABI = [{ type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "a", type: "address" }], outputs: [{ type: "uint256" }] }];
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

export const walletBalanceTool = {
  slug: "wallet-balance",
  path: "/api/x402/wallet-balance",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno Wallet Balance",
  tags: ["wallet", "balance", "erc20", "crypto", "agents", "payments"],
  description:
    "Per-call on-chain token balances for any wallet on Base, read straight from the ERC20 contracts: USDC and ETH by symbol, or any token address with its symbol and decimals auto-read. Keyless. Use it to check a payer's balance before attempting an x402 payment. Charged only when at least one balance is read. $0.005 USDC on Base. Free preview at /api/x402/wallet-balance-preview.",
  params: {
    wallet: { description: "0x wallet address to check" },
    tokens: { description: "Comma-separated: usdc, eth, or 0x token addresses (default usdc,eth)" },
  },
  required: ["wallet"],
  exampleQuery: { wallet: "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85" },
  outputSchema: {
    type: "object",
    properties: { balances: { type: "array" }, "wallet": { "type": "string" }, "network": { "type": "string" }, "source": { "type": "string" }, "note": { "type": "string" } },
    required: ["balances"],
  },
  outputExample: {
      "wallet": "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85",
      "network": "Base",
      "balances": [
        {
          "token": "USDC",
          "address": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
          "balance": 7.852541,
          "raw": "7852541",
          "decimals": 6
        },
        {
          "token": "WETH",
          "address": "0x4200000000000000000000000000000000000006",
          "balance": 0,
          "raw": "0",
          "decimals": 18
        }
      ],
      "source": "ERC20 balanceOf on Base (on-chain read)",
      "note": "Zero balances are real zeros. Charged only when at least one balance was read."
    },
  validate(q) {
    const w = String(q?.wallet ?? "").trim();
    if (!isAddress(w)) return { ok: false, error: "invalid_wallet", hint: "0x wallet address" };
    const parts = String(q?.tokens ?? "usdc,eth").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 8);
    const tokens = [];
    for (const p of parts) {
      const key = p.toLowerCase();
      if (TOKENS[key]) tokens.push({ address: _getAddress(TOKENS[key]), spec: key.toUpperCase() });
      else if (isAddress(p)) tokens.push({ address: _getAddress(p), spec: p });
      else return { ok: false, error: "invalid_token", hint: "usdc, eth or 0x token address", detail: p };
    }
    if (tokens.length === 0) return { ok: false, error: "no_tokens" };
    return { ok: true, value: { wallet: _getAddress(w), tokens } };
  },
  async run(v, _deps) {
    if (!v || typeof v !== "object" || !Array.isArray(v.tokens)) {
      const c = this.validate(v && typeof v === "object" ? v : {});
      if (!c.ok) return { ok: false, status: 400, error: c.error, hint: c.hint, note: "no payment was taken" };
      v = c.value;
    }
    const { wallet, tokens } = v;
    const balances = [];
    const errors = [];
    for (const t of tokens) {
      try {
        const wb = await raw(t.address, _encode({ abi: BAL_ABI, functionName: "balanceOf", args: [wallet] }));
        if (wb[0] === undefined) throw new Error("no_balance_word");
        const wd = await raw(t.address, _encode({ abi: DEC_ABI, functionName: "decimals" }));
        const decimals = Number(wd[0] ?? 18);
        if (decimals < 0 || decimals > 36) throw new Error("bad_decimals");
        let symbol = t.spec.length > 20 ? null : t.spec;
        try {
          const ws = await raw(t.address, _encode({ abi: SYMBOL_ABI, functionName: "symbol" }));
          symbol = decodeString(ws) || symbol;
        } catch { /* optional */ }
        balances.push({ token: symbol, address: t.address, balance: Number(wb[0]) / 10 ** decimals, raw: wb[0].toString(), decimals });
      } catch (e) {
        errors.push({ token: t.spec, detail: String(e?.message || e).slice(0, 50) });
      }
    }
    if (balances.length === 0) {
      return { ok: false, status: 404, error: "no_balances_readable", note: "no payment was taken", detail: errors[0]?.detail || "no ERC20 balanceOf returned", hint: "check the wallet and token addresses" };
    }
    return {
      ok: true,
      result: {
        wallet, network: "Base",
        balances,
        source: "ERC20 balanceOf on Base (on-chain read)",
        note: "Zero balances are real zeros. Charged only when at least one balance was read." + (errors.length ? " Unreadable tokens: " + errors.length + "." : ""),
      },
    };
  },
};
