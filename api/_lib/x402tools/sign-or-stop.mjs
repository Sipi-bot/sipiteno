// Sign-or-Stop (Base): one call before an agent signs -> allow / warn / block with reasons.
// Built on Tx Guard's decoder and chain reads. Adds the "unknown verdict = no charge" rule: if a chain read the verdict
// depends on failed, or the call could not be decoded, and nothing critical was found, we answer 422 verdict_unknown and
// never settle the payment (or spend a free call).
import { analyzeTx, txGuardTool } from "./tx-guard.mjs";
import { siwxDeclaration, claimFree, releaseFree, logEvent, freeTierInfo, SIWX_KEY } from "../sos-free.mjs";

export const RULES_VERSION = "sos-2026-12-05";
const UNDECODED = new Set(["unknown", "urExecute", "urExecuteDeadline", "unknown_typed_data"]);
const ADVICE = { allow: "sign", warn: "review before signing", block: "do not sign" };

export function judge(v, r) {
  const { meta, result } = r;
  const critical = meta.flags.some((f) => f.severity === "critical");
  const gaps = [];
  if (meta.code_missing.length) gaps.push(`could not read contract code for ${meta.code_missing.length} address(es) from Base RPC`);
  if (v.kind === "transaction" && !meta.sim_checked) gaps.push("eth_call simulation did not run");
  const fns = meta.inner_fns.length ? meta.inner_fns : [meta.top_fn];
  if (fns.some((f) => UNDECODED.has(f)) || (meta.top_fn === "multicall" && !meta.inner_fns.length)) gaps.push("the call is not one we can decode");
  const reasons = result.flags.filter((f) => f.severity !== "info").map((f) => `${f.severity}: ${f.detail}`);
  const shaped = {
    verdict: result.verdict, advice: ADVICE[result.verdict], risk_score: result.risk_score, summary: result.summary, reasons,
    kind: result.kind, chain: "base", flags: result.flags, action: result.action,
    ...(result.simulation ? { simulation: result.simulation } : {}), ...(result.current_allowance !== undefined ? { current_allowance: result.current_allowance } : {}),
    rules_version: RULES_VERSION, checked_at: result.checked_at, sources: result.sources, note: result.note,
  };
  if (gaps.length && !critical) {
    return { ok: false, status: 422, error: "verdict_unknown", note: "We could not reach a verdict, so no payment was taken. Review this request yourself before signing.",
      body: { verdict: "unknown", advice: "review before signing", unknown_because: gaps, partial: { ...shaped, verdict: undefined, advice: undefined } } };
  }
  return { ok: true, result: shaped };
}

export const signOrStopTool = {
  slug: "sign-or-stop",
  path: "/api/x402/sign-or-stop",
  method: "POST",
  priceAtomic: 10000,
  priceLabel: "0.01",
  serviceName: "Sipiteno Sign-or-Stop: pre-sign verdict for Base transactions",
  tags: ["pre-sign", "transaction-check", "approval", "permit2", "drainer", "wallet-safety", "base", "agent-safety", "eip-712"],
  description:
    "Ask before your agent signs: send a Base transaction or EIP-712 payload, get allow, warn or block with reasons. Flags approvals to plain wallets, unlimited allowances, Permit2/Seaport drains, OFAC addresses, failing simulations. Never signs. $0.01 USDC, settled only after a verdict; RPC failure or unknown verdict = no charge. Free: 20/wallet/UTC day via Sign-In-With-X, global cap 1,000/day.",
  params: txGuardTool.params,
  required: [],
  exampleQuery: txGuardTool.exampleQuery,
  outputSchema: {
    type: "object",
    properties: {
      verdict: { type: "string", enum: ["allow", "warn", "block"] }, advice: { type: "string" }, risk_score: { type: "integer" }, summary: { type: "string" },
      reasons: { type: "array", items: { type: "string" } }, kind: { type: "string", enum: ["transaction", "signature"] }, flags: { type: "array", items: { type: "object" } },
      action: { type: "object" }, simulation: { type: "object" }, rules_version: { type: "string" }, checked_at: { type: "string" }, "chain": { "type": "string" }, "current_allowance": { "type": "string" }, "sources": { "type": "array" }, "note": { "type": "string" } },
    required: ["verdict", "advice", "risk_score", "summary", "reasons", "kind", "flags", "rules_version", "checked_at"],
  },
  outputExample: {
      "verdict": "block",
      "advice": "do not sign",
      "risk_score": 90,
      "summary": "approve: UNLIMITED USDC to 0x1111…1111 (plain wallet, no contract code)",
      "reasons": [
        "critical: token allowance to 0x1111111111111111111111111111111111111111, a plain wallet (no contract code). Approvals to wallets are the usual phishing-drainer pattern",
        "high: unlimited allowance; prefer the exact amount"
      ],
      "kind": "transaction",
      "chain": "base",
      "flags": [
        {
          "id": "approval_to_eoa",
          "severity": "critical",
          "detail": "token allowance to 0x1111111111111111111111111111111111111111, a plain wallet (no contract code). Approvals to wallets are the usual phishing-drainer pattern"
        },
        {
          "id": "unlimited_approval",
          "severity": "high",
          "detail": "unlimited allowance; prefer the exact amount"
        }
      ],
      "action": {
        "fn": "approve",
        "selector": "0x095ea7b3",
        "token": {
          "address": "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
          "symbol": "USDC",
          "decimals": 6
        },
        "spender": {
          "address": "0x1111111111111111111111111111111111111111",
          "is_contract": false,
          "known_as": null,
          "source_verified": null
        },
        "amount": {
          "raw": "115792089237316195423570985008687907853269984665640564039457584007913129639935",
          "formatted": "unlimited",
          "unlimited": true
        }
      },
      "simulation": {
        "checked": true,
        "success": true,
        "revert_reason": null,
        "gas_estimate": 56589,
        "as_from": "0xe30f9cf88d8aa89b7265685318a7ab085d8e4b85"
      },
      "current_allowance": "0",
      "rules_version": "sos-2026-12-05",
      "checked_at": "2026-12-14T12:49:02.153Z",
      "sources": [
        "Base JSON-RPC",
        "OFAC SDN EVM snapshot 2026-12-04",
        "Sourcify (optional)"
      ],
      "note": "Rule-based signals, not a guarantee. A clean result does not prove a contract is safe; a warn can be normal for new protocols."
    },
  validate: (q) => txGuardTool.validate(q),
  async run(v, ctx) {
    const r = await analyzeTx(v, ctx);
    if (!r || !r.ok) return r;
    return judge(v, r);
  },
  // Free tier (SIWX) + metrics hooks used by servePaid.
  extraExtensions: () => ({ [SIWX_KEY]: siwxDeclaration("/api/x402/sign-or-stop") }),
  freeTier: { info: freeTierInfo, claim: (h, ctx) => claimFree(h, { ...ctx, path: "/api/x402/sign-or-stop" }), release: releaseFree },
  onEvent: logEvent,
};
