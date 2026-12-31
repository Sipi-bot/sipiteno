// Crypto bundles (draft, 1 Jan 2027): three composite Base checks built ONLY from
// components that already run in this repo, reading public Base JSON-RPC
// (mainnet.base.org first), the on-chain Chainlink ETH/USD feed, Sourcify and the
// bundled OFAC SDN EVM snapshot. No Coinbase price API is used here.
// Prices below are PROPOSED and need Maryan's approval before any deploy.
import { tokenSafetyTool } from "./token-safety.mjs";
import { swapQuoteTool } from "./swap-quote.mjs";
import { txGuardTool } from "./tx-guard.mjs";
import { walletBalanceTool } from "./wallet-balance.mjs";
import { erc20AllowanceTool } from "./erc20-allowance.mjs";
import { OFAC_EVM, OFAC_EVM_SNAPSHOT_DATE } from "./ofac-evm.mjs";
import { runSub } from "./bundle-run.mjs";

const RPCS = ["https://mainnet.base.org", "https://base.publicnode.com"];
const CL_ETHUSD = "0x71041dddad3595F9CEd3DcCFBe3D1F4b0a16Bb70";
const UA = { "User-Agent": "sipiteno-x402/2.2", "Content-Type": "application/json" };
const isAddr = (a) => /^0x[0-9a-fA-F]{40}$/.test(String(a || "").trim());
const lc = (a) => String(a || "").trim().toLowerCase();

async function rpc(fetchImpl, method, params) {
  let last = "no_rpc";
  for (const url of RPCS) {
    try {
      const res = await fetchImpl(url, { method: "POST", headers: UA, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(5000) });
      if (!res.ok) { last = "http_" + res.status; continue; }
      const d = await res.json();
      if (d && typeof d.result === "string") return d.result;
      last = (d && d.error && d.error.message) || "bad_result";
    } catch (e) { last = String((e && e.message) || e).slice(0, 60); }
  }
  throw new Error(method + "_" + last);
}

// Base gas snapshot: L2 execution gas price + L1 data fee estimate for a ~250 byte swap tx.
export async function baseGasSnapshot(fetchImpl = fetch) {
  const [gasHex, block, cl] = await Promise.all([
    rpc(fetchImpl, "eth_gasPrice", []),
    rpc(fetchImpl, "eth_blockNumber", []).catch(() => null),
    rpc(fetchImpl, "eth_call", [{ to: CL_ETHUSD, data: "0xfeaf968c" }, "latest"]).catch(() => null),
  ]);
  const gasWei = BigInt(gasHex);
  let l1Wei = null;
  try {
    // ABI-encode getL1Fee(bytes) for a 250-byte unsigned tx: selector + offset + length + data
    const raw = "ab".repeat(250);
    const enc = "0x49948e0e" + (32).toString(16).padStart(64, "0") + (250).toString(16).padStart(64, "0") + raw.padEnd(Math.ceil(raw.length / 64) * 64, "0");
    l1Wei = BigInt(await rpc(fetchImpl, "eth_call", [{ to: "0x420000000000000000000000000000000000000F", data: enc }, "latest"]));
  } catch { l1Wei = null; }
  let ethUsd = null;
  if (cl && cl.length >= 130) {
    const answer = BigInt("0x" + cl.slice(2 + 64, 2 + 128));
    if (answer > 0n) ethUsd = Number(answer) / 1e8;
  }
  const swapUnits = 180000n; // typical Uniswap v3 exactInputSingle on Base
  const l2Wei = gasWei * swapUnits;
  const totalWei = l2Wei + (l1Wei || 0n);
  const usd = (wei) => (ethUsd === null ? null : Math.round((Number(wei) / 1e18) * ethUsd * 1e6) / 1e6);
  return {
    chain: "base",
    gas_price_gwei: Math.round((Number(gasWei) / 1e9) * 1e6) / 1e6,
    block_number: block ? parseInt(block, 16) : null,
    assumed_swap_gas_units: Number(swapUnits),
    l2_execution_cost_eth: Number(l2Wei) / 1e18,
    l1_data_fee_eth: l1Wei === null ? null : Number(l1Wei) / 1e18,
    est_swap_cost_eth: Number(totalWei) / 1e18,
    est_swap_cost_usd: usd(totalWei),
    eth_usd: ethUsd,
    eth_usd_source: ethUsd === null ? null : "Chainlink ETH/USD feed on Base (on-chain)",
    l1_fee_note: l1Wei === null ? "L1 data fee not read; estimate covers L2 execution only" : "L1 data fee estimated with GasPriceOracle.getL1Fee for a 250-byte tx",
    source: "Base JSON-RPC (public)",
  };
}

function ofacHit(addr) { return OFAC_EVM.has(lc(addr)); }

// ---------- 1. Pre-Swap Safety ----------
export function decidePreSwap({ token, quote, gas, usd_amount, side }) {
  const reasons = { avoid: [], review: [], info: [] };
  const flags = (token && token.flags) || {};
  for (const f of flags.avoid || []) reasons.avoid.push("token:" + f);
  for (const f of flags.review || []) reasons.review.push("token:" + f);
  if (token && token.verdict === "avoid" && !(flags.avoid || []).length) reasons.avoid.push("token:verdict_avoid");
  const depth = token && token.liquidity ? token.liquidity.quote_side_usd : null;
  let maxSize = null;
  if (depth === null || depth === undefined) reasons.review.push("liquidity:no_known_pool_depth");
  else {
    maxSize = Math.round(depth * 0.01 * 100) / 100;
    if (depth < 5000) reasons.review.push("liquidity:quote_side_depth_under_5000_usd");
    if (usd_amount && depth > 0 && (usd_amount / depth) * 100 > 2) reasons.review.push("liquidity:trade_over_2_pct_of_depth");
  }
  if (side === "sell" && quote && quote.status !== "ok" && quote.status !== "skipped") reasons.review.push("sell_quote:no_uniswap_v3_route_found_possible_sell_restriction");
  if (!gas) reasons.info.push("gas:unavailable");
  else if (usd_amount && gas.est_swap_cost_usd !== null && gas.est_swap_cost_usd > usd_amount * 0.05) reasons.review.push("gas:swap_cost_over_5_pct_of_trade");
  if (token && ofacHit(token.address)) reasons.avoid.push("ofac:token_address_on_sdn_snapshot_" + OFAC_EVM_SNAPSHOT_DATE);
  const verdict = reasons.avoid.length ? "avoid" : reasons.review.length ? "review" : "ok";
  return { verdict, reasons, max_size_usd: maxSize, quote_side_depth_usd: depth ?? null };
}

async function sellQuote(address, deps) {
  // Sell simulation proxy: quote selling 1 token unit for USDC on Uniswap v3. A token that
  // cannot be quoted on any fee tier is a review signal, not proof of a honeypot.
  return runSub(swapQuoteTool, { from: address, to: "usdc", amount: "1", from_decimals: "18" }, deps, { timeoutMs: 8000 });
}

export const bundlePreswapSafetyTool = {
  slug: "bundle-preswap-safety",
  path: "/api/x402/bundle-preswap-safety",
  priceAtomic: 20000,
  priceLabel: "0.02",
  serviceName: "Sipiteno Pre-Swap Safety Bundle (Base)",
  tags: ["bundle", "crypto", "base", "token-safety", "pre-swap", "liquidity", "gas"],
  description:
    "One call before a Base token swap: on-chain token safety (proxy, owner, mint/blacklist/pause/tax functions, pool liquidity), a sell-side Uniswap v3 quote check, pool depth vs your trade size, Base gas cost of a swap in USD, and an OFAC SDN address check. Returns ok / review / avoid with reasons and a max size. Signals, not trading advice. Proposed $0.02 USDC. Not charged if the token cannot be read.",
  params: {
    address: { description: "Base ERC-20 token contract address (0x + 40 hex)" },
    usd_amount: { description: "Optional trade size in USD, e.g. 250" },
    side: { description: "buy (default) or sell" },
  },
  required: ["address"],
  exampleQuery: { address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", usd_amount: "250", side: "buy" },
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string", enum: ["ok", "review", "avoid"] }, reasons: { type: "object" }, address: { type: "string" }, checks: { type: "object" }, checked_at: { type: "string" } },
    required: ["verdict", "reasons", "address", "checks", "checked_at"],
  },
  validate(q) {
    const address = lc(q && q.address);
    if (!isAddr(address)) return { ok: false, error: "invalid_address", hint: "address=0x + 40 hex (Base ERC-20)" };
    let usd_amount = null;
    if (q && q.usd_amount !== undefined && q.usd_amount !== "") {
      usd_amount = Number(q.usd_amount);
      if (!Number.isFinite(usd_amount) || usd_amount <= 0) return { ok: false, error: "invalid_usd_amount", hint: "usd_amount must be a positive number" };
    }
    const side = String((q && q.side) || "buy").toLowerCase();
    if (!["buy", "sell"].includes(side)) return { ok: false, error: "invalid_side", hint: "side=buy or sell" };
    return { ok: true, value: { address, usd_amount, side } };
  },
  async run(v, deps = {}) {
    const fetchImpl = deps.fetch || fetch;
    const tokenRes = await runSub(tokenSafetyTool, { address: v.address }, deps, { timeoutMs: 12000, critical: true });
    if (tokenRes.status !== "ok") {
      return { ok: false, status: 424, error: "token_scan_unresolved", note: "no payment was taken", details: String(tokenRes.error || tokenRes.status).slice(0, 120) };
    }
    const dec = tokenRes.result && tokenRes.result.token && tokenRes.result.token.decimals;
    const isUsdc = v.address === "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
    const [quote, gas] = await Promise.all([
      isUsdc ? Promise.resolve({ status: "skipped", error: "token_is_usdc" }) : runSub(swapQuoteTool, { from: v.address, to: "usdc", amount: "1", from_decimals: String(Number.isInteger(dec) ? dec : 18) }, deps, { timeoutMs: 8000 }),
      baseGasSnapshot(fetchImpl).catch(() => null),
    ]);
    const token = { ...tokenRes.result, address: v.address };
    const d = decidePreSwap({ token, quote, gas, usd_amount: v.usd_amount, side: v.side });
    return { ok: true, result: {
      verdict: d.verdict,
      reasons: d.reasons,
      address: v.address,
      chain: "base",
      side: v.side,
      usd_amount: v.usd_amount,
      limits: { max_size_usd: d.max_size_usd, quote_side_depth_usd: d.quote_side_depth_usd },
      checks: {
        token_safety: { verdict: token.verdict, flags: token.flags, owner: token.owner, proxy: token.proxy, liquidity: token.liquidity },
        sell_quote: quote.status === "ok" ? { status: "ok", best: quote.result.best } : { status: quote.status, error: quote.error || null },
        gas,
        ofac_sdn_snapshot: OFAC_EVM_SNAPSHOT_DATE,
      },
      checked_at: new Date().toISOString(),
      note: "Rule-based on-chain signals, not trading advice. A sell quote is not a full honeypot simulation. Unavailable optional checks are listed in reasons.",
    } };
  },
};

// ---------- 2. Pre-Sign Transaction Check ----------
export function decidePreSign({ guard, gas, usd_amount }) {
  const reasons = { block: [], review: [], info: [] };
  const gv = guard && String(guard.verdict || "").toLowerCase();
  const flags = Array.isArray(guard && guard.flags) ? guard.flags : [];
  for (const f of flags) {
    const line = (f.id || "flag") + (f.detail ? ": " + f.detail : "");
    if (f.severity === "critical" || f.severity === "high") reasons.block.push(line);
    else if (f.severity === "medium") reasons.review.push(line);
    else reasons.info.push(line);
  }
  if (gv === "block" && !reasons.block.length) reasons.block.push("tx_guard_block");
  if (gv === "warn" && !reasons.review.length) reasons.review.push("tx_guard_warn");
  if (!gas) reasons.info.push("gas:unavailable");
  else if (usd_amount && gas.est_swap_cost_usd !== null && gas.est_swap_cost_usd > usd_amount * 0.05) reasons.review.push("gas:cost_over_5_pct_of_value");
  const verdict = reasons.block.length ? "block" : reasons.review.length ? "review" : "allow";
  return { verdict, reasons };
}

export const bundlePresignCheckTool = {
  slug: "bundle-presign-check",
  path: "/api/x402/bundle-presign-check",
  method: "POST",
  priceAtomic: 15000,
  priceLabel: "0.015",
  serviceName: "Sipiteno Pre-Sign Check Bundle (Base)",
  tags: ["bundle", "crypto", "base", "pre-sign", "approval", "permit2", "gas", "wallet"],
  description:
    "One call before an agent signs a Base transaction or EIP-712 signature: tx-guard decoding (approve, setApprovalForAll, Permit2, transfers), simulation, OFAC SDN address check, plus current Base gas cost in USD. Returns allow / review / block. Never signs or sends. POST JSON {to,data,value,from} or {typed_data}. Proposed $0.015 USDC. Not charged if Base RPC is unreachable.",
  params: {
    to: { description: "Transaction target (0x). Required unless typed_data is given" },
    data: { description: "Calldata hex" },
    value: { description: "ETH value in wei (default 0)" },
    from: { description: "Optional signer address" },
    typed_data: { description: "Optional EIP-712 payload instead of a transaction" },
    usd_amount: { description: "Optional USD value of the action, to compare with gas cost" },
  },
  required: [],
  exampleQuery: { to: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", data: "0x095ea7b3" },
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string", enum: ["allow", "review", "block"] }, reasons: { type: "object" }, tx_guard: { type: "object" }, gas: { type: ["object", "null"] }, checked_at: { type: "string" } },
    required: ["verdict", "reasons", "tx_guard", "checked_at"],
  },
  validate(q) {
    const base = txGuardTool.validate(q || {});
    if (!base.ok) return base;
    let usd_amount = null;
    if (q && q.usd_amount !== undefined && q.usd_amount !== "") {
      usd_amount = Number(q.usd_amount);
      if (!Number.isFinite(usd_amount) || usd_amount <= 0) return { ok: false, error: "invalid_usd_amount" };
    }
    return { ok: true, value: { ...(q || {}), usd_amount } };
  },
  async run(v, deps = {}) {
    const fetchImpl = deps.fetch || fetch;
    const { usd_amount, ...txq } = v;
    const g = await runSub(txGuardTool, txq, deps, { timeoutMs: 10000, critical: true });
    if (g.status === "invalid") return { ok: false, status: 400, error: g.error, hint: g.hint, note: "no payment was taken" };
    if (g.status !== "ok") return { ok: false, status: 424, error: "tx_guard_unresolved", note: "no payment was taken", details: String(g.error || g.status).slice(0, 120) };
    const gas = await baseGasSnapshot(fetchImpl).catch(() => null);
    const d = decidePreSign({ guard: g.result, gas, usd_amount });
    return { ok: true, result: { verdict: d.verdict, reasons: d.reasons, tx_guard: g.result, gas, usd_amount, checked_at: new Date().toISOString(), note: "Rule-based signals, not a guarantee. Never signs or sends." } };
  },
};

// ---------- 3. Wallet Exposure Snapshot ----------
export function decideWallet({ balances, allowances, sanctioned }) {
  const reasons = { block: [], review: [], info: [] };
  for (const s of sanctioned) reasons.block.push("ofac:" + s.role + "_on_sdn_snapshot_" + OFAC_EVM_SNAPSHOT_DATE);
  for (const a of allowances) {
    if (a.status !== "ok") { reasons.info.push("allowance_unreadable:" + a.spender); continue; }
    if (a.unlimited) reasons.review.push("unlimited_allowance_to_" + a.spender);
    else if (a.allowance > 0) reasons.info.push("open_allowance_" + a.allowance + "_to_" + a.spender);
  }
  const verdict = reasons.block.length ? "block" : reasons.review.length ? "review" : "ok";
  return { verdict, reasons };
}

export const bundleWalletExposureTool = {
  slug: "bundle-wallet-exposure",
  path: "/api/x402/bundle-wallet-exposure",
  priceAtomic: 10000,
  priceLabel: "0.01",
  serviceName: "Sipiteno Wallet Exposure Bundle (Base)",
  tags: ["bundle", "crypto", "base", "wallet", "allowance", "approval", "ofac"],
  description:
    "One call before an agent funds or reuses a Base wallet: USDC and ETH balances, open ERC-20 allowances to up to 5 spenders you name, and an OFAC SDN address check on the wallet and spenders. Returns ok / review / block. Proposed $0.01 USDC. Not charged if balances cannot be read.",
  params: {
    wallet: { description: "0x wallet address on Base" },
    spenders: { description: "Optional comma-separated spender addresses (max 5) to check allowances for" },
    token: { description: "Token for allowance checks: usdc (default) or 0x token address" },
  },
  required: ["wallet"],
  exampleQuery: { wallet: "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2", spenders: "0x2626664c2603336E57B271c5C0b26F421741e481" },
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string", enum: ["ok", "review", "block"] }, reasons: { type: "object" }, wallet: { type: "string" }, balances: { type: "array" }, allowances: { type: "array" }, checked_at: { type: "string" } },
    required: ["verdict", "reasons", "wallet", "balances", "allowances", "checked_at"],
  },
  validate(q) {
    const wallet = lc(q && q.wallet);
    if (!isAddr(wallet)) return { ok: false, error: "invalid_wallet", hint: "wallet=0x + 40 hex" };
    const spenders = String((q && q.spenders) || "").split(",").map((s) => lc(s)).filter(Boolean);
    if (spenders.length > 5) return { ok: false, error: "too_many_spenders", hint: "max 5 spenders" };
    if (spenders.some((s) => !isAddr(s))) return { ok: false, error: "invalid_spender", hint: "spenders must be 0x addresses" };
    const token = String((q && q.token) || "usdc").trim();
    if (!(token.toLowerCase() === "usdc" || isAddr(token))) return { ok: false, error: "invalid_token", hint: "usdc or 0x token address" };
    return { ok: true, value: { wallet, spenders, token } };
  },
  async run(v, deps = {}) {
    const bal = await runSub(walletBalanceTool, { wallet: v.wallet, tokens: v.token.toLowerCase() === "usdc" ? "usdc,eth" : v.token + ",usdc,eth" }, deps, { timeoutMs: 10000, critical: true });
    if (bal.status !== "ok") return { ok: false, status: 424, error: "balances_unresolved", note: "no payment was taken", details: String(bal.error || bal.status).slice(0, 120) };
    const allowances = [];
    for (const spender of v.spenders) {
      const a = await runSub(erc20AllowanceTool, { wallet: v.wallet, spender, token: v.token }, deps, { timeoutMs: 6000 });
      allowances.push(a.status === "ok" ? { status: "ok", spender, token: a.result.token, allowance: a.result.allowance, unlimited: a.result.unlimited } : { status: a.status, spender, error: a.error || null });
    }
    const sanctioned = [];
    if (ofacHit(v.wallet)) sanctioned.push({ role: "wallet", address: v.wallet });
    for (const s of v.spenders) if (ofacHit(s)) sanctioned.push({ role: "spender", address: s });
    const d = decideWallet({ balances: bal.result.balances, allowances, sanctioned });
    return { ok: true, result: { verdict: d.verdict, reasons: d.reasons, wallet: v.wallet, chain: "base", balances: bal.result.balances, allowances, sanctioned, ofac_sdn_snapshot: OFAC_EVM_SNAPSHOT_DATE, checked_at: new Date().toISOString(), note: "Only the spenders you name are checked; this is not a full approval scan. Signals, not advice." } };
  },
};

export const CRYPTO_BUNDLE_TOOLS = {
  "bundle-preswap-safety": bundlePreswapSafetyTool,
  "bundle-presign-check": bundlePresignCheckTool,
  "bundle-wallet-exposure": bundleWalletExposureTool,
};
