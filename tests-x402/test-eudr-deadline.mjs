// Unit checks for eudr-deadline (EU Deforestation Regulation due-diligence clock).
// Run: node tests-x402/test-eudr-deadline.mjs
import { eudrDeadlineTool as t } from "../api/_lib/x402tools/eudr-deadline.mjs";
let p = 0, f = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? p++ : f++; };

const ex = { commodity: "coffee", role: "operator", placement_date: "2027-03-15" };

// validation
ok(t.validate(ex).ok === true, "valid input accepted");
ok(t.validate({ ...ex, commodity: undefined }).error === "commodity_required", "missing commodity rejected");
ok(t.validate({ ...ex, commodity: "maize" }).error === "commodity_invalid", "out-of-scope commodity rejected");
ok(t.validate({ ...ex, role: "farmer" }).error === "role_invalid", "invalid role rejected");
ok(t.validate({ ...ex, role: undefined }).error === "role_required", "missing role rejected");
ok(t.validate({ ...ex, placement_date: undefined }).error === "placement_date_required", "missing placement_date rejected");
ok(t.validate({ ...ex, placement_date: "2027-02-30" }).error === "placement_date_invalid", "Feb 30 rejected");
ok(t.validate({ ...ex, placement_date: "15/03/2027" }).error === "placement_date_invalid", "non-ISO format rejected");
for (const c of ["cattle", "cocoa", "coffee", "oil-palm", "rubber", "soy", "wood"]) {
  ok(t.validate({ ...ex, commodity: c }).ok === true, `commodity ${c} accepted`);
}

// math: coffee operator 2027-03-15 -> dd_required, statement before placement,
// last filing day 2027-03-14, records 5 years until 2032-03-15
let r = (await t.run(t.validate(ex).value)).result;
ok(r.status === "dd_required" && r.statement_deadline.startsWith("2027-03-15"), "dd_required status, statement deadline = placement date");
ok(r.last_filing_day === "2027-03-14" && r.next_calendar_action_date === "2027-03-14", "last filing day + next action = 2027-03-14");
ok(r.records_until === "2032-03-15", "5-year retention until 2032-03-15");
ok(/Annex I coffee/.test(r.applicable_article) && /Art 9/.test(r.applicable_article), "coffee article summary cites Annex I + Art 9");
ok(/Art 3\/4/.test(r.role_note) && r.role === "operator", "operator note cites Art 3/4");
ok(/BEFORE placement/.test(r.statement_deadline), "statement is filed strictly before placement");

// regime boundary: exactly 2026-12-30 is already in scope
r = (await t.run(t.validate({ commodity: "soy", role: "operator", placement_date: "2026-12-30" }).value)).result;
ok(r.status === "dd_required" && r.last_filing_day === "2026-12-29", "regime start 2026-12-30 itself is in scope");

// pre-regime placement: not yet applicable, next action = regime start 2026-12-30
r = (await t.run(t.validate({ commodity: "wood", role: "trader", placement_date: "2026-06-01" }).value)).result;
ok(r.status === "not_yet_applicable" && r.next_calendar_action_date === "2026-12-30", "pre-regime placement defers action to regime start");
ok(/Art 5/.test(r.role_note), "trader note cites Art 5");

// leap-year placement 2028-02-29 -> 5-year retention clamps to 2033-02-28
r = (await t.run(t.validate({ commodity: "cocoa", role: "operator", placement_date: "2028-02-29" }).value)).result;
ok(r.records_until === "2033-02-28" && r.last_filing_day === "2028-02-28", "leap-year placement clamps 2033-02-29 to 2033-02-28");

// trader dd_required path
r = (await t.run(t.validate({ commodity: "rubber", role: "trader", placement_date: "2027-08-01" }).value)).result;
ok(r.status === "dd_required" && r.next_calendar_action_date === "2027-07-31", "trader dd_required uses day-before filing");

// price + identity
ok(t.priceAtomic === 50000 && t.priceLabel === "0.05", "price 50000 atomic = $0.05");
ok(t.method === "GET" && t.path === "/api/x402/eudr-deadline", "GET route /api/x402/eudr-deadline");
ok(t.description.length <= 500 && t.description.includes("eudr-deadline"), "description <= 500 chars and carries slug");

console.log(`\n${p} passed, ${f} failed`);
process.exit(f ? 1 : 0);
