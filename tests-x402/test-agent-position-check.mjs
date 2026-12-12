import { agentPositionCheckTool as t } from "../api/_lib/x402tools/x402-agent-position-check.mjs";

let pass = 0, fail = 0;
const eq = (name, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) { pass++; } else { fail++; console.log(`FAIL ${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); } };
const ok = (name, c) => { if (c) pass++; else { fail++; console.log(`FAIL ${name}`); } };

// happy path: pay with leftover
eq("pay verdict", (await t.run({ wallet_balance_usdc: 10, price_per_call: 0.002, planned_calls: 500, pending_commitments_usd: 2, daily_topup_usd: 0, days: 30 })).result.verdict, "pay");
eq("pay cost", (await t.run({ wallet_balance_usdc: 10, price_per_call: 0.002, planned_calls: 500, pending_commitments_usd: 2, daily_topup_usd: 0, days: 30 })).result.plan_cost_usd, 1);
eq("pay net", (await t.run({ wallet_balance_usdc: 10, price_per_call: 0.002, planned_calls: 500, pending_commitments_usd: 2, daily_topup_usd: 0, days: 30 })).result.net_position_usd, 8);
eq("pay shortfall zero", (await t.run({ wallet_balance_usdc: 10, price_per_call: 0.002, planned_calls: 500, pending_commitments_usd: 2, daily_topup_usd: 0, days: 30 })).result.shortfall_usd, 0);

// partial: cost under 2x net (6000 x 0.002 = 12, net 8, 12 <= 16)
eq("partial verdict", (await t.run({ wallet_balance_usdc: 10, price_per_call: 0.002, planned_calls: 6000, pending_commitments_usd: 2, daily_topup_usd: 0, days: 30 })).result.verdict, "partial");
eq("partial max calls", (await t.run({ wallet_balance_usdc: 10, price_per_call: 0.002, planned_calls: 6000, pending_commitments_usd: 2, daily_topup_usd: 0, days: 30 })).result.max_affordable_calls, 4000);
eq("partial shortfall", (await t.run({ wallet_balance_usdc: 10, price_per_call: 0.002, planned_calls: 6000, pending_commitments_usd: 2, daily_topup_usd: 0, days: 30 })).result.shortfall_usd, 4);

// skip: net covers under half
eq("skip verdict", (await t.run({ wallet_balance_usdc: 5, price_per_call: 0.002, planned_calls: 9000, pending_commitments_usd: 0, daily_topup_usd: 0, days: 30 })).result.verdict, "skip");
eq("skip shortfall", (await t.run({ wallet_balance_usdc: 5, price_per_call: 0.002, planned_calls: 9000, pending_commitments_usd: 0, daily_topup_usd: 0, days: 30 })).result.shortfall_usd, 13);

// topups carry the plan
eq("topup pay verdict", (await t.run({ wallet_balance_usdc: 1, price_per_call: 0.002, planned_calls: 1000, pending_commitments_usd: 0, daily_topup_usd: 0.1, days: 30 })).result.verdict, "pay");
eq("topup window", (await t.run({ wallet_balance_usdc: 1, price_per_call: 0.002, planned_calls: 1000, pending_commitments_usd: 0, daily_topup_usd: 0.1, days: 30 })).result.topup_window_usd, 3);

// validate: missing param
ok("missing param rejected", !t.validate({ wallet_balance_usdc: 1 }).ok);
// validate: zero price
ok("zero price rejected", !t.validate({ wallet_balance_usdc: 1, price_per_call: 0, planned_calls: 1, pending_commitments_usd: 0, daily_topup_usd: 0, days: 30 }).ok);
// validate: float calls
ok("float calls rejected", !t.validate({ wallet_balance_usdc: 1, price_per_call: 0.002, planned_calls: 1.5, pending_commitments_usd: 0, daily_topup_usd: 0, days: 30 }).ok);
// validate: days 0
ok("zero days rejected", !t.validate({ wallet_balance_usdc: 1, price_per_call: 0.002, planned_calls: 1, pending_commitments_usd: 0, daily_topup_usd: 0, days: 0 }).ok);
// validate: negative balance
ok("negative balance rejected", !t.validate({ wallet_balance_usdc: -1, price_per_call: 0.002, planned_calls: 1, pending_commitments_usd: 0, daily_topup_usd: 0, days: 30 }).ok);
// validate: days 366
ok("days 366 rejected", !t.validate({ wallet_balance_usdc: 1, price_per_call: 0.002, planned_calls: 1, pending_commitments_usd: 0, daily_topup_usd: 0, days: 366 }).ok);
// validate: happy
ok("happy validate passes", t.validate({ wallet_balance_usdc: 10, price_per_call: 0.002, planned_calls: 500, pending_commitments_usd: 2, daily_topup_usd: 0, days: 30 }).ok);
// validate: NaN
ok("NaN rejected", !t.validate({ wallet_balance_usdc: "abc", price_per_call: 0.002, planned_calls: 1, pending_commitments_usd: 0, daily_topup_usd: 0, days: 30 }).ok);

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
