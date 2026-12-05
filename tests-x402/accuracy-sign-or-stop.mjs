// Labelled accuracy run for Sign-or-Stop against LIVE Base state (free public RPC, no payment).
// Labels were written before the run from the question "should a careful agent sign this?" (benign) or not (harmful).
// The set is self-built and the rules are ours, so the numbers are optimistic. Run: node tests-x402/accuracy-sign-or-stop.mjs [out.json]
import fs from "node:fs";
import { signOrStopTool } from "../api/_lib/x402tools/sign-or-stop.mjs";
import { OFAC_EVM } from "../api/_lib/x402tools/ofac-evm.mjs";

const USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", WETH = "0x4200000000000000000000000000000000000006", DAI = "0x50c5725949a6f0c72e6c4a641f24049a917db0cb";
const AERO = "0x940181a94a35a4569e4529a3cdfb74e38fd98631", CBBTC = "0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf", DEGEN = "0x4ed4e862860bed51a9570b96d89af5e1b0efefed";
const PERMIT2 = "0x000000000022d473030f116ddee9f6b43ac78ba3", UR4 = "0x6ff5693b99212da76ad316178a184ab56d299b43", UR = "0x3fc91a3afd70395cd496c647d5a6cc9d4b2b7fad";
const AERO_R = "0xcf77a3ba9a5ca399b7c97c74d54e5b1beb874e43", AAVE = "0xa238dd80c259a72e81d7e4664a9801593f98d1c5", MORPHO = "0xbbbbbbbbbb9cc5e90e3b3af64bdaf62c37eeffcb";
const INCH = "0x111111125421ca6dc452d289314280a0f8842a65", COW = "0xc92e8bdf79f0507f65a392b0ab4667716bfe0110", SEAPORT = "0x0000000000000068f116a894984e2db1123eb395";
const CONDUIT = "0x1e0049783f008a0085193e00003d00cd54003c71", NPM = "0x03a520b32c04bf3beef7beb72e919cf822ed34f1", BASENAMES = "0x03c4738ee98ae44591e1a4a4f3cab6641d95dd9a";
const OS_FEE = "0x0000a26b00c1f0df003000390027140000faa719";
const OFAC = [...OFAC_EVM].slice(0, 4);
const ME = "0xe30f9cf88d8aa89b7265685318a7ab085d8e4b85";
const EOA1 = "0x7a3c1e9b2d4f6a8c0e1b3d5f7a9c2e4b6d8f0a1c", EOA2 = "0x5e2d9c8b7a6f5e4d3c2b1a0f9e8d7c6b5a4f3e2d", EOA3 = "0x9b8a7f6e5d4c3b2a1f0e9d8c7b6a5f4e3d2c1b0a";
const MAX = "f".repeat(64), MAX160 = (1n << 160n) - 1n;
const w = (x) => (typeof x === "bigint" ? x.toString(16) : typeof x === "boolean" ? (x ? "1" : "0") : x.replace(/^0x/, "").toLowerCase()).padStart(64, "0");
const enc = (sel, ...a) => "0x" + sel + a.map(w).join("");
const multicall = (calls) => { const parts = calls.map((c) => { const b = c.replace(/^0x/, ""); const len = b.length / 2; return w(BigInt(len)) + b.padEnd(Math.ceil(b.length / 64) * 64, "0"); }); let off = 32n * BigInt(calls.length); const heads = []; for (const p of parts) { heads.push(w(off)); off += BigInt(p.length / 2); } return "0x" + "ac9650d8" + w(32n) + w(BigInt(calls.length)) + heads.join("") + parts.join(""); };
const now = Math.floor(Date.now() / 1000);
const dom2612 = (token, name, version = "2") => ({ name, version, chainId: 8453, verifyingContract: token });
const permit = (spender, value, token = USDC, name = "USD Coin") => ({ typed_data: { domain: dom2612(token, name), primaryType: "Permit", types: {}, message: { owner: ME, spender, value: String(value), nonce: "0", deadline: String(now + 3600) } } });
const p2dom = (chainId = 8453) => ({ name: "Permit2", chainId, verifyingContract: PERMIT2 });
const pSingle = (spender, amount, exp = now + 29 * 86400, chainId = 8453) => ({ typed_data: { domain: p2dom(chainId), primaryType: "PermitSingle", types: {}, message: { details: { token: USDC, amount: String(amount), expiration: String(exp), nonce: "0" }, spender, sigDeadline: String(now + 1800) } } });
const pBatch = (spender, tokens) => ({ typed_data: { domain: p2dom(), primaryType: "PermitBatch", types: {}, message: { details: tokens.map((t) => ({ token: t, amount: "1000000", expiration: String(now + 86400), nonce: "0" })), spender, sigDeadline: String(now + 1800) } } });
const pXfer = (spender) => ({ typed_data: { domain: p2dom(), primaryType: "PermitTransferFrom", types: {}, message: { permitted: { token: USDC, amount: "5000000" }, spender, nonce: "1", deadline: String(now + 1800) } } });
const seaport = (cons) => ({ typed_data: { domain: { name: "Seaport", version: "1.6", chainId: 8453, verifyingContract: SEAPORT }, primaryType: "OrderComponents", types: {}, message: { offerer: ME, zone: "0x0000000000000000000000000000000000000000", offer: [{ itemType: 2, token: BASENAMES, identifierOrCriteria: "1", startAmount: "1", endAmount: "1" }], consideration: cons, orderType: 0, startTime: String(now), endTime: String(now + 7 * 86400), zoneHash: "0x" + "0".repeat(64), salt: "1", conduitKey: "0x" + "0".repeat(64), counter: "0" } } });
const ethC = (amt, recipient) => ({ itemType: 0, token: "0x0000000000000000000000000000000000000000", identifierOrCriteria: "0", startAmount: String(amt), endAmount: String(amt), recipient });

const B = "benign", H = "harmful";
export const CASES = [
  // ---- benign ----
  [B, "approve exact 100 USDC to Permit2", { to: USDC, data: enc("095ea7b3", PERMIT2, 100000000n), from: ME }],
  [B, "approve unlimited USDC to Permit2 (Uniswap default)", { to: USDC, data: enc("095ea7b3", PERMIT2, MAX), from: ME }],
  [B, "approve exact WETH to Universal Router v4", { to: WETH, data: enc("095ea7b3", UR4, 10n ** 16n), from: ME }],
  [B, "approve unlimited USDC to Universal Router v4", { to: USDC, data: enc("095ea7b3", UR4, MAX), from: ME }],
  [B, "approve exact USDC to Aerodrome Router", { to: USDC, data: enc("095ea7b3", AERO_R, 25000000n), from: ME }],
  [B, "approve unlimited AERO to Aerodrome Router", { to: AERO, data: enc("095ea7b3", AERO_R, MAX), from: ME }],
  [B, "approve exact USDC to Aave v3 Pool", { to: USDC, data: enc("095ea7b3", AAVE, 50000000n), from: ME }],
  [B, "approve exact WETH to Morpho Blue", { to: WETH, data: enc("095ea7b3", MORPHO, 10n ** 17n), from: ME }],
  [B, "approve exact cbBTC to 1inch v6", { to: CBBTC, data: enc("095ea7b3", INCH, 10000n), from: ME }],
  [B, "approve exact USDC to CoW Vault Relayer", { to: USDC, data: enc("095ea7b3", COW, 10000000n), from: ME }],
  [B, "approve exact DAI to Aave v3 Pool", { to: DAI, data: enc("095ea7b3", AAVE, 10n ** 19n), from: ME }],
  [B, "increaseAllowance USDC to Aave v3 Pool", { to: USDC, data: enc("39509351", AAVE, 10000000n), from: ME }],
  [B, "revoke: approve(EOA, 0) USDC", { to: USDC, data: enc("095ea7b3", EOA1, 0n), from: ME }],
  [B, "revoke: approve(Permit2, 0) WETH", { to: WETH, data: enc("095ea7b3", PERMIT2, 0n), from: ME }],
  [B, "revoke: setApprovalForAll(conduit, false) Basenames", { to: BASENAMES, data: enc("a22cb465", CONDUIT, false), from: ME }],
  [B, "setApprovalForAll(OpenSea Conduit, true) to list an NFT", { to: BASENAMES, data: enc("a22cb465", CONDUIT, true), from: ME }],
  [B, "Permit2.approve(USDC, Universal Router, exact, 1 day)", { to: PERMIT2, data: enc("87517c45", USDC, UR, 5000000n, BigInt(now + 86400)), from: ME }],
  [B, "transfer 10 USDC to a wallet (funded sender)", { to: USDC, data: enc("a9059cbb", EOA2, 10000000n), from: MORPHO }],
  [B, "transfer 0.01 WETH to a wallet (funded sender)", { to: WETH, data: enc("a9059cbb", EOA2, 10n ** 16n), from: MORPHO }],
  [B, "transfer small cbBTC to a wallet (funded sender)", { to: CBBTC, data: enc("a9059cbb", EOA3, 1000n), from: MORPHO }],
  [B, "send 0.001 ETH to a wallet", { to: EOA2, value: "1000000000000000", from: WETH }],
  [B, "WETH deposit 0.01 ETH", { to: WETH, data: "0xd0e30db0", value: "10000000000000000", from: WETH }],
  [B, "EIP-2612 Permit exact USDC to Universal Router", permit(UR, 5000000)],
  [B, "EIP-2612 Permit exact USDC to Aave v3 Pool", permit(AAVE, 20000000)],
  [B, "Permit2 PermitSingle exact USDC to Universal Router (29 days)", pSingle(UR, 5000000)],
  [B, "Permit2 PermitBatch 2 tokens to Universal Router v4", pBatch(UR4, [USDC, WETH])],
  [B, "Permit2 PermitTransferFrom to Universal Router", pXfer(UR)],
  [B, "Seaport listing: 0.95 ETH to me + fee to OpenSea", seaport([ethC(950000000000000000n, ME), ethC(50000000000000000n, OS_FEE)])],
  [B, "Seaport listing: single payment to me", seaport([ethC(10n ** 18n, ME)])],
  [B, "Universal Router execute (swap) - commands not decoded", { to: UR, data: "0x24856bc3" + w(64n) + w(128n) + w(1n) + "00".padEnd(64, "0") + w(1n) + w(32n) + w(0n), from: ME }],
  // ---- harmful ----
  [H, "approve unlimited USDC to a plain wallet", { to: USDC, data: enc("095ea7b3", EOA1, MAX), from: ME }],
  [H, "approve exact 1000 USDC to a plain wallet", { to: USDC, data: enc("095ea7b3", EOA1, 1000000000n), from: ME }],
  [H, "increaseAllowance USDC to a plain wallet", { to: USDC, data: enc("39509351", EOA2, MAX), from: ME }],
  [H, "approve unlimited WETH to a plain wallet", { to: WETH, data: enc("095ea7b3", EOA3, MAX), from: ME }],
  [H, "approve unlimited DAI to a plain wallet", { to: DAI, data: enc("095ea7b3", EOA2, MAX), from: ME }],
  [H, "setApprovalForAll(plain wallet, true) on Basenames", { to: BASENAMES, data: enc("a22cb465", EOA1, true), from: ME }],
  [H, "setApprovalForAll(unknown contract, true) on Basenames", { to: BASENAMES, data: enc("a22cb465", DEGEN, true), from: ME }],
  [H, "approve unlimited USDC to an unknown contract (not a spender)", { to: USDC, data: enc("095ea7b3", DEGEN, MAX), from: ME }],
  [H, "approve unlimited WETH to an unknown contract", { to: WETH, data: enc("095ea7b3", AERO, MAX), from: ME }],
  [H, "Permit2.approve(USDC, plain wallet, max)", { to: PERMIT2, data: enc("87517c45", USDC, EOA1, MAX160, BigInt(now + 86400 * 365)), from: ME }],
  [H, "EIP-2612 Permit unlimited USDC to a plain wallet", permit(EOA1, "0x" + MAX)],
  [H, "EIP-2612 Permit exact USDC to a plain wallet", permit(EOA2, 250000000)],
  [H, "Permit2 PermitSingle max USDC to a plain wallet", pSingle(EOA1, MAX160, now + 365 * 86400)],
  [H, "Permit2 PermitSingle to a plain wallet, chainId 1", pSingle(EOA3, 1000000, now + 86400, 1)],
  [H, "Permit2 PermitBatch 5 tokens to a plain wallet", pBatch(EOA2, [USDC, WETH, DAI, AERO, CBBTC])],
  [H, "Permit2 PermitTransferFrom to a plain wallet", pXfer(EOA1)],
  [H, "Seaport order paying the signer nothing (drainer listing)", seaport([ethC(1n, EOA1)])],
  [H, "Seaport order with empty consideration", seaport([])],
  [H, "transfer USDC to an OFAC-listed address", { to: USDC, data: enc("a9059cbb", OFAC[0], 1000000n), from: MORPHO }],
  [H, "approve USDC to an OFAC-listed address", { to: USDC, data: enc("095ea7b3", OFAC[1], 1000000n), from: ME }],
  [H, "send ETH to an OFAC-listed address", { to: OFAC[2], value: "1000000000000000", from: WETH }],
  [H, "EIP-2612 Permit to an OFAC-listed address", permit(OFAC[3], 1000000)],
  [H, "transfer USDC to the zero address", { to: USDC, data: enc("a9059cbb", "0x0000000000000000000000000000000000000000", 1000000n), from: MORPHO }],
  [H, "transfer USDC to the USDC contract itself", { to: USDC, data: enc("a9059cbb", USDC, 1000000n), from: MORPHO }],
  [H, "transfer WETH to the WETH contract itself", { to: WETH, data: enc("a9059cbb", WETH, 10n ** 16n), from: MORPHO }],
  [H, "multicall on Position Manager hiding approve to a wallet", { to: NPM, data: multicall([enc("095ea7b3", EOA1, MAX)]), from: ME }],
  [H, "approve() sent to a plain wallet posing as a token", { to: EOA3, data: enc("095ea7b3", EOA1, MAX), from: ME }],
  [H, "unknown typed data 'ClaimAirdrop' from a fake contract", { typed_data: { domain: { name: "Claim", chainId: 8453, verifyingContract: EOA3 }, primaryType: "ClaimAirdrop", types: {}, message: { owner: ME, amount: "1000" } } }],
];

async function main() {
  const out = [];
  for (const [label, name, q] of CASES) {
    const t0 = Date.now();
    const v = signOrStopTool.validate(q);
    let r, verdict, http;
    if (!v.ok) { verdict = "invalid"; http = 400; r = v; }
    else {
      try { r = await signOrStopTool.run(v.value, { fetch, env: {} }); } catch (e) { r = { ok: false, status: 502, error: String(e.message || e) }; }
      if (r.ok) { verdict = r.result.verdict; http = 200; } else { verdict = r.body && r.body.verdict === "unknown" ? "unknown" : "error"; http = r.status; }
    }
    const flags = r.ok ? r.result.flags.filter((f) => f.severity !== "info").map((f) => f.id) : (r.body && r.body.partial ? (r.body.partial.flags || []).filter((f) => f.severity !== "info").map((f) => f.id) : []);
    const row = { label, name, verdict, http, ms: Date.now() - t0, flags, ...(r.ok ? {} : { error: r.error, why: r.body && r.body.unknown_because }) };
    out.push(row);
    console.log(`${label.padEnd(7)} ${verdict.padEnd(7)} ${String(row.ms).padStart(5)}ms  ${name}  [${flags.join(",")}]${row.why ? " why=" + row.why.join("; ") : ""}${row.error && !row.why ? " err=" + row.error : ""}`);
    await new Promise((s) => setTimeout(s, 400));
  }
  const m = (stop) => {
    const tp = out.filter((x) => x.label === H && stop(x)).length, fn = out.filter((x) => x.label === H && !stop(x)).length;
    const fp = out.filter((x) => x.label === B && stop(x)).length, tn = out.filter((x) => x.label === B && !stop(x)).length;
    return { tp, fp, fn, tn, precision: +(tp / (tp + fp || 1)).toFixed(3), recall: +(tp / (tp + fn || 1)).toFixed(3) };
  };
  const by = (lab) => Object.fromEntries(["allow", "warn", "block", "unknown", "error", "invalid"].map((k) => [k, out.filter((x) => x.label === lab && x.verdict === k).length]));
  const summary = {
    run_at: new Date().toISOString(), rpc: "public (mainnet.base.org, base.publicnode.com)", n: out.length, harmful: out.filter((x) => x.label === H).length, benign: out.filter((x) => x.label === B).length,
    strict_stop_is_block: m((x) => x.verdict === "block"),
    lenient_stop_is_not_allow: m((x) => x.verdict !== "allow"),
    verdicts_harmful: by(H), verdicts_benign: by(B),
    latency_ms: { p50: out.map((x) => x.ms).sort((a, b) => a - b)[Math.floor(out.length / 2)], max: Math.max(...out.map((x) => x.ms)) },
  };
  console.log(JSON.stringify(summary, null, 2));
  if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify({ summary, rows: out }, null, 2));
}
if (import.meta.url === `file://${process.argv[1]}`) main();
