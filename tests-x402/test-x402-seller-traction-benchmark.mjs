// tests-x402/test-x402-seller-traction-benchmark.mjs
import { sellerTractionBenchmarkTool as t } from "../api/_lib/x402tools/x402-seller-traction-benchmark.mjs";
let pass = 0, fail = 0;
const ok = (n, c) => { if (c) pass++; else { fail++; console.log("FAIL:", n); } };

ok("slug", t.slug === "x402-seller-traction-benchmark");
ok("path", t.path === "/api/x402/x402-seller-traction-benchmark");
ok("priceAtomic", t.priceAtomic === 2000);
ok("desc<=500", t.description.length <= 500 && t.description.endsWith("Deterministic math, no account, $0.002 on Base."));
ok("example covers required", t.required.every((k) => t.exampleQuery[k] !== undefined));
ok("validate ok", t.validate(t.exampleQuery).ok === true);

const r = t.run(t.validate(t.exampleQuery).value);
ok("real rule met", r.real_rule_met === true);
ok("club gap 62.5", r.club_gap_usd === 62.5);
ok("buyers needed 527", r.buyers_needed_for_club_at_avg === 527);
ok("survivorship beaten", r.survivorship_beaten === true);
ok("no dependency", r.single_buyer_dependency === false);
ok("verdict club_gap", r.verdict === "real_rule_met_club_gap");
ok("headline", r.headline.includes("9 unfunded buyers") && r.headline.includes("real_rule_met_club_gap"));

// club100: high gross + many buyers
const club = t.run(t.validate({ monthly_gross_usdc: "412", distinct_paying_wallets: 800, top_buyer_share_pct: "5", months_active: "9" }).value);
ok("club verdict", club.verdict === "real_buying_in_club100");
ok("club gap 0", club.club_gap_usd === 0);

// single-buyer dependency: 2 unfunded buyers
const dep = t.run(t.validate({ monthly_gross_usdc: "55", distinct_paying_wallets: 2, top_buyer_share_pct: "95", months_active: "2" }).value);
ok("dep verdict", dep.verdict === "single_buyer_dependency");
ok("dep flag", dep.single_buyer_dependency === true);
ok("dep not survivor", dep.survivorship_beaten === false);

// below typical: cents and 1 buyer
const low = t.run(t.validate({ monthly_gross_usdc: "0.01", distinct_paying_wallets: 1, top_buyer_share_pct: "100", months_active: "1" }).value);
ok("low verdict", low.verdict === "below_typical_seller");

// boundary: exactly 3 buyers = real rule met, gross >= 100 = club
const edge = t.run(t.validate({ monthly_gross_usdc: "100", distinct_paying_wallets: 3, top_buyer_share_pct: "60", months_active: "0" }).value);
ok("edge club", edge.verdict === "real_buying_in_club100");
ok("edge dep false at 60", edge.single_buyer_dependency === false);
const edge2 = t.run(t.validate({ monthly_gross_usdc: "100", distinct_paying_wallets: 3, top_buyer_share_pct: "61", months_active: "0" }).value);
ok("edge dep true at 61", edge2.single_buyer_dependency === true);

ok("deterministic", JSON.stringify(r) === JSON.stringify(t.run(t.validate(t.exampleQuery).value)));
ok("outputExample matches run", JSON.stringify(r) === JSON.stringify(t.outputExample));

ok("missing gross", t.validate({}).error === "missing_monthly_gross_usdc");
ok("bad int", t.validate({ ...t.exampleQuery, distinct_paying_wallets: 2.5 }).error === "bad_distinct_paying_wallets");
ok("bad pct", t.validate({ ...t.exampleQuery, top_buyer_share_pct: "120" }).error === "bad_top_buyer_share_pct");
ok("bad months", t.validate({ ...t.exampleQuery, months_active: "-1" }).error === "bad_months_active");

console.log(`PASS: ${pass} FAIL: ${fail}`);
process.exit(fail ? 1 : 0);
