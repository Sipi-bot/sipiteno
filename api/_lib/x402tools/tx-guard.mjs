// Tx Guard (Base): pre-sign check for a transaction or an EIP-712 signature request an agent is about to sign.
// Decodes the call (ERC-20/721/1155 approvals and transfers, Permit2, EIP-2612 permit, multicall), reads the
// chain (code at target/spender, token metadata, current allowance), simulates with eth_call, checks the
// OFAC SDN EVM address snapshot and a list of well-known Base spenders. Never signs or sends anything.
import { fetchJson } from "./common.mjs";
import { batch, decodeString } from "./token-safety.mjs";
import { OFAC_EVM, OFAC_EVM_SNAPSHOT_DATE } from "./ofac-evm.mjs";

const RPCS = ["https://mainnet.base.org", "https://base.publicnode.com"];
const MAX = (1n << 256n) - 1n;
const MAX160 = (1n << 160n) - 1n;
const UNLIMITED_FLOOR = 1n << 128n; // anything this large is effectively unlimited
export const KNOWN_SPENDERS = {
  "0x000000000022d473030f116ddee9f6b43ac78ba3": "Uniswap Permit2",
  "0x6ff5693b99212da76ad316178a184ab56d299b43": "Uniswap Universal Router (v4)",
  "0x3fc91a3afd70395cd496c647d5a6cc9d4b2b7fad": "Uniswap Universal Router",
  "0x2626664c2603336e57b271c5c0b26f421741e481": "Uniswap SwapRouter02",
  "0x03a520b32c04bf3beef7beb72e919cf822ed34f1": "Uniswap v3 Position Manager",
  "0xcf77a3ba9a5ca399b7c97c74d54e5b1beb874e43": "Aerodrome Router",
  "0x111111125421ca6dc452d289314280a0f8842a65": "1inch Aggregation Router v6",
  "0xdef1c0ded9bec7f1a1670819833240f027b25eff": "0x Exchange Proxy",
  "0x0000000000001ff3684f28c67538d4d072c22734": "0x AllowanceHolder",
  "0xc92e8bdf79f0507f65a392b0ab4667716bfe0110": "CoW Protocol Vault Relayer",
  "0x1231deb6f5749ef6ce6943a275a1d3e7486f4eae": "LI.FI Diamond",
  "0x0000000000000068f116a894984e2db1123eb395": "OpenSea Seaport 1.6",
  "0x1e0049783f008a0085193e00003d00cd54003c71": "OpenSea Conduit",
  "0x09aea4b2242abc8bb4bb78d537a67a245a7bec64": "Across SpokePool",
  "0xbbbbbbbbbb9cc5e90e3b3af64bdaf62c37eeffcb": "Morpho Blue",
  "0xa238dd80c259a72e81d7e4664a9801593f98d1c5": "Aave v3 Pool",
};
const PERMIT2 = "0x000000000022d473030f116ddee9f6b43ac78ba3";
const SEL = {
  "095ea7b3": "approve", "39509351": "increaseAllowance", "a457c2d7": "decreaseAllowance", a22cb465: "setApprovalForAll",
  a9059cbb: "transfer", "23b872dd": "transferFrom", "42842e0e": "safeTransferFrom", b88d4fde: "safeTransferFrom",
  f242432a: "safeTransferFrom1155", "2eb2c2d6": "safeBatchTransferFrom1155", d505accf: "permit2612",
  "87517c45": "permit2Approve", "2b67b570": "permit2PermitSingle", "2a2d80d1": "permit2PermitBatch", "30f28b7a": "permit2PermitTransferFrom", "36c78516": "permit2TransferFrom", cc53287f: "permit2Lockdown",
  ac9650d8: "multicall", "5ae401dc": "multicallDeadline", "3593564c": "urExecuteDeadline", "24856bc3": "urExecute",
  d0e30db0: "wethDeposit", "2e1a7d4d": "wethWithdraw",
};
const isAddr = (a) => typeof a === "string" && /^0x[0-9a-fA-F]{40}$/.test(a);
const lc = (a) => (a ? String(a).toLowerCase() : a);
const pad = (a) => a.toLowerCase().replace(/^0x/, "").padStart(64, "0");
const word = (hex, i) => hex.slice(8 + i * 64, 8 + (i + 1) * 64);
const wAddr = (w) => (w && w.length === 64 ? "0x" + w.slice(24) : null);
const wInt = (w) => (w && /^[0-9a-f]{64}$/i.test(w) ? BigInt("0x" + w) : null);
export function parseBig(v) {
  if (v === undefined || v === null || v === "") return 0n;
  if (typeof v === "bigint") return v;
  const s = String(v).trim();
  if (/^0x[0-9a-f]+$/i.test(s)) return BigInt(s);
  if (/^\d+$/.test(s)) return BigInt(s);
  return null;
}
export function fmtUnits(raw, dec) {
  if (raw === null || raw === undefined) return null;
  if (dec === null || dec === undefined || dec > 36) return raw.toString();
  const d = 10n ** BigInt(dec); const i = raw / d; const f = (raw % d).toString().padStart(dec, "0").replace(/0+$/, "").slice(0, 6);
  return f ? `${i}.${f}` : i.toString();
}

// Decode one call. hex = calldata without 0x. Returns { fn, ... } (pure, no I/O).
export function decodeCall(to, hex, depth = 0) {
  hex = String(hex || "").replace(/^0x/, "").toLowerCase();
  if (!hex) return { fn: "native_transfer" };
  const sel = hex.slice(0, 8); const fn = SEL[sel];
  const d = { selector: "0x" + sel, fn: fn || "unknown" };
  const W = (i) => word(hex, i);
  switch (fn) {
    case "approve": case "increaseAllowance": case "decreaseAllowance":
      return { ...d, token: to, spender: wAddr(W(0)), amount: wInt(W(1)) };
    case "setApprovalForAll": return { ...d, collection: to, operator: wAddr(W(0)), approved: wInt(W(1)) === 1n };
    case "transfer": return { ...d, token: to, recipient: wAddr(W(0)), amount: wInt(W(1)) };
    case "transferFrom": case "safeTransferFrom": return { ...d, token: to, from: wAddr(W(0)), recipient: wAddr(W(1)), amount: wInt(W(2)) };
    case "safeTransferFrom1155": return { ...d, token: to, from: wAddr(W(0)), recipient: wAddr(W(1)), id: wInt(W(2)), amount: wInt(W(3)) };
    case "safeBatchTransferFrom1155": return { ...d, token: to, from: wAddr(W(0)), recipient: wAddr(W(1)) };
    case "permit2612": return { ...d, token: to, owner: wAddr(W(0)), spender: wAddr(W(1)), amount: wInt(W(2)), deadline: wInt(W(3)) };
    case "permit2Approve": return { ...d, token: wAddr(W(0)), spender: wAddr(W(1)), amount: wInt(W(2)), expiration: wInt(W(3)), via_permit2: true };
    case "permit2PermitSingle": return { ...d, owner: wAddr(W(0)), token: wAddr(W(1)), amount: wInt(W(2)), expiration: wInt(W(3)), spender: wAddr(W(5)), deadline: wInt(W(6)), via_permit2: true };
    case "permit2TransferFrom": return { ...d, from: wAddr(W(0)), recipient: wAddr(W(1)), amount: wInt(W(2)), token: wAddr(W(3)), via_permit2: true };
    case "multicall": case "multicallDeadline": {
      if (depth > 0) return { ...d, inner: [] };
      try {
        const base = fn === "multicall" ? 0 : 1;
        const arrOff = Number(wInt(W(base))) / 32; const n = Number(wInt(W(arrOff)));
        const inner = [];
        for (let k = 0; k < Math.min(n, 20); k++) {
          const off = Number(wInt(W(arrOff + 1 + k))) / 32 + arrOff + 1; const len = Number(wInt(W(off)));
          const start = 8 + (off + 1) * 64; inner.push(decodeCall(to, hex.slice(start, start + len * 2), depth + 1));
        }
        return { ...d, inner, inner_count: n };
      } catch { return { ...d, inner: [], decode_error: true }; }
    }
    default: return d;
  }
}

// EIP-712 typed data (eth_signTypedData_v4). Pure.
export function decodeTypedData(td) {
  const t = typeof td === "string" ? JSON.parse(td) : td;
  if (!t || typeof t !== "object" || !t.domain || !t.message || !t.primaryType) throw new Error("typed_data needs domain, primaryType and message");
  const m = t.message; const dom = t.domain; const pt = String(t.primaryType);
  const chainId = dom.chainId !== undefined ? Number(dom.chainId) : null;
  const vc = lc(dom.verifyingContract || "");
  const base = { primaryType: pt, domain_name: dom.name || null, chain_id: chainId, verifying_contract: vc || null };
  const big = (x) => parseBig(x);
  if (pt === "Permit" && m.spender) return { ...base, fn: "permit2612_signature", token: vc, owner: lc(m.owner), spender: lc(m.spender), amount: big(m.value), deadline: big(m.deadline) };
  if (pt === "PermitSingle" && m.details) return { ...base, fn: "permit2_single_signature", token: lc(m.details.token), spender: lc(m.spender), amount: big(m.details.amount), expiration: big(m.details.expiration), deadline: big(m.sigDeadline), via_permit2: true };
  if (pt === "PermitBatch" && Array.isArray(m.details)) return { ...base, fn: "permit2_batch_signature", tokens: m.details.map((x) => ({ token: lc(x.token), amount: big(x.amount), expiration: big(x.expiration) })), spender: lc(m.spender), deadline: big(m.sigDeadline), via_permit2: true };
  if ((pt === "PermitTransferFrom" || pt === "PermitWitnessTransferFrom" || pt === "PermitBatchTransferFrom" || pt === "PermitBatchWitnessTransferFrom") && m.permitted) {
    const p = Array.isArray(m.permitted) ? m.permitted : [m.permitted];
    return { ...base, fn: "permit2_transfer_signature", tokens: p.map((x) => ({ token: lc(x.token), amount: big(x.amount) })), spender: lc(m.spender), deadline: big(m.deadline), via_permit2: true };
  }
  if (pt === "OrderComponents" && Array.isArray(m.offer)) {
    const offerer = lc(m.offerer);
    const cons = Array.isArray(m.consideration) ? m.consideration : [];
    const toOfferer = cons.filter((c) => lc(c.recipient) === offerer);
    return { ...base, fn: "seaport_order_signature", offerer, offer_items: m.offer.length, consideration_items: cons.length, consideration_to_offerer: toOfferer.length, other_recipients: [...new Set(cons.filter((c) => lc(c.recipient) !== offerer).map((c) => lc(c.recipient)))].slice(0, 5), end_time: big(m.endTime) };
  }
  return { ...base, fn: "unknown_typed_data" };
}

const SEV = { critical: 60, high: 30, medium: 15, low: 5, info: 0 };
export function verdictOf(flags) {
  const score = Math.min(100, flags.reduce((a, f) => a + (SEV[f.severity] || 0), 0));
  const verdict = flags.some((f) => f.severity === "critical") ? "block" : score >= 30 || flags.some((f) => f.severity === "high") ? "warn" : "allow";
  return { verdict, risk_score: score };
}

// Collect every address the decoded action touches, by role.
function rolesOf(a, top) {
  const r = [];
  const add = (role, addr) => { if (isAddr(addr)) r.push({ role, address: lc(addr) }); };
  add("target", top);
  for (const x of [a, ...(a.inner || [])]) {
    add("spender", x.spender); add("operator", x.operator); add("recipient", x.recipient); add("token", x.token);
    for (const t of x.tokens || []) add("token", t.token);
    for (const o of x.other_recipients || []) add("recipient", o);
    if (x.verifying_contract) add("verifying_contract", x.verifying_contract);
  }
  return r;
}

export function assessAction(a, ctx) {
  // ctx: { code: {addr: hex}, known: KNOWN_SPENDERS, sanctioned: Set, from, valueWei, sim, chainOk, verified: {addr: bool|null}, tokenMeta }
  const flags = [];
  const f = (id, severity, detail) => flags.push({ id, severity, detail });
  const hasCode = (x) => { const c = ctx.code[lc(x)]; return typeof c === "string" && c !== "0x" && c.length > 2; };
  const codeKnown = (x) => ctx.code[lc(x)] !== undefined;
  const is7702 = (x) => { const c = ctx.code[lc(x)]; return typeof c === "string" && c.toLowerCase().startsWith("0xef0100"); };
  const nowSec = BigInt(Math.floor((ctx.now || Date.now()) / 1000));
  const checkSpender = (sp, what, amount, { forAll = false } = {}) => {
    if (!isAddr(sp)) return;
    const known = ctx.known[lc(sp)];
    if (known) { f("known_spender", "info", `${what} goes to ${known}`); }
    else if (codeKnown(sp) && !hasCode(sp)) f("approval_to_eoa", "critical", `${what} to ${sp}, a plain wallet (no contract code). Approvals to wallets are the usual phishing-drainer pattern`);
    else if (is7702(sp)) f("approval_to_delegated_eoa", "high", `${what} to ${sp}, a wallet with an EIP-7702 delegation`);
    else if (ctx.verified && ctx.verified[lc(sp)] === false) f("spender_unverified_contract", "medium", `${what} to ${sp}: contract source not verified on Sourcify and not a well-known Base protocol`);
    else if (!known) f("spender_not_well_known", "low", `${what} to ${sp}: not on our list of well-known Base protocols`);
    if (forAll) f("approval_for_all", known ? "medium" : "high", `grants ${known || sp} control of every NFT in the collection`);
    else if (amount !== null && amount !== undefined && amount >= UNLIMITED_FLOOR) f("unlimited_approval", known ? "low" : "high", `unlimited allowance${known ? " to " + known : ""}; prefer the exact amount`);
  };
  const longExpiry = (exp, label) => { if (exp !== null && exp !== undefined && exp > nowSec + 30n * 86400n && exp < (1n << 63n)) f("long_expiry", "low", `${label} valid for more than 30 days`); else if (exp !== null && exp !== undefined && exp >= (1n << 47n) - 1n) f("no_expiry", "low", `${label} effectively never expires`); };
  const actions = a.inner && a.inner.length ? a.inner : [a];
  if (a.inner) f("batched_call", "info", `${a.fn} with ${a.inner_count ?? a.inner.length} inner calls (decoded one level)`);
  for (const x of actions) {
    switch (x.fn) {
      case "approve": case "increaseAllowance":
        if (x.amount === 0n) { f("revoke", "info", "allowance set to zero (revocation)"); break; }
        if (codeKnown(x.token) && !hasCode(x.token)) f("approve_on_non_contract", "high", "approve() sent to an address with no contract code: it is not a token");
        checkSpender(x.spender, "token allowance", x.amount); break;
      case "setApprovalForAll":
        if (!x.approved) { f("revoke", "info", "operator approval removed"); break; }
        checkSpender(x.operator, "approval for all", null, { forAll: true }); break;
      case "permit2Approve": checkSpender(x.spender, "Permit2 allowance", x.amount === MAX160 ? MAX : x.amount); longExpiry(x.expiration, "Permit2 allowance"); break;
      case "permit2612": case "permit2PermitSingle": checkSpender(x.spender, "permit", x.amount >= MAX160 ? MAX : x.amount); break;
      case "permit2612_signature": case "permit2_single_signature":
        checkSpender(x.spender, "signed permit", x.amount !== null && x.amount >= MAX160 ? MAX : x.amount); longExpiry(x.expiration ?? x.deadline, "signed permit");
        f("offchain_signature", "info", "signing this gives the spender a token allowance without an on-chain approval transaction"); break;
      case "permit2_batch_signature":
        checkSpender(x.spender, `signed Permit2 batch (${x.tokens.length} tokens)`, x.tokens.reduce((m, t) => (t.amount > m ? t.amount : m), 0n) >= MAX160 ? MAX : 0n);
        if (x.tokens.length > 3) f("multi_token_permit", "medium", `one signature approves ${x.tokens.length} tokens at once`); break;
      case "permit2_transfer_signature": checkSpender(x.spender, "signed Permit2 transfer", null); f("offchain_signature", "info", "the spender can move the listed tokens once with this signature"); break;
      case "seaport_order_signature":
        if (x.consideration_to_offerer === 0) f("listing_pays_you_nothing", "critical", "marketplace order signature where nothing is paid to the signer: classic NFT drainer listing");
        else f("marketplace_listing", "low", `Seaport order: ${x.offer_items} item(s) offered, ${x.consideration_to_offerer} payment(s) to you; check the price`); break;
      case "unknown_typed_data": f("unknown_typed_data", "medium", `typed data '${x.primaryType}' is not a type we decode; read it before signing`); break;
      case "transfer": case "transferFrom": case "safeTransferFrom": case "permit2TransferFrom": case "safeTransferFrom1155":
        if (x.recipient === "0x0000000000000000000000000000000000000000") f("transfer_to_zero_address", "high", "tokens sent to the zero address are burned");
        else if (x.recipient && x.token && lc(x.recipient) === lc(x.token)) f("transfer_to_token_contract", "high", "recipient is the token contract itself; tokens are usually lost");
        break;
      case "unknown": f("unknown_function", "medium", `function ${x.selector}${ctx.sigNames && ctx.sigNames[x.selector] ? " (" + ctx.sigNames[x.selector] + ")" : ""} is not one we decode`); break;
      case "urExecute": case "urExecuteDeadline": f("router_commands_not_decoded", "low", "Universal Router command batch; inner commands are not decoded"); break;
      default: break;
    }
  }
  if (a.fn !== "native_transfer" && ctx.kind === "transaction" && ctx.target && codeKnown(ctx.target) && !hasCode(ctx.target) && !is7702(ctx.target)) f("calldata_to_wallet", "medium", "calldata sent to an address with no contract code");
  if (ctx.kind === "signature" && a.chain_id !== null && a.chain_id !== undefined && a.chain_id !== 8453) f("chain_not_base", "medium", `signature domain chainId ${a.chain_id}; on-chain checks ran on Base only`);
  for (const { role, address } of ctx.roles || []) if (ctx.sanctioned.has(address)) f("sanctioned_address", "critical", `${role} ${address} is on the OFAC SDN list (snapshot ${OFAC_EVM_SNAPSHOT_DATE})`);
  if (ctx.sim && ctx.sim.checked && ctx.sim.success === false) f("simulation_reverts", "medium", `eth_call reverts: ${ctx.sim.revert_reason || "no reason"}`);
  if (ctx.valueWei && ctx.valueWei > 0n && ctx.target && ctx.verified && ctx.verified[lc(ctx.target)] === false && !ctx.known[lc(ctx.target)]) f("value_to_unverified_contract", "medium", "sends ETH to a contract whose source is not verified");
  // de-duplicate by id+detail
  const seen = new Set();
  return flags.filter((x) => { const k = x.id + x.detail; if (seen.has(k)) return false; seen.add(k); return true; });
}

function revertReason(err) {
  if (!err) return null;
  const msg = typeof err === "string" ? err : err.error || err.message || JSON.stringify(err);
  return String(msg).slice(0, 160);
}

export const txGuardTool = {
  slug: "tx-guard",
  path: "/api/x402/tx-guard",
  method: "POST",
  priceAtomic: 10000,
  priceLabel: "0.01",
  serviceName: "Sipiteno Tx Guard (pre-sign check, Base)",
  tags: ["wallet", "transaction", "approval", "permit2", "drainer", "pre-sign", "base", "security", "agent-safety"],
  description:
    "Check a Base transaction or EIP-712 signature before your agent signs it. Decodes approve, setApprovalForAll, transfers, EIP-2612 and Permit2 permits, Seaport orders and multicall; flags unlimited approvals, approvals to plain wallets, unverified spenders, OFAC-listed addresses and failing simulations (eth_call). Returns allow, warn or block with reasons. Never signs or sends. POST JSON {to,data,value,from} or {typed_data}. $0.01 USDC on Base. Not charged if Base RPC is unreachable.",
  params: {
    to: { description: "Transaction target address (0x…40 hex). Required unless typed_data is given" },
    data: { description: "Calldata hex (0x…), empty for a plain ETH transfer" },
    value: { description: "ETH value in wei, decimal or 0x hex (default 0)" },
    from: { description: "Optional signer address, enables simulation as that wallet and current allowance" },
    typed_data: { type: ["object", "string"], description: "Optional EIP-712 payload (eth_signTypedData_v4: domain, types, primaryType, message) instead of a transaction" },
  },
  required: [],
  exampleQuery: { to: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", data: "0x095ea7b30000000000000000000000001111111111111111111111111111111111111111ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff", from: "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85" },
  outputSchema: {
    type: "object",
    properties: {
      kind: { type: "string", enum: ["transaction", "signature"] }, verdict: { type: "string", enum: ["allow", "warn", "block"] }, risk_score: { type: "integer" },
      summary: { type: "string" }, action: { type: "object" }, flags: { type: "array", items: { type: "object" } }, simulation: { type: "object" }, checked_at: { type: "string" }, "chain": { "type": "string" }, "current_allowance": { "type": "string" }, "sources": { "type": "array" }, "note": { "type": "string" } },
    required: ["kind", "verdict", "risk_score", "summary", "action", "flags", "checked_at"],
  },
  outputExample: {
    kind: "transaction", chain: "base", verdict: "block", risk_score: 90,
    summary: "approve: UNLIMITED USDC to 0x1111…1111 (plain wallet, no contract code)",
    action: { fn: "approve", selector: "0x095ea7b3", token: { address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", symbol: "USDC", decimals: 6 }, spender: { address: "0x1111111111111111111111111111111111111111", is_contract: false, known_as: null }, amount: { raw: "115792089237316195423570985008687907853269984665640564039457584007913129639935", formatted: "unlimited", unlimited: true } },
    flags: [{ id: "approval_to_eoa", severity: "critical", detail: "token allowance to 0x1111…, a plain wallet (no contract code). Approvals to wallets are the usual phishing-drainer pattern" }, { id: "unlimited_approval", severity: "high", detail: "unlimited allowance; prefer the exact amount" }],
    simulation: { checked: true, success: true, revert_reason: null, gas_estimate: 55000 }, current_allowance: "0",
    checked_at: "2026-12-05T08:00:00.000Z", sources: ["Base JSON-RPC", "OFAC SDN EVM snapshot 2026-12-04", "Sourcify (optional)"],
    note: "Rule-based signals, not a guarantee. A clean result does not prove a contract is safe; a warn can be normal for new protocols.",
  },
  validate(q) {
    const hasTd = q.typed_data !== undefined && q.typed_data !== null && q.typed_data !== "";
    if (hasTd) {
      let td;
      try { td = decodeTypedData(q.typed_data); } catch (e) { return { ok: false, error: "invalid_typed_data", hint: String(e.message || e).slice(0, 120) }; }
      if (JSON.stringify(q.typed_data).length > 50000) return { ok: false, error: "typed_data_too_large", hint: "max 50,000 characters" };
      if (q.from !== undefined && q.from !== "" && !isAddr(q.from)) return { ok: false, error: "invalid_from", hint: "from=0x…40 hex" };
      return { ok: true, value: { kind: "signature", td, from: q.from ? lc(q.from) : null } };
    }
    if (!isAddr(q.to)) return { ok: false, error: "invalid_to", hint: "to=0x…40 hex (or send typed_data for a signature request)" };
    const data = q.data === undefined || q.data === null ? "0x" : String(q.data).trim();
    if (!/^0x([0-9a-fA-F]{2})*$/.test(data)) return { ok: false, error: "invalid_data", hint: "data must be 0x-prefixed even-length hex" };
    if (data.length > 200002) return { ok: false, error: "data_too_large", hint: "max 100 KB of calldata" };
    if (data.length > 2 && data.length < 10) return { ok: false, error: "invalid_data", hint: "calldata shorter than a 4-byte selector" };
    const value = parseBig(q.value);
    if (value === null || value < 0n || value > MAX) return { ok: false, error: "invalid_value", hint: "value in wei, decimal or 0x hex" };
    if (q.from !== undefined && q.from !== "" && q.from !== null && !isAddr(q.from)) return { ok: false, error: "invalid_from", hint: "from=0x…40 hex" };
    return { ok: true, value: { kind: "transaction", to: lc(q.to), data: data.toLowerCase(), value, from: q.from ? lc(q.from) : null } };
  },
  async run(v, ctx) {
    const r = await analyzeTx(v, ctx);
    if (r && r.ok) delete r.meta;
    return r;
  },
};

// Full analysis with read-completeness meta (used by Sign-or-Stop to refuse to charge for an unknown verdict).
export async function analyzeTx(v, { fetch: fetchImpl, env, lookup } = {}) {
  const rpcs = env && env.BASE_RPC_URL ? [env.BASE_RPC_URL, ...RPCS] : RPCS;
  const action = v.kind === "signature" ? v.td : decodeCall(v.to, v.data);
  const target = v.kind === "transaction" ? v.to : null;
  const roles = rolesOf(action, target);
  const addrs = [...new Set(roles.map((r) => r.address))].slice(0, 12);
  const primaryToken = action.token || (action.tokens && action.tokens[0] && action.tokens[0].token) || null;
  const spender = action.spender || action.operator || null;
  const calls = addrs.map((a) => ["eth_getCode", [a, "latest"]]);
  const iTok = calls.length;
  if (isAddr(primaryToken)) calls.push(["eth_call", [{ to: primaryToken, data: "0x95d89b41" }, "latest"]], ["eth_call", [{ to: primaryToken, data: "0x313ce567" }, "latest"]]);
  let iAllow = -1;
  if (isAddr(primaryToken) && isAddr(spender) && v.from && !action.via_permit2) { iAllow = calls.length; calls.push(["eth_call", [{ to: primaryToken, data: "0xdd62ed3e" + pad(v.from) + pad(spender) }, "latest"]]); }
  let iSim = -1, iGas = -1;
  if (v.kind === "transaction") {
    const tx = { to: v.to, data: v.data, value: "0x" + v.value.toString(16), ...(v.from ? { from: v.from } : {}) };
    iSim = calls.length; calls.push(["eth_call", [tx, "latest"]]);
    iGas = calls.length; calls.push(["eth_estimateGas", [tx]]);
  }
  calls.push(["eth_chainId", []]);
  let out;
  try { out = await batch(fetchImpl, calls, rpcs); } catch (e) {
    return { ok: false, status: 502, error: "base_rpc_unreachable", note: "Base RPC did not answer, so no payment was taken. Retry later.", details: String(e.message || e).slice(0, 100) };
  }
  const chainId = out[out.length - 1];
  if (chainId && typeof chainId === "string" && chainId !== "0x2105") return { ok: false, status: 502, error: "wrong_chain_rpc", note: "RPC is not Base mainnet; no payment was taken" };
  const code = {};
  let codeFailures = 0;
  addrs.forEach((a, i) => { const c = out[i]; if (typeof c === "string") code[a] = c; else codeFailures++; });
  if (addrs.length && codeFailures === addrs.length) return { ok: false, status: 502, error: "base_rpc_unreachable", note: "Base RPC could not read contract code, so no payment was taken. Retry later." };
  let tokenMeta = null;
  if (isAddr(primaryToken) && typeof out[iTok] === "string") {
    const dec = typeof out[iTok + 1] === "string" && out[iTok + 1].length >= 66 ? Number(BigInt(out[iTok + 1].slice(0, 66))) : null;
    tokenMeta = { address: lc(primaryToken), symbol: decodeString(out[iTok]), decimals: dec !== null && dec <= 36 ? dec : null };
  }
  let sim = { checked: false };
  if (iSim >= 0) {
    const r = out[iSim]; const g = out[iGas];
    if (typeof r === "string") sim = { checked: true, success: true, revert_reason: null, gas_estimate: typeof g === "string" ? Number(BigInt(g)) : null, as_from: v.from || null };
    else if (r && r.error) sim = { checked: true, success: false, revert_reason: revertReason(r), gas_estimate: null, as_from: v.from || null };
    if (!v.from) sim.note = "simulated without a from address; pass from for a signer-specific result";
  }
  // Sourcify verification for spender/target contracts that are not well known (optional, never blocks the answer)
  const verified = {};
  const toVerify = [...new Set([spender, target].filter((a) => isAddr(a) && !KNOWN_SPENDERS[lc(a)] && typeof code[lc(a)] === "string" && code[lc(a)].length > 2 && !code[lc(a)].startsWith("0xef0100")).map(lc))].slice(0, 2);
  await Promise.all(toVerify.map(async (a) => {
    try { const sr = await fetchJson(fetchImpl, "https://sourcify.dev/server/v2/contract/8453/" + a, { timeout: 5000, lookup }); verified[a] = sr.status === 200 ? true : sr.status === 404 ? false : null; } catch { verified[a] = null; }
  }));
  // selector names for unknown functions (optional)
  const sigNames = {};
  const unknownSels = [...new Set([action, ...(action.inner || [])].filter((x) => x.fn === "unknown").map((x) => x.selector))].slice(0, 3);
  await Promise.all(unknownSels.map(async (s) => {
    try { const r = await fetchJson(fetchImpl, "https://api.4byte.sourcify.dev/signature-database/v1/lookup?function=" + s + "&filter=true", { timeout: 4000, lookup }); const n = r.json && r.json.result && r.json.result.function && r.json.result.function[s]; if (n && n[0]) sigNames[s] = n[0].name; } catch { /* optional */ }
  }));
  const flags = assessAction(action, { code, known: KNOWN_SPENDERS, sanctioned: OFAC_EVM, valueWei: v.kind === "transaction" ? v.value : 0n, sim, verified, sigNames, roles, kind: v.kind, target });
  const { verdict, risk_score } = verdictOf(flags);
  // response shaping
  const amt = action.amount !== undefined && action.amount !== null ? action.amount : null;
  const unlimited = amt !== null && amt >= UNLIMITED_FLOOR;
  const spInfo = isAddr(spender) ? { address: lc(spender), is_contract: typeof code[lc(spender)] === "string" ? code[lc(spender)].length > 2 && !code[lc(spender)].startsWith("0xef0100") : null, known_as: KNOWN_SPENDERS[lc(spender)] || null, source_verified: verified[lc(spender)] ?? null } : null;
  const shown = { fn: action.fn, ...(action.selector ? { selector: action.selector } : {}), ...(sigNames[action.selector] ? { signature: sigNames[action.selector] } : {}), ...(tokenMeta ? { token: tokenMeta } : primaryToken ? { token: { address: lc(primaryToken) } } : {}), ...(spInfo ? { spender: spInfo } : {}), ...(action.recipient ? { recipient: lc(action.recipient) } : {}), ...(amt !== null ? { amount: { raw: amt.toString(), formatted: unlimited ? "unlimited" : fmtUnits(amt, tokenMeta && tokenMeta.decimals), unlimited } } : {}), ...(action.inner ? { inner: action.inner.map((x) => ({ fn: x.fn, selector: x.selector, spender: x.spender || x.operator || undefined, recipient: x.recipient || undefined, amount: x.amount !== undefined && x.amount !== null ? x.amount.toString() : undefined })) } : {}), ...(v.kind === "signature" ? { primary_type: action.primaryType, domain_name: action.domain_name, chain_id: action.chain_id, verifying_contract: action.verifying_contract } : {}), ...(action.fn === "seaport_order_signature" ? { offer_items: action.offer_items, consideration_to_you: action.consideration_to_offerer, other_recipients: action.other_recipients } : {}), ...(action.tokens ? { tokens: action.tokens.map((t) => ({ token: t.token, amount: t.amount !== undefined && t.amount !== null ? t.amount.toString() : null })) } : {}) };
  const sym = tokenMeta && tokenMeta.symbol ? tokenMeta.symbol : "tokens";
  const who = spInfo ? (spInfo.known_as || spInfo.address.slice(0, 6) + "…" + spInfo.address.slice(-4)) + (spInfo.is_contract === false ? " (plain wallet, no contract code)" : "") : "";
  const summary = action.fn === "native_transfer" ? `send ${fmtUnits(v.value, 18)} ETH to ${v.to}` : spInfo ? `${action.fn}: ${unlimited ? "UNLIMITED " : amt !== null ? fmtUnits(amt, tokenMeta && tokenMeta.decimals) + " " : ""}${action.fn === "setApprovalForAll" ? "all NFTs" : sym} to ${who}` : action.recipient ? `${action.fn}: ${amt !== null ? fmtUnits(amt, tokenMeta && tokenMeta.decimals) : "?"} ${sym} to ${action.recipient}` : `${action.fn}${sigNames[action.selector] ? " " + sigNames[action.selector] : ""}`;
  let currentAllowance;
  if (iAllow >= 0 && typeof out[iAllow] === "string" && out[iAllow].length >= 66) { const ca = BigInt(out[iAllow].slice(0, 66)); currentAllowance = ca >= UNLIMITED_FLOOR ? "unlimited" : fmtUnits(ca, tokenMeta && tokenMeta.decimals); }
  const meta = { code_missing: addrs.filter((a) => code[a] === undefined), roles, sim_checked: sim.checked === true, top_fn: action.fn, inner_fns: (action.inner || []).map((x) => x.fn), flags };
  return {
    ok: true,
    meta,
    result: {
      kind: v.kind, chain: "base", verdict, risk_score, summary, action: shown, flags, ...(v.kind === "transaction" ? { simulation: sim } : {}),
      ...(currentAllowance !== undefined ? { current_allowance: currentAllowance } : {}),
      checked_at: new Date().toISOString(), sources: ["Base JSON-RPC", `OFAC SDN EVM snapshot ${OFAC_EVM_SNAPSHOT_DATE}`, "Sourcify (optional)"],
      note: "Rule-based signals, not a guarantee. A clean result does not prove a contract is safe; a warn can be normal for new protocols.",
    },
  };
}
