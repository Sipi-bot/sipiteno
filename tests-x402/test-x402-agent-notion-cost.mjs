// tests-x402/test-x402-agent-notion-cost.mjs — offline checks for x402-agent-notion-cost
import { notionCostTool } from "../api/_lib/x402tools/x402-agent-notion-cost.mjs";

const t = notionCostTool;
const base = { seats: 30, guests: 45 };
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-notion-cost");
ok("path", t.path === "/api/x402/x402-agent-notion-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-notion-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("seats 300", res.seat_cost_usd === 300);
ok("guests 360", res.guest_cost_usd === 360);
ok("total 660", res.total_monthly_usd === 660);
ok("seat waste 105", res.seat_waste_usd === 105);
ok("cut_guests verdict", res.verdict === "cut_guests");
ok("archive verdict", t.run({ ...t.validate({ ...base, guests: 5, active_seats_pct: 50 }).value }).verdict === "archive_spaces");
ok("healthy verdict", t.run({ ...t.validate({ ...base, guests: 5, active_seats_pct: 95 }).value }).verdict === "notion_healthy");
ok("invalid rejected", "!t.validate({ seats: 0 }).ok");
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
