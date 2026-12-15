// Tests for x402-agent-market-share: pure mapping + live fetch with mocked fetch.
import { agentMarketShareTool as t, mapMarketShare } from "../api/_lib/x402tools/x402-agent-market-share.mjs";

let passed = 0, failed = 0;
const eq = (label, got, want) => {
  if (JSON.stringify(got) === JSON.stringify(want)) passed++;
  else { failed++; console.log(`FAIL ${label}: got=${JSON.stringify(got)} want=${JSON.stringify(want)}`); }
};

const stats = { agents_indexed: 27529, chains_breakdown: { base: 24215, eth: 3314 }, generated_at: "2026-12-12T11:49:36Z" };
const boards = {
  by_step_counts: { "1": 1840, "2": 151, "3": 22, "4": 191 },
  top_mcp: Array.from({ length: 50 }, (_, i) => ({ mcp_tools: i < 10 ? 60 : 1 })),
};
const pulse = { distinct_agents: { latest: 1200 } };

const out = mapMarketShare({ stats, boards, pulse });
eq("verdict", out.verdict, "demand_is_thin_but_real");
eq("agents_indexed", out.agents_indexed, 27529);
eq("chain split base", out.chain_split.base, 24215);
eq("ladder paying", out.ladder_counts.paying_customers, 191);
eq("paying share 1840 reachable -> ~0.104", out.paying_customers_share_of_reachable, 0.104);
eq("top10 tool share = 60*10 / (60*10+40) = 0.938", out.top10_mcp_tool_share_of_top50, 0.938);
eq("fresh pulse", out.distinct_agents_registered_latest_pulse, 1200);
eq("money_note mentions ladder", out.money_note.includes("191 with paying customers"), true);
eq("headline mentions concentration", out.headline.includes("concentrated"), true);

// thin demand branch
const thin = mapMarketShare({ stats: { ...stats, agents_indexed: 100 }, boards: { by_step_counts: { "1": 500, "4": 10 }, top_mcp: [] }, pulse });
eq("thin verdict", thin.verdict, "demand_extremely_thin");

// no demand branch
const none = mapMarketShare({ stats: { ...stats, agents_indexed: 100 }, boards: { by_step_counts: { "1": 500, "4": 0 }, top_mcp: [] }, pulse: null });
eq("none verdict", none.verdict, "no_proven_demand_yet");
eq("none action probes", none.action.includes("zero-cost"), true);

// null guard
eq("null stats -> null", mapMarketShare({ stats: null, boards: null, pulse: null }), null);

// tool shape
eq("slug", t.slug, "x402-agent-market-share");
eq("price", t.priceLabel, "0.005");
eq("validate empty", t.validate({}).ok, true);

// live run with mocked fetch
const mock = async (url) => ({
  ok: true,
  json: async () => url.includes("/stats") ? stats : url.includes("leaderboards") ? boards : pulse,
});
const live = await t.run({}, { fetch: mock });
eq("live ok", live.ok, true);
eq("live verdict", live.result.verdict, "demand_is_thin_but_real");
eq("live generated_at", live.result.generated_at, stats.generated_at);

// source unavailable path
const dead = await t.run({}, { fetch: async () => ({ ok: false }) });
eq("dead verdict", dead.result.verdict, "source_unavailable");

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
