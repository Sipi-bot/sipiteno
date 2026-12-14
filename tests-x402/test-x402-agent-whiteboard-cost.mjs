// tests-x402/test-x402-agent-whiteboard-cost.mjs — offline checks for x402-agent-whiteboard-cost
import { whiteboardCostTool } from "../api/_lib/x402tools/x402-agent-whiteboard-cost.mjs";

const t = whiteboardCostTool;
const base = {"seats": 30, "active_editors": 10, "seat_cost_usd": 10};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-whiteboard-cost");
ok("path", t.path === "/api/x402/x402-agent-whiteboard-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-whiteboard-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("total 300", res.editor_total_usd === 300);
ok("idle 20", res.idle_seats === 20);
ok("waste 200", res.idle_waste_usd === 200);
ok("per editor 30", res.per_active_editor_usd === 30);
ok("move verdict", res.verdict === "move_viewers_free");
ok("consolidate verdict", t.run({...t.validate({...base, seats: 12, active_editors: 10}).value}).verdict === "consolidate_boards");
ok("healthy verdict", t.run({...t.validate({...base, seats: 10}).value}).verdict === "whiteboard_healthy");
ok("invalid rejected", !t.validate({seats: 5, active_editors: 6}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
