// Tests for x402-seller-safety (tool #283). Offline composite grading + validation.
import assert from "node:assert";
import { sellerSafetyTool, gradeSafety } from "../api/_lib/x402tools/x402-seller-safety.mjs";

let pass = 0;
let fail = 0;
const ok = (cond, name) => {
  if (cond) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}`);
  }
};

// 1-7: validation
ok(sellerSafetyTool.validate({}).error === "url_or_slug_required", "missing both rejected");
ok(sellerSafetyTool.validate({ url: "nope!!" }).error === "url_must_be_origin_or_endpoint", "garbage url rejected");
ok(sellerSafetyTool.validate({ slug: "Bad Slug!" }).error === "slug_must_be_a_service_slug", "bad slug rejected");
ok(sellerSafetyTool.validate({ url: "seller.example.com" }).ok === true, "bare host ok");
ok(sellerSafetyTool.validate({ url: "https://x.y", days_back: "abc" }).error === "days_back_not_a_number", "non-numeric days rejected");
ok(sellerSafetyTool.validate({ url: "https://x.y", days_back: 6 }).error === "days_back_out_of_range_7_to_90", "range low");
ok(sellerSafetyTool.validate({ url: "https://x.y", days_back: 91 }).error === "days_back_out_of_range_7_to_90", "range high");
const good = sellerSafetyTool.validate({ slug: "x-y", days_back: 14 });
ok(good.ok === true && good.value.days_back === 14, "good input ok");

// grading
let g = gradeSafety({});
ok(g.verdict === "safe" && g.flag_count === 0, "clean record -> safe");
ok(g.red_flags.length === 0 && g.signals.length === 0, "clean record no flags");

g = gradeSafety({ payto_changes: 1 });
ok(g.verdict === "risky" && g.red_flags.length === 1, "payto swap -> risky");

g = gradeSafety({ risk_level: "high" });
ok(g.verdict === "risky", "high risk -> risky");

g = gradeSafety({ price_moves: 2 });
ok(g.verdict === "risky" && g.red_flags.length === 1, "two price moves -> risky");

g = gradeSafety({ price_moves: 1, last_move_pct: 60 });
ok(g.verdict === "risky", "single +60% move -> risky");

g = gradeSafety({ price_moves: 1, last_move_pct: 10 });
ok(g.verdict === "acceptable" && g.signals.some((s) => s.includes("once")), "one small move -> acceptable amber, not safe");

g = gradeSafety({ days_offline: 25 });
ok(g.verdict === "risky", "25 days offline -> risky (past delist-warning zone)");

g = gradeSafety({ days_offline: 8 });
ok(g.verdict === "acceptable" && g.signals.some((s) => s.includes("30-day")), "8 days offline -> acceptable amber");

g = gradeSafety({ uptime_30d: 90 });
ok(g.verdict === "acceptable" && g.signals.some((s) => s.includes("90%")), "low uptime -> acceptable");

g = gradeSafety({ compliance_grade: "d" });
ok(g.signals.some((s) => s.includes("D")), "lowercase grade normalized");

g = gradeSafety({ distinct_price_count: 4 });
ok(g.verdict === "acceptable", "4 distinct prices -> acceptable");

g = gradeSafety({ uptime_30d: 92, distinct_price_count: 5 });
ok(g.verdict === "acceptable" && g.signals.length === 2, "two ambers -> acceptable with 2 signals");

g = gradeSafety({ payto_changes: 2, price_moves: 3, last_move_pct: 70, risk_level: "high", days_offline: 30 });
ok(g.verdict === "risky" && g.red_flags.length === 5, "everything wrong -> risky with all reds");

// module shape
ok(sellerSafetyTool.slug === "x402-seller-safety" && sellerSafetyTool.priceAtomic === 50000, "slug + price");
ok(sellerSafetyTool.description.includes("x402-seller-safety"), "slug in description");
ok(sellerSafetyTool.description.length <= 500, `desc ${sellerSafetyTool.description.length} <= 500`);
ok(sellerSafetyTool.required.length === 0, "url/slug either");
ok(["safe", "acceptable", "watch", "risky"].includes(sellerSafetyTool.outputExample.verdict) && typeof sellerSafetyTool.outputExample.flag_count === "number", "outputExample fits schema");

console.log(`${pass} pass, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
