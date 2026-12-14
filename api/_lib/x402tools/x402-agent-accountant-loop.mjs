// x402-agent-accountant-loop: the Sipi Accountant Loop demo. One $0.01
// settlement that shows the closed loop: budget in -> the accountant checks
// the counterparty on the ERC-8004 trust ladder (live Onchain Agent Intel
// data), paces the remaining budget against your planned calls, and issues
// an itemized receipt + go/no-go before any purchase. This is the spending
// pattern a spawned agent should follow: check the seller, pace the budget,
// then buy. Counterparty agent must be proven (settled payments) or the
// loop returns do_not_buy. Preview at the -preview URL.
import { agentTrustLadderTool } from "./x402-agent-trust-ladder.mjs";

const CHECK_PRICE = 0.002; // book value of one internal trust check

export function mapLoop({ verdictResult, budget, plannedCalls, plannedPrice }) {
  const tl = verdictResult.result || {};
  const ladderVerdict = tl.verdict || "unknown";
  const spent = CHECK_PRICE;
  const remaining = Math.max(0, Math.round((budget - spent) * 10000) / 10000);
  const need = plannedCalls * plannedPrice;
  const canAfford = remaining >= need;
  const proven = ladderVerdict === "monetized";
  const go = proven && canAfford;
  return {
    decision: go ? "buy" : ladderVerdict !== "monetized" ? "do_not_buy" : "insufficient_budget",
    counterparty: { agent_id: verdictResult.result && tl.agent_id, chain: tl.chain, ladder_verdict: ladderVerdict },
    ledger: [
      { item: "trust-ladder check", usd: CHECK_PRICE },
      { item: "settlement (this call)", usd: 0.01, settled_onchain: true },
    ],
    budget: { starting: budget, spent_so_far: spent, remaining },
    planned_purchase: { calls: plannedCalls, price_per_call: plannedPrice, total: Math.round(need * 10000) / 10000, affordable: canAfford },
    receipt_note: `accountant loop: settled $0.01 onchain; ran the ladder check on counterparty ($${CHECK_PRICE.toFixed(3)}); verdict ${ladderVerdict}; ${plannedCalls} planned calls at $${plannedPrice} need $${need.toFixed(3)} of the remaining $${remaining}; decision ${go ? "buy" : ladderVerdict !== "monetized" ? "do_not_buy" : "insufficient_budget"}`,
    headline: go
      ? `buy: counterparty is proven on the ladder and $${remaining} covers the $${need.toFixed(3)} purchase`
      : ladderVerdict !== "monetized"
      ? `do_not_buy: counterparty is ${ladderVerdict} on the trust ladder, no proven paying history`
      : `insufficient_budget: remaining $${remaining} cannot cover $${need.toFixed(3)} of planned calls`,
    action: go
      ? "proceed with the planned calls; re-run this loop before any counterparty change"
      : ladderVerdict !== "monetized"
      ? "skip this counterparty or run x402-agent-trust-ladder for details; find a monetized alternative"
      : "top up the budget or reduce planned calls; never pay without pacing",
  };
}

export const accountantLoopTool = {
  slug: "x402-agent-accountant-loop",
  path: "/api/x402/x402-agent-accountant-loop",
  method: "GET",
  priceAtomic: 10000,
  priceLabel: "0.01",
  serviceName: "Sipiteno Accountant Loop",
  tags: ["agent-tools", "economics", "trust"],
  description:
    "x402-agent-accountant-loop The Sipi Accountant Loop: give an agent a budget and it refuses to pay blindly. One $0.01 onchain settlement runs the closed loop on any ERC-8004 counterparty: live trust-ladder check (proven payer or not), budget pacing against your planned calls, itemized receipt, and a buy / do_not_buy / insufficient_budget decision. The spending pattern every spawned agent should follow before each purchase. $0.01 on Base. Preview at the -preview URL.",
  params: {
    agent_id: { type: "string", description: "ERC-8004 agent id of the counterparty" },
    chain: { type: "string", description: "chain, default base" },
    budget_usdc: { type: "string", description: "session budget in USDC, default 5" },
    planned_calls: { type: "string", description: "planned paid calls to this counterparty, default 10" },
    planned_price_usd: { type: "string", description: "price per planned call in USD, default 0.002" },
  },
  required: ["agent_id"],
  exampleQuery: { agent_id: "19353", chain: "base", budget_usdc: "5", planned_calls: "10", planned_price_usd: "0.002" },
  outputSchema: { type: "object", properties: { decision: { type: "string" }, receipt_note: { type: "string" }, "counterparty": { "type": "object" }, "ledger": { "type": "array" }, "budget": { "type": "object" }, "planned_purchase": { "type": "object" }, "headline": { "type": "string" }, "action": { "type": "string" } }, required: ["decision", "receipt_note"] },
  outputExample: {
      "decision": "buy",
      "counterparty": {
        "agent_id": "19353",
        "chain": "base",
        "ladder_verdict": "monetized"
      },
      "ledger": [
        {
          "item": "trust-ladder check",
          "usd": 0.002
        },
        {
          "item": "settlement (this call)",
          "usd": 0.01,
          "settled_onchain": true
        }
      ],
      "budget": {
        "starting": 5,
        "spent_so_far": 0.002,
        "remaining": 4.998
      },
      "planned_purchase": {
        "calls": 10,
        "price_per_call": 0.002,
        "total": 0.02,
        "affordable": true
      },
      "receipt_note": "accountant loop: settled $0.01 onchain; ran the ladder check on counterparty ($0.002); verdict monetized; 10 planned calls at $0.002 need $0.020 of the remaining $4.998; decision buy",
      "headline": "buy: counterparty is proven on the ladder and $4.998 covers the $0.020 purchase",
      "action": "proceed with the planned calls; re-run this loop before any counterparty change"
    },
  validate(v = {}) {
    if (!v || !v.agent_id || !String(v.agent_id).trim()) return { ok: false, error: "agent_id is required" };
    return { ok: true, value: { agent_id: String(v.agent_id).trim() } };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const budget = parseFloat(v.budget_usdc || "5") || 5;
    const plannedCalls = parseInt(v.planned_calls || "10", 10) || 10;
    const plannedPrice = parseFloat(v.planned_price_usd || "0.002") || 0.002;
    let verdictResult;
    try {
      verdictResult = await agentTrustLadderTool.run({ agent_id: v.agent_id, chain: v.chain || "base" }, { fetch: fetchImpl });
    } catch (e) {
      verdictResult = { result: { verdict: "check_failed" } };
    }
    const out = mapLoop({ verdictResult, budget, plannedCalls, plannedPrice });
    return { ok: true, result: out };
  },
};
