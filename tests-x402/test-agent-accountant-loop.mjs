// Tests for x402-agent-accountant-loop: pure mapping + run with mocked trust-ladder fetch.
import { accountantLoopTool as t, mapLoop } from "../api/_lib/x402tools/x402-agent-accountant-loop.mjs";

let passed = 0, failed = 0;
const eq = (label, got, want) => {
  if (JSON.stringify(got) === JSON.stringify(want)) passed++;
  else { failed++; console.log(`FAIL ${label}: got=${JSON.stringify(got)} want=${JSON.stringify(want)}`); }
};

const monetized = { result: { verdict: "monetized", agent_id: "19353", chain: "base" } };
const indexed = { result: { verdict: "indexed_only", agent_id: "1", chain: "base" } };

const buy = mapLoop({ verdictResult: monetized, budget: 5, plannedCalls: 10, plannedPrice: 0.002 });
eq("buy decision", buy.decision, "buy");
eq("remaining", buy.budget.remaining, 4.998);
eq("need", buy.planned_purchase.total, 0.02);
eq("ledger items", buy.ledger.length, 2);
eq("receipt onchain", buy.ledger[1].settled_onchain, true);
eq("headline proven", buy.headline.startsWith("buy:"), true);

const skip = mapLoop({ verdictResult: indexed, budget: 5, plannedCalls: 10, plannedPrice: 0.002 });
eq("do_not_buy", skip.decision, "do_not_buy");
eq("skip action mentions ladder", skip.action.includes("trust-ladder"), true);

const broke = mapLoop({ verdictResult: monetized, budget: 0.01, plannedCalls: 100, plannedPrice: 0.002 });
eq("insufficient_budget", broke.decision, "insufficient_budget");
eq("broke remaining floor", broke.budget.remaining, 0.008);
eq("broke affordable false", broke.planned_purchase.affordable, false);

// shape + validate
eq("slug", t.slug, "x402-agent-accountant-loop");
eq("price", t.priceLabel, "0.01");
eq("validate ok", t.validate({ agent_id: "19353" }).ok, true);
eq("validate missing", t.validate({}).ok, false);

// run path with mocked fetch (feeds trust-ladder's underlying API)
const stats = { agents_indexed: 27529, chains_breakdown: { base: 24215, eth: 3314 } };
const boards = { by_step_counts: { "1": 1840, "4": 191 }, top_mcp: [{ mcp_tools: 60 }] };
const mock = async (url) => ({ ok: true, json: async () => url.includes("/stats") ? stats : url.includes("leaderboards") ? boards : {} });
const live = await t.run({ agent_id: "19353", chain: "base" }, { fetch: mock });
eq("live ok", live.ok, true);
eq("live has decision", ["buy", "do_not_buy", "insufficient_budget"].includes(live.result.decision), true);
eq("receipt present", live.result.receipt_note.includes("accountant loop"), true);

// trust-ladder failure path still returns a decision
const dead = await t.run({ agent_id: "x" }, { fetch: async () => ({ ok: false }) });
eq("dead ok", dead.ok, true);
eq("dead decision valid", ["buy", "do_not_buy", "insufficient_budget", "do_not_buy"].includes(dead.result.decision), true);

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
