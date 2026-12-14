// tests-x402/test-x402-agent-webinar-cost.mjs — offline checks for x402-agent-webinar-cost
import { webinarCostTool } from "../api/_lib/x402tools/x402-agent-webinar-cost.mjs";

const t = webinarCostTool;
const base = {"registrants": 5000, "price_per_registrant_usd": 0.35, "show_rate_pct": 40, "platform_monthly_usd": 99};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-webinar-cost");
ok("path", t.path === "/api/x402/x402-agent-webinar-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-webinar-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("reg 1750", res.registration_cost_usd === 1750);
ok("attendees 2000", res.attendees === 2000);
ok("no shows 3000", res.no_shows === 3000);
ok("waste 1050", res.no_show_waste_usd === 1050);
ok("total 1849", res.total_monthly_usd === 1849);
ok("per attendee 0.92", res.per_attendee_usd === 0.92);
ok("cap verdict", res.verdict === "cap_registration");
ok("reminders verdict", t.run({...t.validate({...base, show_rate_pct: 20, price_per_registrant_usd: 0.01}).value}).verdict === "fix_reminders");
ok("healthy verdict", t.run({...t.validate({...base, price_per_registrant_usd: 0.01}).value}).verdict === "webinar_healthy");
ok("invalid rejected", !t.validate({registrants: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
