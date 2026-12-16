// tests-x402/test-x402-split-payout-fit.mjs
import { splitPayoutFitTool as t } from "../api/_lib/x402tools/x402-split-payout-fit.mjs";
let pass = 0, fail = 0;
const ok = (n, c) => { if (c) pass++; else { fail++; console.log("FAIL:", n); } };

ok("slug", t.slug === "x402-split-payout-fit");
ok("path", t.path === "/api/x402/x402-split-payout-fit");
ok("priceAtomic", t.priceAtomic === 2000);
ok("desc<=500", t.description.length <= 500 && t.description.endsWith("Deterministic math, no account, $0.002 on Base."));
ok("example covers required", t.required.every((k) => t.exampleQuery[k] !== undefined));
ok("validate ok", t.validate(t.exampleQuery).ok === true);

const r = t.run(t.validate(t.exampleQuery).value);
ok("manual 510", r.manual_total_usd_month === 510);
ok("split 12", r.split_total_usd_month === 12);
ok("savings 498", r.savings_usd_month === 498);
ok("verdict adopt", r.verdict === "adopt_atomic_splits");
ok("headline", r.headline.includes("saving $498/mo") && r.headline.includes("adopt_atomic_splits"));

// payees above 9 -> cap verdict even when savings positive
const cap = t.run(t.validate({ ...t.exampleQuery, payees_count: 12 }).value);
ok("cap verdict", cap.verdict === "split_cap_exceeded");

// overhead higher than manual -> keep_manual
const keep = t.run(t.validate({ ...t.exampleQuery, split_overhead_usd_per_payment: "1.00" }).value);
ok("keep verdict", keep.verdict === "keep_manual");
ok("keep negative savings", keep.savings_usd_month < 0);

ok("deterministic", JSON.stringify(r) === JSON.stringify(t.run(t.validate(t.exampleQuery).value)));
ok("outputExample matches run", JSON.stringify(r) === JSON.stringify(t.outputExample));

ok("missing payees", t.validate({}).error === "missing_payees_count");
ok("bad int", t.validate({ ...t.exampleQuery, payees_count: 2.5 }).error === "bad_payees_count");
ok("bad max", t.validate({ ...t.exampleQuery, payees_count: 51 }).error === "bad_payees_count");

console.log(`PASS: ${pass} FAIL: ${fail}`);
process.exit(fail ? 1 : 0);
