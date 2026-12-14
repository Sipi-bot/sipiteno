// x402-agent-trust-ladder: where does an ERC-8004 agent sit on the market's
// trust ladder before you pay it. Source: Onchain Agent Intel's FREE public
// agent summary (no payment needed for the fields we use, CC BY data). Input:
// agent_id (ERC-8004 agentId on Base or Ethereum) and chain. Verdict mirrors
// their 4-step ladder: indexed_only / reachable_not_monetized / monetized /
// monetized_with_customers. $0.002 USDC on Base.
// Preview at /api/x402/x402-agent-trust-ladder-preview.

const SOURCE = "https://api.onchainagentintel.io/v1/public/agent";
const CHAINS = ["base", "ethereum"];

// Pure mapping, tested separately from the live fetch.
export function mapLadder(payload) {
  if (!payload || typeof payload !== "object") return null;
  const s = payload.objective_signals || {};
  const named = payload.status_label || "";
  const paid = s.payments_received === true;
  const live = s.reachable === true && s.x402_supported === true;
  let verdict, headline, action;
  if (!live && !paid) {
    verdict = "indexed_only";
    headline = `indexed_only: agent "${payload.name || "unknown"}" is in the ERC-8004 registry but is not answering right now and has no settled payments on record`;
    action = "treat as unpayable until its endpoint answers; re-check before any budget is pointed at it, or pick another seller from the same category";
  } else if (live && !paid) {
    verdict = "reachable_not_monetized";
    headline = `reachable_not_monetized: "${payload.name || "unknown"}" answers and speaks x402, but no settled payment to its address is on record yet`;
    action = "safe for a probe call only: send one cheap request, verify delivery, and only then point a plan at it; do not hand it a recurring budget yet";
  } else if (paid && s.owner_named === undefined) {
    verdict = "monetized";
    headline = `monetized: "${payload.name || "unknown"}" is live and has settled x402 payments in`;
    action = "clear to buy: start cheap, confirm delivery quality, then scale the call plan within your pacing budget";
  } else {
    verdict = "monetized";
    headline = `monetized: "${payload.name || "unknown"}" is live with settled payments in`;
    action = "clear to buy: start cheap, confirm delivery quality, then scale the call plan within your pacing budget";
  }
  return {
    verdict,
    agent_name: payload.name || null,
    status_label: named || null,
    reachable: s.reachable === true,
    x402_supported: s.x402_supported === true,
    payments_received: paid,
    mcp_tool_count: typeof s.mcp_tool_count === "number" ? s.mcp_tool_count : 0,
    openapi_method_count: typeof s.openapi_method_count === "number" ? s.openapi_method_count : 0,
    last_indexed_at: s.last_indexed_at || null,
    money_note: `trust ladder for agent ${payload.name || "unknown"}: reachable ${s.reachable === true}, x402 ${s.x402_supported === true}, settled payments ${paid}, tools ${typeof s.mcp_tool_count === "number" ? s.mcp_tool_count : 0} MCP + ${typeof s.openapi_method_count === "number" ? s.openapi_method_count : 0} OpenAPI; verdict ${verdict}`,
    headline,
    action,
  };
}

export const agentTrustLadderTool = {
  slug: "x402-agent-trust-ladder",
  path: "/api/x402/x402-agent-trust-ladder",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Trust Ladder",
  tags: ["agent-tools", "economics", "ai-agents"],
  description:
    "x402-agent-trust-ladder Agent trust ladder: where does an ERC-8004 agent sit before you pay it. Live check against the public Onchain Agent Intel index: reachable, x402 support, settled payments, MCP/OpenAPI tool counts. Verdicts: indexed_only / reachable_not_monetized / monetized. Send agent_id= and chain=base|ethereum. $0.002 on Base. Preview at the -preview URL.",
  params: {
    agent_id: { description: "ERC-8004 agentId, whole number" },
    chain: { description: "chain the agent is registered on: base or ethereum" },
  },
  required: ["agent_id", "chain"],
  exampleQuery: { agent_id: "19353", chain: "base" },
  outputSchema: { type: "object", properties: { verdict: { type: "string" }, "agent_name": { "type": "string" }, "status_label": { "type": "string" }, "reachable": { "type": "boolean" }, "x402_supported": { "type": "boolean" }, "payments_received": { "type": "boolean" }, "mcp_tool_count": { "type": "number" }, "openapi_method_count": { "type": "number" }, "last_indexed_at": { "type": "string" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" }, "agent_id": { "type": "number" }, "chain": { "type": "string" } } },
  outputExample: {
      "verdict": "monetized",
      "agent_name": "Agent Zero",
      "status_label": "Has paying customers",
      "reachable": true,
      "x402_supported": true,
      "payments_received": true,
      "mcp_tool_count": 9,
      "openapi_method_count": 29,
      "last_indexed_at": "2026-12-14T06:09:22.689631+00:00",
      "money_note": "trust ladder for agent Agent Zero: reachable true, x402 true, settled payments true, tools 9 MCP + 29 OpenAPI; verdict monetized",
      "headline": "monetized: \"Agent Zero\" is live with settled payments in",
      "action": "clear to buy: start cheap, confirm delivery quality, then scale the call plan within your pacing budget",
      "agent_id": 19353,
      "chain": "base"
    },
  validate(q) {
    const id = Number(q?.agent_id);
    if (!Number.isInteger(id) || id < 1 || id > 1e8) return { ok: false, error: "agent_id_invalid" };
    const chain = String(q?.chain || "").toLowerCase();
    if (!CHAINS.includes(chain)) return { ok: false, error: "chain_invalid" };
    return { ok: true, value: { agent_id: id, chain } };
  },
  async run(v) {
    let payload = null;
    try {
      const res = await fetch(`${SOURCE}/${v.chain}/${v.agent_id}`, {
        signal: AbortSignal.timeout(9000),
        headers: { "User-Agent": "sipiteno-x402-trust-ladder/1.0" },
      });
      if (res.ok) {
        const j = await res.json();
        payload = j.agent || j;
      }
    } catch { /* fall through to source_unavailable */ }
    if (!payload || typeof payload !== "object" || !("objective_signals" in payload)) {
      return { ok: true, result: {
        verdict: "source_unavailable",
        agent_id: v.agent_id,
        chain: v.chain,
        money_note: `trust ladder for ERC-8004 agent ${v.agent_id} on ${v.chain}: source index did not return a usable profile this second; verdict source_unavailable`,
        headline: `source_unavailable: the public index returned no usable profile for agent ${v.agent_id} on ${v.chain}`,
        action: "retry once; if it stays empty the agent is likely not registered in the ERC-8004 index at all, so treat it as unverified and demand its own .well-known card instead",
      } };
    }
    const out = mapLadder(payload);
    out.agent_id = v.agent_id;
    out.chain = v.chain;
    return { ok: true, result: out };
  },
};
