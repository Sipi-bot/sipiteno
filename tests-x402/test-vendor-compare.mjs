// tests-x402/test-vendor-compare.mjs — offline checks for x402-vendor-compare
import { compareVendors, vendorScore, vendorCompareTool } from "../api/_lib/x402tools/x402-vendor-compare.mjs";

const base = {
  price_a: "0.004",
  price_b: "0.007",
  verified_a: "88",
  verified_b: "72",
  disputes_a: "3",
  disputes_b: "14",
  uptime_a: "99.5",
  uptime_b: "96.8",
  price_weight: "0.35",
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug+price", vendorCompareTool.slug === "x402-vendor-compare" && vendorCompareTool.priceAtomic === 2000 && vendorCompareTool.priceLabel === "0.002");
ok("description", vendorCompareTool.description.length <= 450 && vendorCompareTool.description.includes("x402-vendor-compare"));
ok("required complete", vendorCompareTool.required.length === 8);
ok("exampleQuery all strings", Object.values(vendorCompareTool.exampleQuery).every((x) => typeof x === "string") && Object.keys(vendorCompareTool.exampleQuery).length === 9);
ok("exampleQuery covers required", vendorCompareTool.required.every((k) => vendorCompareTool.exampleQuery[k] !== undefined && String(vendorCompareTool.exampleQuery[k]).trim() !== ""));

// validate errors
ok("missing price_a", vendorCompareTool.validate({ ...base, price_a: undefined }).error === "PRICE_A_REQUIRED");
ok("missing uptime_b", vendorCompareTool.validate({ ...base, uptime_b: undefined }).error === "UPTIME_B_REQUIRED");
ok("csv wrong count", vendorCompareTool.validate({ ...base, price_a: "0.002,0.005" }).error === "PRICE_A_CSV_COUNT (pass one value, no commas)");
ok("non-numeric", vendorCompareTool.validate({ ...base, verified_a: "abc" }).error === "VERIFIED_A_NOT_NUMERIC");
ok("price zero/negative", vendorCompareTool.validate({ ...base, price_a: "0" }).error === "PRICE_A_RANGE (must be > 0)" && vendorCompareTool.validate({ ...base, price_a: "-1" }).error === "PRICE_A_RANGE (must be > 0)");
ok("verified above 100", vendorCompareTool.validate({ ...base, verified_a: "101" }).error === "VERIFIED_A_RANGE (0-100 integer)");
ok("verified non-integer", vendorCompareTool.validate({ ...base, verified_a: "95.5" }).error === "VERIFIED_A_NOT_INTEGER (whole number)");
ok("disputes negative", vendorCompareTool.validate({ ...base, disputes_a: "-1" }).error === "DISPUTES_A_RANGE (non-negative integer)");
ok("uptime below 50", vendorCompareTool.validate({ ...base, uptime_a: "49.9" }).error === "UPTIME_A_RANGE (50-100)");
ok("uptime above 100", vendorCompareTool.validate({ ...base, uptime_b: "100.5" }).error === "UPTIME_B_RANGE (50-100)");
ok("price_weight out of range", vendorCompareTool.validate({ ...base, price_weight: "1.5" }).error === "PRICE_WEIGHT_RANGE (0-1)");
const vv = vendorCompareTool.validate(base);
ok("valid passes", vv.ok === true && typeof vv.value.price_a === "number" && vv.value.price_weight === 0.35);

// node-computed fixture: pw 0.35; a: ps=1 rel=0.76775 total=0.84904; b: ps=0.571 rel=0.632 total=0.6108; margin=0.23824
const fx = compareVendors(vv.value);
ok("fixture scores_a", fx.scores_a.price_score === 1 && fx.scores_a.reliability === 0.768 && fx.scores_a.total === 0.849);
ok("fixture scores_b+margin", fx.scores_b.price_score === 0.571 && fx.scores_b.reliability === 0.632 && fx.scores_b.total === 0.611 && fx.margin === 0.238);
ok("verdict pick_a", fx.verdict === "pick_a" && fx.winner === "a");

// pick_b branch (cheaper b, all else equal): totals 0.5929 vs 0.8329, margin 0.24
const pickB = compareVendors({ price_a: 0.01, price_b: 0.004, verified_a: 80, verified_b: 80, disputes_a: 2, disputes_b: 2, uptime_a: 99, uptime_b: 99, price_weight: 0.4 });
ok("verdict pick_b", pickB.verdict === "pick_b" && pickB.winner === "b" && pickB.margin === 0.24);

// tie branch (equal inputs)
const tie = compareVendors({ price_a: 0.004, price_b: 0.004, verified_a: 80, verified_b: 80, disputes_a: 2, disputes_b: 2, uptime_a: 99, uptime_b: 99, price_weight: 0.4 });
ok("tie branch", tie.verdict === "tie" && tie.winner === "tie" && tie.margin === 0 && tie.reasons_lines.length >= 2);

// weighting and clamps
const heavy = compareVendors({ price_a: 0.002, price_b: 0.005, verified_a: 95, verified_b: 60, disputes_a: 1, disputes_b: 9, uptime_a: 99.9, uptime_b: 97, price_weight: 0.9 });
ok("price_weight 0.9", heavy.scores_a.total === 0.982 && heavy.scores_b.total === 0.418);
const clampHi = vendorScore({ price: 0.002, min_price: 0.002, verified: 90, disputes: 500, uptime: 99 }, 0.4);
const clampLo = vendorScore({ price: 0.002, min_price: 0.002, verified: 90, disputes: 50, uptime: 99 }, 0.4);
ok("disputes clamp at 50", clampHi.reliability === clampLo.reliability);
ok("price_score ratio", vendorScore({ price: 0.002, min_price: 0.002, verified: 90, disputes: 0, uptime: 99 }, 0.4).price_score === 1 && vendorScore({ price: 0.005, min_price: 0.002, verified: 90, disputes: 0, uptime: 99 }, 0.4).price_score === 0.4);

// output contract
const out = await vendorCompareTool.run(vv.value);
ok("run matches outputExample", JSON.stringify(out) === JSON.stringify(vendorCompareTool.outputExample));
const ex = vendorCompareTool.outputExample, sch = vendorCompareTool.outputSchema;
ok("outputExample fits schema", sch.required.every((k) => k in ex) && typeof ex.verdict === "string" && typeof ex.winner === "string" && typeof ex.margin === "number" && typeof ex.scores_a.total === "number" && typeof ex.scores_b.reliability === "number" && Array.isArray(ex.reasons_lines) && !JSON.stringify(ex).includes("null"));
ok("run output fields", out.headline.startsWith("pick_a (") && out.reasons_lines.length === 3 && out.reasons_lines[0].includes("cheaper by 43%") && out.reasons_lines[1].includes("more checkable receipts") && out.reasons_lines[2].includes("fewer disputes") && out.action.length > 20 && out.money_note.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
