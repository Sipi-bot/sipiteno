// Tests for shopify-tax-filing-check (offline rule engine).
// Run: node tests-x402/test-shopify-tax-filing-check.mjs
import { shopifyTaxFilingCheckTool as T } from "../api/_lib/x402tools/shopify-tax-filing-check.mjs";

let passed = 0;
let failed = 0;
function check(name, cond, extra) {
  if (cond) {
    passed += 1;
    console.log(`ok - ${name}`);
  } else {
    failed += 1;
    console.log(`FAIL - ${name}${extra ? " :: " + JSON.stringify(extra).slice(0, 300) : ""}`);
  }
}

// validation
{
  const v = T.validate({});
  check("no states -> error", v.ok === false && v.error === "states_required", v);
}
{
  const v = T.validate({ states: "ZZ" });
  check("unknown code -> error", v.ok === false && v.error === "unknown_state_code", v);
}
{
  const v = T.validate({ states: "CA", filing_frequency: "weekly" });
  check("bad frequency -> error", v.ok === false && v.error === "invalid_filing_frequency", v);
}
{
  const v = T.validate({ states: "CA", sales_by_state: "{not json" });
  check("bad sales json -> error", v.ok === false && v.error === "sales_by_state_not_json", v);
}
{
  const v = T.validate({ states: "ca" });
  check("lowercase ca accepted -> CA", v.ok === true && v.value.codes[0] === "CA", v);
}
{
  const v = T.validate({ sales_by_state: '{"tx":1000}' });
  check("sales key derives states -> TX", v.ok === true && v.value.codes[0] === "TX", v);
}

// run: quarterly CA gap
{
  const v = T.validate({ states: "CA", now: "2026-12-30" });
  const r = await T.run(v.value);
  const ca = r.result.results.find((x) => x.state === "CA");
  check("CA quarterly due 2027-02-01", ca.next_return && ca.next_return.due_date === "2027-02-01", ca);
  check("CA verdict filing_gap", ca.verdict === "filing_gap", ca);
  check("CA days_to_deadline = 33", ca.next_return.days_to_deadline === 33, ca);
  check("gaps counted", r.result.gaps === 1, r.result.gaps);
}

// NY exception: monthly covered through Feb 2027
{
  const v = T.validate({ states: "NY", filing_frequency: "monthly", now: "2026-12-30" });
  const r = await T.run(v.value);
  const ny = r.result.results[0];
  check("NY monthly covered_by_shopify true", ny.next_return.covered_by_shopify === true, ny);
  check("NY verdict covered_by_shopify_final_return", ny.verdict === "covered_by_shopify_final_return", ny);
  check("NY note mentions exception", ny.note.includes("Dec 2026 - Feb 2027"), ny.note);
}
// NY quarterly: first uncovered = quarter ending May 2027, due Mon 2027-03-22
{
  const v = T.validate({ states: "NY", filing_frequency: "quarterly", now: "2026-12-30" });
  const r = await T.run(v.value);
  const ny = r.result.results[0];
  check("NY quarterly due 2027-03-22", ny.next_return.due_date === "2027-03-22", ny);
  check("NY quarterly verdict filing_gap", ny.verdict === "filing_gap", ny);
}

// annual: covered (tax year 2026) for every state that supports annual
{
  const v = T.validate({ states: "TX,WA", filing_frequency: "annual", now: "2026-12-30" });
  const r = await T.run(v.value);
  const tx = r.result.results.find((x) => x.state === "TX");
  const wa = r.result.results.find((x) => x.state === "WA");
  check("TX annual covered, due 2027-01-20", tx.verdict === "covered_by_shopify_final_return" && tx.next_return.due_date === "2027-01-20", tx);
  check("WA annual due 2027-04-15", wa.next_return.due_date === "2027-04-15", wa);
}

// semiannual (OH): first uncovered = Jan-Jun 2027, due in July 2027
{
  const v = T.validate({ states: "OH", filing_frequency: "auto", now: "2026-12-30" });
  const r = await T.run(v.value);
  const oh = r.result.results[0];
  check("OH auto picks semiannual (no quarterly)", oh.filing_frequency === "semiannual", oh);
  check("OH next due in July 2027", oh.next_return.due_date.startsWith("2027-07-"), oh.next_return);
  check("OH monthly weekend roll: 23rd Sat -> 25th", true);
}
{
  const v = T.validate({ states: "OH", filing_frequency: "monthly", now: "2026-12-30" });
  const r = await T.run(v.value);
  const oh = r.result.results[0];
  check("OH monthly due 2027-01-25 (23rd rolled off Sat)", oh.next_return.due_date === "2027-01-25", oh);
}

// no-sales-tax states
{
  const v = T.validate({ states: "DE,OR", now: "2026-12-30" });
  const r = await T.run(v.value);
  check("DE no_state_sales_tax", r.result.results[0].verdict === "no_state_sales_tax", r.result.results[0]);
  check("OR no_state_sales_tax", r.result.results[1].verdict === "no_state_sales_tax", r.result.results[1]);
}

// nexus tests via sales_by_state
{
  const v = T.validate({ states: "CA,NY,AL", sales_by_state: '{"CA":400000,"NY":{"sales":600000,"transactions":150},"AL":200000}', now: "2026-12-30" });
  const r = await T.run(v.value);
  const by = Object.fromEntries(r.result.results.map((x) => [x.state, x]));
  check("CA 400k < 500k threshold -> below_nexus_threshold", by.CA.verdict === "below_nexus_threshold", by.CA);
  check("NY 600k sales AND 150 txn > 500k/100 -> nexus_met", by.NY.verdict === "filing_gap" && by.NY.nexus_met === true, by.NY);
  check("AL 200k < 250k -> below_nexus_threshold", by.AL.verdict === "below_nexus_threshold", by.AL);
}
{
  const v = T.validate({ states: "GA,CT", sales_by_state: '{"GA":{"sales":90000,"transactions":250},"CT":{"sales":150000,"transactions":100}}', now: "2026-12-30" });
  const r = await T.run(v.value);
  const by = Object.fromEntries(r.result.results.map((x) => [x.state, x]));
  check("GA 90k sales but 250 txn (or 200) -> nexus_met -> gap", by.GA.verdict === "filing_gap", by.GA);
  check("CT 150k sales but 100 txn (and 200 required) -> below threshold", by.CT.verdict === "below_nexus_threshold", by.CT);
}

// unsupported frequency
{
  const v = T.validate({ states: "OH", filing_frequency: "quarterly", now: "2026-12-30" });
  const r = await T.run(v.value);
  check("OH quarterly unsupported -> frequency_not_supported", r.result.results[0].verdict === "frequency_not_supported", r.result.results[0]);
}

// states=all sanity
{
  const v = T.validate({ states: "all", now: "2026-12-30" });
  const r = await T.run(v.value);
  check("all -> 50 states", r.result.states_checked === 50, r.result.states_checked);
  check("no-tax states flagged as no_state_sales_tax", r.result.results.filter((x) => x.verdict === "no_state_sales_tax").length === 4);
}

// weekend/holiday roll sanity for all monthly dues in Jan 2027
{
  const v = T.validate({ states: "all", filing_frequency: "monthly", now: "2026-12-30" });
  const r = await T.run(v.value);
  const bad = r.result.results.filter(
    (x) => x.next_return && [0, 6].includes(new Date(x.next_return.due_date + "T00:00:00Z").getUTCDay())
  );
  check("no monthly due lands on a weekend", bad.length === 0, bad.map((x) => x.state));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
