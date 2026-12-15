// tests-x402/test-x402-agent-pm-seat-cost.mjs — offline checks for x402-agent-pm-seat-cost
import { pmSeatCostTool } from "../api/_lib/x402tools/x402-agent-pm-seat-cost.mjs";

const t = pmSeatCostTool;
const base = { seats: 60, active_contributors: 30 };
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-pm-seat-cost");
ok("path", t.path === "/api/x402/x402-agent-pm-seat-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-pm-seat-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("total 900", res.total_monthly_usd === 900);
ok("spectators 30", res.spectators === 30);
ok("spectator pct 50", res.spectator_pct === 50);
ok("waste 450", res.spectator_waste_usd === 450);
ok("demote verdict", res.verdict === "demote_spectators");
ok("archive verdict", t.run({ ...t.validate({ ...base, active_contributors: 50, stale_boards: 12 }).value }).verdict === "archive_stale");
ok("healthy verdict", t.run({ ...t.validate({ ...base, active_contributors: 50, stale_boards: 2 }).value }).verdict === "pm_healthy");
ok("invalid rejected", "!t.validate({ seats: 10, active_contributors: 11 }).ok");
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
