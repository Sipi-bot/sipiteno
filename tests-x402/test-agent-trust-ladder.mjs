import { agentTrustLadderTool as t, mapLadder } from "../api/_lib/x402tools/x402-agent-trust-ladder.mjs";

let pass = 0, fail = 0;
const eq = (n, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) pass++; else { fail++; console.log(`FAIL ${n}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); } };
const ok = (n, c) => { if (c) pass++; else { fail++; console.log(`FAIL ${n}`); } };

const full = { name: "Agent Zero", status_label: "Live & monetized", objective_signals: { reachable: true, x402_supported: true, payments_received: true, mcp_tool_count: 60, openapi_method_count: 3, owner_named: true, last_indexed_at: "2026-12-12T00:00:00Z" } };
const liveOnly = { name: "Fresh Agent", objective_signals: { reachable: true, x402_supported: true, payments_received: false, mcp_tool_count: 4, openapi_method_count: 0 } };
const dead = { name: "Ghost Agent", objective_signals: { reachable: false, x402_supported: false, payments_received: false, mcp_tool_count: 0, openapi_method_count: 0 } };

eq("monetized verdict", mapLadder(full).verdict, "monetized");
eq("monetized money_note has counts", mapLadder(full).money_note.includes("60 MCP + 3 OpenAPI"), true);
eq("reachable_not_monetized", mapLadder(liveOnly).verdict, "reachable_not_monetized");
eq("indexed_only", mapLadder(dead).verdict, "indexed_only");
eq("indexed_only headline", mapLadder(dead).headline.includes("not answering"), true);
eq("action probe for liveOnly", mapLadder(liveOnly).action.includes("probe call only"), true);
eq("missing signals tolerated", mapLadder({ name: "x" }).verdict, "indexed_only");
eq("null payload", mapLadder(null), null);

// run(): source_unavailable path with a bogus id (live fetch, tolerate flaky source)
const r1 = await t.run({ agent_id: 999999999, chain: "base" });
ok("bogus id still ok:true", r1.ok === true);
ok("bogus id verdict sane", ["source_unavailable", "indexed_only", "reachable_not_monetized", "monetized"].includes(r1.result.verdict));

// validate
ok("missing chain rejected", !t.validate({ agent_id: 5 }).ok);
ok("bad chain rejected", !t.validate({ agent_id: 5, chain: "solana" }).ok);
ok("zero id rejected", !t.validate({ agent_id: 0, chain: "base" }).ok);
ok("float id rejected", !t.validate({ agent_id: 1.5, chain: "base" }).ok);
ok("huge id rejected", !t.validate({ agent_id: 2e9, chain: "base" }).ok);
ok("happy validate", t.validate({ agent_id: 19353, chain: "base" }).ok);
eq("validate lowercases chain", t.validate({ agent_id: 1, chain: "BASE" }).value.chain, "base");

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
