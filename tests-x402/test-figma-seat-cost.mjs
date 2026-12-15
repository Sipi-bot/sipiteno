// tests-x402/test-figma-seat-cost.mjs — offline checks
import { figmaSeatCostTool } from "../api/_lib/x402tools/x402-figma-seat-cost.mjs";

const t = figmaSeatCostTool;
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-figma-seat-cost");
ok("path", t.path === "/api/x402/x402-figma-seat-cost");
ok("method GET", t.method === "GET");
ok("serviceName", t.serviceName === "Sipiteno Figma Seat Cost");
ok("priceAtomic 2000", t.priceAtomic === 2000 && t.priceLabel === "0.002");
ok("desc", t.description.includes("x402-figma-seat-cost") && t.description.endsWith("$0.002 on Base.") && t.description.length <= 500);
ok("desc params", ["editor_seats_total=", "editor_seats_active_30d=", "editor_seat_price_usd=", "viewer_requester_seats=", "org_tier="].every((p) => t.description.includes(p)));
ok("required", JSON.stringify(t.required) === JSON.stringify(["editor_seats_total", "editor_seats_active_30d", "editor_seat_price_usd"]));
ok("exampleQuery strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery covers required", t.required.every((r) => t.exampleQuery[r] !== undefined));
ok("validate ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("idle 66", res.idle_editor_seats === 66);
ok("waste 990", res.monthly_waste_usd === 990);
ok("utilization 45", res.utilization_pct === 45);
ok("migrate_viewers verdict", res.verdict === "migrate_viewers");
ok("rightsizing verdict", t.run({ ...t.validate({ editor_seats_total: 50, editor_seats_active_30d: 20, editor_seat_price_usd: 12, viewer_requester_seats: 5, org_tier: "organization" }).value }).verdict === "rightsizing");
ok("ok verdict", t.run({ ...t.validate({ editor_seats_total: 20, editor_seats_active_30d: 19, editor_seat_price_usd: 12, viewer_requester_seats: 3 }).value }).verdict === "ok");
ok("money_note string has dollars", typeof res.money_note === "string" && res.money_note.includes("$990"));
ok("action mentions re-run", typeof res.action === "string" && res.action.includes("re-run"));
ok("defaults applied", t.run({ ...t.validate({ editor_seats_total: 10, editor_seats_active_30d: 2, editor_seat_price_usd: 15 }).value }).money_note.includes("professional"));
ok("invalid price", !t.validate({ editor_seats_total: 10, editor_seats_active_30d: 2, editor_seat_price_usd: 0 }).ok);
ok("invalid tier", !t.validate({ editor_seats_total: 10, editor_seats_active_30d: 2, editor_seat_price_usd: 15, org_tier: "free" }).ok);
ok("active exceeds total", !t.validate({ editor_seats_total: 10, editor_seats_active_30d: 11, editor_seat_price_usd: 15 }).ok);
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
