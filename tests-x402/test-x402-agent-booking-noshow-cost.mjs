// tests-x402/test-x402-agent-booking-noshow-cost.mjs — offline checks for x402-agent-booking-noshow-cost
import { bookingNoShowTool } from "../api/_lib/x402tools/x402-agent-booking-noshow-cost.mjs";

const t = bookingNoShowTool;
const base = { appointments_monthly: 200, avg_value_usd: 80, no_show_pct: 12 };
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-booking-noshow-cost");
ok("path", t.path === "/api/x402/x402-agent-booking-noshow-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-booking-noshow-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("revenue 16000", res.revenue_potential_usd === 16000);
ok("waste 1920", res.noshow_waste_usd === 1920);
ok("waste pct 12", res.waste_pct === 12);
ok("reminders verdict", res.verdict === "add_reminders");
ok("deposit verdict", t.run({ ...t.validate({ ...base, no_show_pct: 20 }).value }).verdict === "require_deposit");
ok("healthy verdict", t.run({ ...t.validate({ ...base, no_show_pct: 5 }).value }).verdict === "booking_healthy");
ok("invalid rejected", "!t.validate({ appointments_monthly: 0 }).ok");
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
