// tests-x402/test-x402-realtime-connections-cost.mjs — offline checks
import { realtimeConnectionsCostTool } from "../api/_lib/x402tools/x402-realtime-connections-cost.mjs";

const t = realtimeConnectionsCostTool;
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-realtime-connections-cost");
ok("path", t.path === "/api/x402/x402-realtime-connections-cost");
ok("method GET", t.method === "GET");
ok("priceAtomic 2000", t.priceAtomic === 2000 && t.priceLabel === "0.002");
ok("desc", t.description.includes("x402-realtime-connections-cost") && t.description.endsWith("Params:") === false && t.description.includes("Params:") && t.description.length <= 500);
ok("required covers every param", t.required.length === 6 && Object.keys(t.params).length === 6 && t.required.every((r) => r in t.params));
ok("exampleQuery covers required", t.required.every((r) => typeof t.exampleQuery[r] === "string"));
ok("validate ok", t.validate(t.exampleQuery).ok === true);

const res = t.run(t.exampleQuery);
ok("conn overage 20", res.conn_overage_usd === 20); // (12000-10000)*0.01
ok("message blocks 2500", res.message_blocks === 2500); // ceil(2500000/1000)
ok("message cost 625", res.message_cost_usd === 625); // 2500*0.25
ok("total 694", res.total_monthly_usd === 694); // 49+20+625
ok("poll savings 187.5", res.poll_fallback_savings_usd === 187.5); // 30% of 625 (documented assumption)
ok("savings pct 27.02", res.savings_pct === 27.02);
ok("add_polling_fallback verdict", res.verdict === "add_polling_fallback");
ok("money_note present", typeof res.money_note === "string" && res.money_note.length > 0);
ok("action mentions re-run", typeof res.action === "string" && /re-run/i.test(res.action));

const upg = t.run({ peak_concurrent_connections: 50000, included_connections: 10000, connection_overage_per_unit_usd: 0.01, messages_month: 10000, message_block_price_usd: 0.25, plan_price_usd: 49 });
ok("upgrade_plan verdict", upg.verdict === "upgrade_plan"); // overage 400 > plan 49
ok("upgrade total 451.5", upg.total_monthly_usd === 451.5); // 49+400+2.5

const healthy = t.run({ peak_concurrent_connections: 5000, included_connections: 10000, connection_overage_per_unit_usd: 0.01, messages_month: 20000, message_block_price_usd: 0.25, plan_price_usd: 49 });
ok("healthy verdict", healthy.verdict === "healthy"); // no overage, savings 5 < 10% of 54
ok("healthy savings 1.5", healthy.poll_fallback_savings_usd === 1.5);

ok("invalid missing param", t.validate({ peak_concurrent_connections: 100 }).ok === false);
ok("invalid negative price", t.validate({ ...t.exampleQuery, message_block_price_usd: "-1" }).ok === false);
ok("invalid zero plan", t.validate({ ...t.exampleQuery, plan_price_usd: "0" }).ok === false);
ok("invalid throws in run", (() => { try { t.run({}); return false; } catch { return true; } })());
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("outputExample matches live run", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
