import { agentBudgetPacingTool as t } from "../api/_lib/x402tools/x402-agent-budget-pacing.mjs";

let pass = 0, fail = 0;
const eq = (name, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) { pass++; } else { fail++; console.log(`FAIL ${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); } };
const ok = (name, c) => { if (c) pass++; else { fail++; console.log(`FAIL ${name}`); } };
const run = async (q) => (await t.run(q)).result;

// paced: budget 50, 30d, cheap 200x0.002=0.4/day + heavy 5x0.5=2.5/day -> 2.9/day, plan 87 > 50? no: 2.9*30=87 > 50 -> squeezed!
// use budget 100: plan 87 <= 100 -> paced
eq("paced verdict", (await run({ budget_usdc: 100, days: 30, cheap_calls_per_day: 200, cheap_price_usd: 0.002, heavy_calls_per_day: 5, heavy_price_usd: 0.5 })).verdict, "paced");
eq("paced daily burn", (await run({ budget_usdc: 100, days: 30, cheap_calls_per_day: 200, cheap_price_usd: 0.002, heavy_calls_per_day: 5, heavy_price_usd: 0.5 })).daily_burn_usd, 2.9);
eq("paced plan cost", (await run({ budget_usdc: 100, days: 30, cheap_calls_per_day: 200, cheap_price_usd: 0.002, heavy_calls_per_day: 5, heavy_price_usd: 0.5 })).plan_cost_usd, 87);
eq("paced leftover buffer", (await run({ budget_usdc: 100, days: 30, cheap_calls_per_day: 200, cheap_price_usd: 0.002, heavy_calls_per_day: 5, heavy_price_usd: 0.5 })).burn_ratio, 0.87);
eq("paced dry day is window", (await run({ budget_usdc: 100, days: 30, cheap_calls_per_day: 200, cheap_price_usd: 0.002, heavy_calls_per_day: 5, heavy_price_usd: 0.5 })).dry_day, 30);

// squeezed: budget 50, same plan: 87/50 = 1.74 > 1.5 -> insolvent. use budget 65: 87/65 = 1.338 -> squeezed
eq("squeezed verdict", (await run({ budget_usdc: 65, days: 30, cheap_calls_per_day: 200, cheap_price_usd: 0.002, heavy_calls_per_day: 5, heavy_price_usd: 0.5 })).verdict, "squeezed");
eq("squeezed dry day", (await run({ budget_usdc: 65, days: 30, cheap_calls_per_day: 200, cheap_price_usd: 0.002, heavy_calls_per_day: 5, heavy_price_usd: 0.5 })).dry_day, 22);
// safe cheap: 65/30 - 2.5 = -0.333 -> 0; safe heavy: (65/30 - 0.4) / 0.5 = 3.53 -> 3
eq("squeezed safe cheap", (await run({ budget_usdc: 65, days: 30, cheap_calls_per_day: 200, cheap_price_usd: 0.002, heavy_calls_per_day: 5, heavy_price_usd: 0.5 })).safe_cheap_calls_per_day, 0);
eq("squeezed safe heavy", (await run({ budget_usdc: 65, days: 30, cheap_calls_per_day: 200, cheap_price_usd: 0.002, heavy_calls_per_day: 5, heavy_price_usd: 0.5 })).safe_heavy_calls_per_day, 3);

// insolvent: budget 40, plan 87, ratio 2.175 > 1.5
eq("insolvent verdict", (await run({ budget_usdc: 40, days: 30, cheap_calls_per_day: 200, cheap_price_usd: 0.002, heavy_calls_per_day: 5, heavy_price_usd: 0.5 })).verdict, "insolvent");
eq("insolvent dry day", (await run({ budget_usdc: 40, days: 30, cheap_calls_per_day: 200, cheap_price_usd: 0.002, heavy_calls_per_day: 5, heavy_price_usd: 0.5 })).dry_day, 13);

// zero cheap calls still works
eq("cheapless verdict", (await run({ budget_usdc: 10, days: 5, cheap_calls_per_day: 0, cheap_price_usd: 0.002, heavy_calls_per_day: 2, heavy_price_usd: 0.5 })).verdict, "paced");
eq("cheapless burn", (await run({ budget_usdc: 10, days: 5, cheap_calls_per_day: 0, cheap_price_usd: 0.002, heavy_calls_per_day: 2, heavy_price_usd: 0.5 })).daily_burn_usd, 1);

// validate: missing
ok("missing param rejected", !t.validate({ budget_usdc: 1 }).ok);
// validate: zero budget
ok("zero budget rejected", !t.validate({ budget_usdc: 0, days: 5, cheap_calls_per_day: 1, cheap_price_usd: 0.002, heavy_calls_per_day: 1, heavy_price_usd: 0.5 }).ok);
// validate: float days
ok("float days rejected", !t.validate({ budget_usdc: 1, days: 5.5, cheap_calls_per_day: 1, cheap_price_usd: 0.002, heavy_calls_per_day: 1, heavy_price_usd: 0.5 }).ok);
// validate: float cheap calls
ok("float cheap calls rejected", !t.validate({ budget_usdc: 1, days: 5, cheap_calls_per_day: 1.5, cheap_price_usd: 0.002, heavy_calls_per_day: 1, heavy_price_usd: 0.5 }).ok);
// validate: zero heavy price
ok("zero heavy price rejected", !t.validate({ budget_usdc: 1, days: 5, cheap_calls_per_day: 1, cheap_price_usd: 0.002, heavy_calls_per_day: 1, heavy_price_usd: 0 }).ok);
// validate: happy
ok("happy validate passes", t.validate({ budget_usdc: 100, days: 30, cheap_calls_per_day: 200, cheap_price_usd: 0.002, heavy_calls_per_day: 5, heavy_price_usd: 0.5 }).ok);

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
