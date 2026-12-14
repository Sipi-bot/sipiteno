// x402-agent-market-share: how concentrated is real demand in the ERC-8004
// agent economy, and is it worth selling into? Source: Onchain Agent Intel's
// FREE public stats + leaderboards (no key, CC BY data). One call answers:
// how many agents are indexed, what share of them actually have paying
// customers, how concentrated advertised tool-count is (top-10 share of all
// advertised MCP tools), and how many new agents arrived in the latest
// daily pulse. A one-call "is the buyer side real" check for sellers and
// buyers deciding where to spend. $0.005 USDC on Base.
// Preview at /api/x402/x402-agent-market-share-preview.

const STATS = "https://api.onchainagentintel.io/v1/public/stats";
const LEADERBOARDS = "https://api.onchainagentintel.io/v1/public/leaderboards";
const PULSE = "https://api.onchainagentintel.io/v1/public/pulse";

function giniTop10Share(values) {
  // share of the top 10 (desc) over the total; 0 when nothing positive
  const v = values.filter((n) => typeof n === "number" && n > 0).sort((a, b) => b - a);
  const total = v.reduce((s, n) => s + n, 0);
  if (total <= 0) return 0;
  const top = v.slice(0, 10).reduce((s, n) => s + n, 0);
  return top / total;
}

// Pure mapping, tested separately from the live fetch.
export function mapMarketShare({ stats, boards, pulse }) {
  if (!stats || typeof stats !== "object" || !stats.agents_indexed) return null;
  const counts = (boards && boards.by_step_counts) || {};
  const reachable = Number(counts["1"] || 0);
  const transactReady = Number(counts["2"] || 0);
  const paymentVerified = Number(counts["3"] || 0);
  const paying = Number(counts["4"] || 0);
  const total = stats.agents_indexed;
  const payingShare = paying / Math.max(1, reachable || total);
  const top = (boards && boards.top_mcp) || [];
  const toolValues = top.map((a) => a.mcp_tools || 0);
  const top10ToolShare = giniTop10Share(toolValues);
  const fresh = (pulse && pulse.distinct_agents && pulse.distinct_agents.latest) || null;
  const verdict = payingShare >= 0.05 ? "demand_is_thin_but_real"
    : payingShare > 0 ? "demand_extremely_thin"
    : "no_proven_demand_yet";
  return {
    verdict,
    agents_indexed: total,
    chain_split: { base: (stats.chains_breakdown || {}).base ?? null, ethereum: (stats.chains_breakdown || {}).eth ?? null },
    ladder_counts: { reachable, transact_ready: transactReady, payment_verified: paymentVerified, paying_customers: paying },
    paying_customers_share_of_reachable: Math.round(payingShare * 1000) / 1000,
    top10_mcp_tool_share_of_top50: Math.round(top10ToolShare * 1000) / 1000,
    distinct_agents_registered_latest_pulse: fresh,
    money_note: `market share snapshot: ${total} agents indexed (${stats.chains_breakdown?.base ?? "?"} base / ${stats.chains_breakdown?.eth ?? "?"} eth); ladder: ${reachable} reachable, ${transactReady} transact-ready, ${paymentVerified} payment-verified, ${paying} with paying customers (${Math.round(payingShare * 1000) / 10}% of reachable); top 10 of the top-50 MCP agents hold ${Math.round(top10ToolShare * 100)}% of advertised tools; verdict ${verdict}`,
    headline: `${verdict}: of ${reachable} reachable agents only ${paying} show settled paying customers; tool supply is ${top10ToolShare >= 0.5 ? "heavily concentrated in 10 sellers" : "spread out"}`,
    action: verdict === "demand_is_thin_but_real"
      ? "sell into the paying segment: these buyers settle; price per call, verify delivery, keep latency low"
      : verdict === "demand_extremely_thin"
      ? "demand exists but is tiny: ship cheap probes, list in every free discovery lane, and do not pre-spend on infrastructure"
      : "no proven buyers on record yet: treat the space as pre-revenue, probe with zero-cost listings only",
  };
}

export const agentMarketShareTool = {
  slug: "x402-agent-market-share",
  path: "/api/x402/x402-agent-market-share",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno Agent Market Share",
  tags: ["agent-tools", "economics", "market-intel"],
  description:
    "x402-agent-market-share Is the ERC-8004 agent economy worth selling into? One call pulls the free Onchain Agent Intel index: total agents indexed, the trust funnel (reachable / transact-ready / payment-verified / paying customers), paying-customers share, top-10 concentration of advertised MCP tools, and fresh registrations from the daily pulse. Verdicts: demand_is_thin_but_real / demand_extremely_thin / no_proven_demand_yet. $0.005 on Base. Preview at the -preview URL.",
  params: {},
  required: [],
  exampleQuery: {},
  outputSchema: { type: "object", properties: { verdict: { type: "string" }, agents_indexed: { type: "number" }, "chain_split": { "type": "object" }, "ladder_counts": { "type": "object" }, "paying_customers_share_of_reachable": { "type": "number" }, "top10_mcp_tool_share_of_top50": { "type": "number" }, "distinct_agents_registered_latest_pulse": { "type": ["string", "null"] }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" }, "generated_at": { "type": "string" } }, required: ["verdict"] },
  outputExample: {
      "verdict": "demand_is_thin_but_real",
      "agents_indexed": 27557,
      "chain_split": {
        "base": 24237,
        "ethereum": 3320
      },
      "ladder_counts": {
        "reachable": 1850,
        "transact_ready": 154,
        "payment_verified": 28,
        "paying_customers": 188
      },
      "paying_customers_share_of_reachable": 0.102,
      "top10_mcp_tool_share_of_top50": 0.218,
      "distinct_agents_registered_latest_pulse": null,
      "money_note": "market share snapshot: 27557 agents indexed (24237 base / 3320 eth); ladder: 1850 reachable, 154 transact-ready, 28 payment-verified, 188 with paying customers (10.2% of reachable); top 10 of the top-50 MCP agents hold 22% of advertised tools; verdict demand_is_thin_but_real",
      "headline": "demand_is_thin_but_real: of 1850 reachable agents only 188 show settled paying customers; tool supply is spread out",
      "action": "sell into the paying segment: these buyers settle; price per call, verify delivery, keep latency low",
      "generated_at": "2026-12-14T12:14:41.822534+00:00"
    },
  validate() { return { ok: true, value: {} }; },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const _f = fetchImpl;
    let stats = null, boards = null, pulse = null;
    try {
      const r = await _f(STATS, { signal: AbortSignal.timeout(9000), headers: { "User-Agent": "sipiteno-x402-market-share/1.0" } });
      if (r.ok) stats = await r.json();
    } catch { /* fall through */ }
    try {
      const r = await _f(LEADERBOARDS + "?limit=50", { signal: AbortSignal.timeout(9000), headers: { "User-Agent": "sipiteno-x402-market-share/1.0" } });
      if (r.ok) boards = await r.json();
    } catch { /* fall through */ }
    try {
      const r = await _f(PULSE, { signal: AbortSignal.timeout(9000), headers: { "User-Agent": "sipiteno-x402-market-share/1.0" } });
      if (r.ok) pulse = await r.json();
    } catch { /* fall through */ }
    const out = mapMarketShare({ stats, boards, pulse });
    if (!out) {
      return { ok: true, result: {
        verdict: "source_unavailable",
        money_note: "market share snapshot: the free public index did not answer; verdict source_unavailable",
        headline: "source_unavailable: Onchain Agent Intel public stats did not return usable data this second",
        action: "retry once; the index re-scores every 15 minutes so a retry usually lands on fresh data",
      } };
    }
    out.generated_at = stats.generated_at || null;
    return { ok: true, result: out };
  },
};
