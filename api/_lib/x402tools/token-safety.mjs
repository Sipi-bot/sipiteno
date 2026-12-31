// Token Safety (Base ERC-20): on-chain facts only, via Base JSON-RPC (+ Sourcify verification lookup).
// Answers "is it sane to trade this token?" for trading agents. Signals, not advice.
import { fetchJson } from "./common.mjs";

const RPCS = ["https://mainnet.base.org", "https://base.publicnode.com"];
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const WETH = "0x4200000000000000000000000000000000000006";
const CL_ETHUSD = "0x71041dddad3595F9CEd3DcCFBe3D1F4b0a16Bb70";
const UNIV3 = "0x33128a8fC17869897dcE68Ed026d694621f6FDfD";
const AERO_V2 = "0x420DD381b31aEf6683db6B902084cB0FFECe40Da";
const ZERO = "0x0000000000000000000000000000000000000000";
const DEAD = "0x000000000000000000000000000000000000dEaD";
const SLOT_IMPL = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
const SLOT_ADMIN = "0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103";
const SLOT_IMPL_ZOS = "0x7050c9e0f4ca769c69bd3a8ef740bc37934f8e2c036e5a723fd8ee048ed3f8c3"; // Circle FiatTokenProxy / OpenZeppelin zos
const SLOT_ADMIN_ZOS = "0x10d6a54a4754c8869d6886b5f5d7fbfa5b4522237ea5c60d11bc4e7a1ff9390b";
const SEL = { name: "06fdde03", symbol: "95d89b41", decimals: "313ce567", totalSupply: "18160ddd", balanceOf: "70a08231", owner: "8da5cb5b", getPoolV3: "1698ee82", getPoolAero: "79bc57d5", latestRound: "feaf968c" };
const PRIV = {
  mint: ["40c10f19", "a0712d68"],
  pause: ["8456cb59"],
  blacklist: ["f9f92be4", "44337ea1", "153b0d1e", "455a4396", "3da01325", "1d7ef879", "b515566a", "fe575a87", "8d1fdf2f", "44f252a0"],
  fee_or_tax_setter: ["c4081a4c", "69fe0e2d", "0cc835a3", "8b4cee08", "dc1052e2", "8cd09d50", "6db79437", "437823ec", "c0246668"],
  trading_limits_or_switch: ["ec28438a", "5d0044ca", "1e293c10", "8a8c523c", "c2e5ec04", "c9567bf9", "679ca6e9", "4fc3f41a"],
  upgrade: ["3659cfe6", "4f1ef286"],
};
const pad = (a) => a.toLowerCase().replace(/^0x/, "").padStart(64, "0");
const isAddr = (a) => /^0x[0-9a-fA-F]{40}$/.test(a);
const words = (hex) => (hex && hex !== "0x" ? hex.slice(2).match(/.{64}/g) || [] : []);
export function decodeString(hex) {
  if (typeof hex !== "string") return null;
  if (!hex || hex === "0x") return null;
  const b = hex.slice(2);
  try {
    if (b.length === 64) return Buffer.from(b, "hex").toString("utf8").replace(/\0+$/g, "").replace(/[^\x20-\x7e\u00a0-\uffff]/g, "").trim().slice(0, 64) || null;
    const off = parseInt(b.slice(0, 64), 16) * 2; const len = parseInt(b.slice(off, off + 64), 16);
    if (len > 200) return null;
    return Buffer.from(b.slice(off + 64, off + 64 + len * 2), "hex").toString("utf8").replace(/[^\x20-\x7e\u00a0-\uffff]/g, "").trim().slice(0, 64) || null;
  } catch { return null; }
}
const toAddr = (w) => (w ? "0x" + w.slice(24) : null);
const bi = (hex) => (typeof hex === "string" && /^0x[0-9a-fA-F]+$/.test(hex) ? BigInt(hex) : null);

async function batchOnce(fetchImpl, url, calls) {
  const body = calls.map((c, i) => ({ jsonrpc: "2.0", id: i, method: c[0], params: c[1] }));
  const r = await fetchImpl(url, { method: "POST", headers: { "content-type": "application/json", "User-Agent": "SipitenoBot/1.0" }, body: JSON.stringify(body), signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error("rpc_http_" + r.status);
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error("rpc_bad_response");
  const out = new Array(calls.length).fill(null);
  for (const x of j) out[x.id] = x.error ? { error: x.error.message, code: x.error.code } : x.result;
  return out;
}
// Public RPCs rate-limit per call inside a batch (mainnet.base.org: 25/s). Retry only the failed items on the next RPC / after a pause.
export async function batch(fetchImpl, calls, rpcs = RPCS) {
  let out = null, last;
  for (let round = 0; round < 3; round++) {
    const idx = out ? out.map((v, i) => (v && typeof v === "object" && v.error ? i : -1)).filter((i) => i >= 0) : calls.map((_, i) => i);
    if (!idx.length) return out;
    const url = rpcs[round % rpcs.length];
    try {
      const part = await batchOnce(fetchImpl, url, idx.map((i) => calls[i]));
      if (!out) out = part; else idx.forEach((orig, k) => { out[orig] = part[k]; });
    } catch (e) { last = e; if (!out) continue; }
    if (round < 2) await new Promise((r) => setTimeout(r, 350));
  }
  if (!out) throw last || new Error("rpc_unreachable");
  return out;
}
const call = (to, data) => ["eth_call", [{ to, data }, "latest"]];
const ok = (v) => typeof v === "string" && v !== "0x";

export function scanSelectors(codeHex) {
  const code = String(codeHex || "").toLowerCase().replace(/^0x/, "");
  const found = {};
  for (const [k, sels] of Object.entries(PRIV)) { const hit = sels.filter((s) => code.includes("63" + s)); if (hit.length) found[k] = hit; }
  const hasRenounce = code.includes("63715018a6");
  return { found, hasRenounce };
}
export function cloneTarget(codeHex) {
  const m = String(codeHex || "").toLowerCase().match(/^0x363d3d373d3d3d363d73([0-9a-f]{40})5af43d82803e903d91602b57fd5bf3/);
  return m ? "0x" + m[1] : null;
}

export function assess(f) {
  const avoid = [], review = [], info = [];
  if (!f.is_contract) return { verdict: "avoid", flags: { avoid: ["address_is_not_a_contract"], review, info } };
  if (!f.erc20_like) avoid.push("does_not_look_like_an_erc20_token");
  if (f.erc20_like) {
    if (!f.pools.length) review.push("no_uniswap_v3_or_aerodrome_v2_pool_against_weth_or_usdc");
    else if (f.liquidity_quote_side_usd !== null && f.liquidity_quote_side_usd < 10000) review.push("quote_side_liquidity_under_10k_usd");
    if (f.proxy.upgradeable) review.push("upgradeable_proxy_logic_can_change");
    const priv = Object.keys(f.privileged).filter((k) => k !== "upgrade");
    if (f.owner.address && !f.owner.renounced && priv.length) review.push("owner_not_renounced_and_privileged_functions_present:" + priv.join("+"));
    else if (priv.length) info.push("privileged_function_selectors_present_but_owner_renounced_or_absent:" + priv.join("+"));
    if (f.owner.pct_of_supply !== null && f.owner.pct_of_supply > 20) review.push("owner_holds_over_20_percent_of_supply");
    if (f.explorer && f.explorer.available) {
      if (f.explorer.is_verified === false) info.push("source_not_verified_on_sourcify");
    } else info.push("sourcify_verification_lookup_unavailable");
    info.push("holder_count_and_contract_age_not_checked");
    if (f.pools.length && f.supply_in_pools_pct !== null && f.supply_in_pools_pct < 1) info.push("under_1_percent_of_supply_in_known_pools");
    if (!f.pools.length && f.explorer && f.explorer.is_verified === false) avoid.push("no_liquidity_found_and_source_unverified");
  }
  if (review.length >= 4) avoid.push("four_or_more_review_flags");
  const verdict = avoid.length ? "avoid" : review.length ? "review" : "ok";
  return { verdict, flags: { avoid, review, info } };
}

export const tokenSafetyTool = {
  slug: "token-safety",
  path: "/api/x402/token-safety",
  priceAtomic: 100000,
  priceLabel: "0.10",
  serviceName: "Sipiteno Base Token Safety",
  tags: ["base", "erc20", "token", "rug-check", "trading-agents", "onchain", "due-diligence"],
  description:
    "Pre-trade check for a Base ERC-20 token from on-chain reads: contract and ERC-20 interface, supply, owner and renounced status, upgradeable proxy, privileged functions in bytecode (mint, blacklist, pause, fee/tax setters, trading switches), Uniswap v3 and Aerodrome v2 pools vs WETH/USDC with quote-side liquidity in USD, owner share of supply, Sourcify verification. Returns ok, review or avoid with reasons. Signals, not advice. $0.02 USDC on Base. Not charged if the chain cannot be read.",
  params: { address: { description: "Token contract address on Base (0x…40 hex)", pattern: "^0x[0-9a-fA-F]{40}$" } },
  required: ["address"],
  exampleQuery: { address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" },
  outputSchema: {
    type: "object",
    properties: { address: { type: "string" }, chain: { type: "string" }, verdict: { type: "string", enum: ["ok", "review", "avoid"] }, flags: { type: "object" }, token: { type: "object" }, liquidity: { type: "object" }, "checked_at": { "type": "string" }, "owner": { "type": "object" }, "proxy": { "type": "object" }, "privileged_functions": { "type": "object" }, "ownership_renounce_function_present": { "type": "boolean" }, "explorer": { "type": "object" }, "sources": { "type": "array" }, "note": { "type": "string" } },
    required: ["address", "chain", "verdict", "flags"],
  },
  outputExample: {
      "address": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
      "chain": "base",
      "checked_at": "2026-12-14T12:49:15.693Z",
      "verdict": "review",
      "flags": {
        "avoid": [],
        "review": [
          "upgradeable_proxy_logic_can_change",
          "owner_not_renounced_and_privileged_functions_present:mint+pause+blacklist"
        ],
        "info": [
          "holder_count_and_contract_age_not_checked",
          "under_1_percent_of_supply_in_known_pools"
        ]
      },
      "token": {
        "name": "USD Coin",
        "symbol": "USDC",
        "decimals": 6,
        "total_supply": "4075619979.795015",
        "burned_pct_of_supply": 0
      },
      "owner": {
        "address": "0x3abd6f64a422225e61e435bae41db12096106df7",
        "renounced": false,
        "is_contract": null,
        "pct_of_supply": 0
      },
      "proxy": {
        "upgradeable": true,
        "implementation": "0x2ce6311ddae708829bc0784c967b7d77d19fd779",
        "admin": "0x4fc7850364958d97b4d3f5a08f79db2493f8ca44",
        "minimal_proxy_target": null
      },
      "privileged_functions": {
        "mint": [
          "40c10f19"
        ],
        "pause": [
          "8456cb59"
        ],
        "blacklist": [
          "f9f92be4",
          "fe575a87"
        ]
      },
      "ownership_renounce_function_present": false,
      "liquidity": {
        "pools": [
          {
            "dex": "uniswap_v3",
            "fee": 500,
            "quote": "WETH",
            "pool": "0xd0b53d9277642d899df5c87a3966a349a798f224",
            "quote_balance": 2513.7683205180606,
            "quote_side_usd": 3642668
          },
          {
            "dex": "uniswap_v3",
            "fee": 3000,
            "quote": "WETH",
            "pool": "0x6c561b446416e1a00e8e93e221854d6ea4171372",
            "quote_balance": 38941.61948973205,
            "quote_side_usd": 56429779
          },
          {
            "dex": "uniswap_v3",
            "fee": 10000,
            "quote": "WETH",
            "pool": "0x0b1c2dcbbfa744ebd3fc17ff1a96a1e1eb4b2d69",
            "quote_balance": 111.56221970474586,
            "quote_side_usd": 161663
          },
          {
            "dex": "aerodrome_v2",
            "stable": false,
            "quote": "WETH",
            "pool": "0xcdac0d6c6c59727a65f871236188350531885c43",
            "quote_balance": 125.59716647639428,
            "quote_side_usd": 182001
          }
        ],
        "quote_side_usd": 60416111,
        "supply_in_pools_pct": 0.4
      },
      "explorer": {
        "available": true,
        "is_verified": true,
        "sourcify_match": "exact_match",
        "holders_count": null,
        "age_days": null
      },
      "sources": [
        "Base JSON-RPC",
        "Chainlink ETH/USD on Base",
        "Uniswap v3 + Aerodrome v2 factories",
        "Sourcify (optional)"
      ],
      "note": "On-chain signals only. Selector hits show a function exists in bytecode, not that it is abused. Not investment advice; a clean result does not mean a token is safe."
    },
  validate(q) {
    const a = String(q.address || "").trim();
    if (!isAddr(a) || a.toLowerCase() === ZERO) return { ok: false, error: "invalid_address", hint: "address=0x…(40 hex, non-zero) token contract on Base" };
    return { ok: true, value: { address: a } };
  },
  async run({ address }, { fetch: fetchImpl, env, lookup }) {
    const rpcs = env && env.BASE_RPC_URL ? [env.BASE_RPC_URL, ...RPCS] : RPCS;
    const t = address;
    const pools = []; const poolCalls = [];
    for (const [q, qaddr] of [["USDC", USDC], ["WETH", WETH]]) {
      for (const fee of [500, 3000, 10000]) poolCalls.push({ dex: "uniswap_v3", fee, q, qaddr, data: "0x" + SEL.getPoolV3 + pad(t) + pad(qaddr) + fee.toString(16).padStart(64, "0"), to: UNIV3 });
      for (const stable of [0]) poolCalls.push({ dex: "aerodrome_v2", stable: Boolean(stable), q, qaddr, data: "0x" + SEL.getPoolAero + pad(t) + pad(qaddr) + stable.toString(16).padStart(64, "0"), to: AERO_V2 });
    }
    let b1;
    try {
      b1 = await batch(fetchImpl, [
        ["eth_getCode", [t, "latest"]],
        call(t, "0x" + SEL.name), call(t, "0x" + SEL.symbol), call(t, "0x" + SEL.decimals), call(t, "0x" + SEL.totalSupply), call(t, "0x" + SEL.owner),
        ["eth_getStorageAt", [t, SLOT_IMPL, "latest"]], ["eth_getStorageAt", [t, SLOT_ADMIN, "latest"]], ["eth_getStorageAt", [t, SLOT_IMPL_ZOS, "latest"]], ["eth_getStorageAt", [t, SLOT_ADMIN_ZOS, "latest"]],
        call(CL_ETHUSD, "0x" + SEL.latestRound),
        ...poolCalls.map((p) => call(p.to, p.data)),
      ], rpcs);
    } catch (e) {
      return { ok: false, status: 502, error: "base_rpc_unreachable", note: "Base RPC did not answer, so no payment was taken", details: String(e.message || e).slice(0, 100) };
    }
    const code = b1[0];
    const isContract = ok(code) && code.length > 4;
    const decimals = ok(b1[3]) ? Number(BigInt(b1[3]) & 0xffn) : null;
    const supplyRaw = bi(b1[4]);
    const erc20Like = isContract && decimals !== null && supplyRaw !== null && decimals <= 36;
    const fmt = (raw, d) => (raw === null || d === null ? null : (Number(raw) / 10 ** d));
    const ownerWord = ok(b1[5]) ? words(b1[5])[0] : null;
    const owner = ownerWord ? toAddr(ownerWord) : null;
    const implW = ok(b1[6]) ? toAddr(words(b1[6])[0]) : null;
    const adminW = ok(b1[7]) ? toAddr(words(b1[7])[0]) : null;
    const clone = isContract ? cloneTarget(code) : null;
    const implZ = ok(b1[8]) ? toAddr(words(b1[8])[0]) : null;
    const adminZ = ok(b1[9]) ? toAddr(words(b1[9])[0]) : null;
    const implAddr = (implW && implW !== ZERO ? implW : null) || (implZ && implZ !== ZERO ? implZ : null);
    const ethUsd = ok(b1[10]) && words(b1[10])[1] ? Number(BigInt("0x" + words(b1[10])[1])) / 1e8 : null;
    for (let i = 0; i < poolCalls.length; i++) {
      const r = b1[11 + i];
      if (ok(r)) { const a = toAddr(words(r)[0]); if (a && a !== ZERO) pools.push({ ...poolCalls[i], pool: a }); }
    }
    // second batch: implementation code, pool quote/token balances, owner balance + code
    const calls2 = [];
    const tgt = implAddr || clone;
    if (tgt) calls2.push(["eth_getCode", [tgt, "latest"]]);
    const iImpl = tgt ? 0 : -1;
    const iPool = calls2.length;
    for (const p of pools) { calls2.push(call(p.qaddr, "0x" + SEL.balanceOf + pad(p.pool))); calls2.push(call(t, "0x" + SEL.balanceOf + pad(p.pool))); }
    const iOwner = calls2.length;
    if (owner && owner !== ZERO) { calls2.push(call(t, "0x" + SEL.balanceOf + pad(owner))); calls2.push(["eth_getCode", [owner, "latest"]]); }
    const iDead = calls2.length;
    calls2.push(call(t, "0x" + SEL.balanceOf + pad(DEAD)));
    let b2 = [];
    if (isContract && erc20Like) { try { b2 = await batch(fetchImpl, calls2, rpcs); } catch { b2 = []; } }
    const scanCode = iImpl >= 0 && ok(b2[iImpl]) ? b2[iImpl] : code;
    const sc = isContract ? scanSelectors(scanCode) : { found: {}, hasRenounce: false };
    let quoteUsd = 0, anyQuote = false, inPools = 0n;
    pools.forEach((p, i) => {
      const qb = bi(b2[iPool + i * 2]); const tb = bi(b2[iPool + i * 2 + 1]);
      const qdec = p.q === "USDC" ? 6 : 18;
      p.quote_balance = qb === null ? null : Number(qb) / 10 ** qdec;
      if (qb !== null) { const usd = p.q === "USDC" ? p.quote_balance : ethUsd ? p.quote_balance * ethUsd : null; p.quote_side_usd = usd === null ? null : Math.round(usd); if (usd !== null) { quoteUsd += usd; anyQuote = true; } }
      if (tb !== null) inPools += tb;
    });
    const ownerBal = b2[iOwner] && owner && owner !== ZERO ? bi(b2[iOwner]) : null;
    const ownerIsContract = owner && owner !== ZERO && ok(b2[iOwner + 1]) ? b2[iOwner + 1].length > 4 : null;
    const pctOf = (x) => (supplyRaw && supplyRaw > 0n && x !== null ? Number((x * 10000n) / supplyRaw) / 100 : null);
    // verification lookup (Sourcify, optional)
    let explorer = { available: false };
    if (isContract && erc20Like) {
      try {
        const sr = await fetchJson(fetchImpl, "https://sourcify.dev/server/v2/contract/8453/" + t, { timeout: 5000, lookup });
        if (sr.status === 200 && sr.json) explorer = { available: true, is_verified: true, sourcify_match: sr.json.match || "match", holders_count: null, age_days: null };
        else if (sr.status === 404) explorer = { available: true, is_verified: false, sourcify_match: null, holders_count: null, age_days: null, note: "not verified on Sourcify; may still be verified on Basescan" };
      } catch { /* optional */ }
    }
    const facts = {
      is_contract: isContract, erc20_like: erc20Like, pools,
      liquidity_quote_side_usd: pools.length && anyQuote ? Math.round(quoteUsd) : pools.length ? null : null,
      supply_in_pools_pct: pctOf(inPools),
      proxy: { upgradeable: Boolean(implAddr) , implementation: implAddr, admin: (adminW && adminW !== ZERO ? adminW : null) || (adminZ && adminZ !== ZERO ? adminZ : null), minimal_proxy_target: clone },
      owner: { address: owner && owner !== ZERO ? owner : null, renounced: owner === ZERO, is_contract: ownerIsContract, pct_of_supply: pctOf(ownerBal) },
      privileged: sc.found, explorer,
    };
    const a = assess(facts);
    const burned = bi(b2[iDead]);
    return { ok: true, result: {
      address: t, chain: "base", checked_at: new Date().toISOString(), verdict: a.verdict, flags: a.flags,
      token: isContract ? { name: decodeString(b1[1]), symbol: decodeString(b1[2]), decimals, total_supply: supplyRaw === null || decimals === null ? null : (Number(supplyRaw) / 10 ** decimals).toString(), burned_pct_of_supply: pctOf(burned) } : null,
      owner: facts.owner, proxy: facts.proxy,
      privileged_functions: sc.found, ownership_renounce_function_present: sc.hasRenounce,
      liquidity: { pools: pools.map(({ dex, fee, stable, q, pool, quote_balance, quote_side_usd }) => ({ dex, ...(fee ? { fee } : {}), ...(stable !== undefined ? { stable } : {}), quote: q, pool, quote_balance, quote_side_usd })), quote_side_usd: facts.liquidity_quote_side_usd, supply_in_pools_pct: facts.supply_in_pools_pct },
      explorer,
      sources: ["Base JSON-RPC", "Chainlink ETH/USD on Base", "Uniswap v3 + Aerodrome v2 factories", "Sourcify (optional)"],
      note: "On-chain signals only. Selector hits show a function exists in bytecode, not that it is abused. Not investment advice; a clean result does not mean a token is safe.",
    } };
  },
};
