import { agentFleetBudgetTool as t } from "../api/_lib/x402tools/x402-agent-fleet-budget.mjs";

let pass = 0, fail = 0;
const eq = (name, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) { pass++; } else { fail++; console.log(`FAIL ${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); } };
const ok = (name, c) => { if (c) pass++; else { fail++; console.log(`FAIL ${name}`); } };
const run = async (q) => (await t.run(q)).result;

// A healthy: budget 300, 30d, price 0.002, counts 500+400+300+200+100=1500 -> 3/day, 90/window
// reserve 10% = 30 -> spendable 270, ratio 90/270 = 0.333 -> fleet_healthy
const A = { fleet_budget_usd: 300, days: 30, price_usd: 0.002, call_counts: "500,400,300,200,100", reserve_pct: 10 };
eq("healthy verdict", (await run(A)).verdict, "fleet_healthy");
eq("healthy fleet calls", (await run(A)).fleet_calls_per_day, 1500);
eq("healthy daily spend", (await run(A)).fleet_daily_spend_usd, 3);
eq("healthy monthly spend", (await run(A)).fleet_monthly_spend_usd, 90);
eq("healthy spendable", (await run(A)).spendable_usd, 270);
eq("healthy per-agent allowance", (await run(A)).per_agent_daily_allowance_usd, 1.8);
eq("healthy dry day capped at window", (await run(A)).dry_day, 30);
eq("healthy cap-top saving (500-300 median)*0.002*30=12", (await run(A)).cap_top_at_median_saving_usd, 12);

// B tight: budget 75, spendable 67.5, monthly 72 (2.4/day), ratio 1.0667 -> fleet_tight, dry floor(67.5/2.4)=28
const B = { fleet_budget_usd: 75, days: 30, price_usd: 0.002, call_counts: "500,400,300", reserve_pct: 10 };
eq("tight verdict", (await run(B)).verdict, "fleet_tight");
eq("tight dry day", (await run(B)).dry_day, 28);

// C overburn: budget 60, spendable 54, monthly 72, ratio 1.333 -> fleet_overburn, dry 22
const C = { fleet_budget_usd: 60, days: 30, price_usd: 0.002, call_counts: "500,400,300", reserve_pct: 10 };
eq("overburn verdict", (await run(C)).verdict, "fleet_overburn");
eq("overburn dry day", (await run(C)).dry_day, 22);

// single agent fleet works (10/10 spendable = ratio 1.0 -> tight is correct: exactly at budget)
eq("single agent fleet", (await run({ fleet_budget_usd: 10, days: 10, price_usd: 0.002, call_counts: "500", reserve_pct: 0 })).verdict, "fleet_tight");

// validate rejections
ok("missing param rejected", !t.validate({ fleet_budget_usd: 1, days: 5, price_usd: 0.002, call_counts: "1" }).ok);
ok("float call count rejected", !t.validate({ fleet_budget_usd: 1, days: 5, price_usd: 0.002, call_counts: "1.5,2", reserve_pct: 0 }).ok);
ok("reserve over 50 rejected", !t.validate({ fleet_budget_usd: 1, days: 5, price_usd: 0.002, call_counts: "1", reserve_pct: 60 }).ok);
ok("float days rejected", !t.validate({ fleet_budget_usd: 1, days: 5.5, price_usd: 0.002, call_counts: "1", reserve_pct: 0 }).ok);
ok("zero price rejected", !t.validate({ fleet_budget_usd: 1, days: 5, price_usd: 0, call_counts: "1", reserve_pct: 0 }).ok);
ok("empty call_counts rejected", !t.validate({ fleet_budget_usd: 1, days: 5, price_usd: 0.002, call_counts: ",,", reserve_pct: 0 }).ok);

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
