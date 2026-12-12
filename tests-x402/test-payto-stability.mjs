// Tests for x402-payto-stability (tool #279). Hand-computed expectations.
// Grading function tested offline; network paths covered by fallback branches.
import assert from "node:assert";
import { paytoStabilityTool, gradeStability } from "../api/_lib/x402tools/x402-payto-stability.mjs";

let pass = 0;
let fail = 0;
const ok = (cond, name) => {
  if (cond) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}`);
  }
};

// 1-6: validation
ok(paytoStabilityTool.validate({}).error === "url_or_slug_required", "missing both rejected");
ok(paytoStabilityTool.validate({ url: "not a url!!" }).error === "url_must_be_origin_or_endpoint", "garbage url rejected");
ok(paytoStabilityTool.validate({ url: "seller.example.com" }).ok === true, "bare host accepted");
ok(paytoStabilityTool.validate({ url: "https://seller.example.com/api/x402/tool" }).ok === true, "full endpoint accepted");
ok(paytoStabilityTool.validate({ slug: "Bad Slug!" }).error === "slug_must_be_a_service_slug", "bad slug rejected");
ok(paytoStabilityTool.validate({ slug: "sipiteno-agent-pre-checks" }).ok === true, "good slug accepted");

// 7-12: grading branches
let g = gradeStability({ payto_changes_90d: 1, distinct_price_count: 1, uptime_30d: 100, compliance_grade: "A", risk_level: "low" });
ok(g.verdict === "drift_risk" && g.signals[0].includes("1 time"), "one payTo change -> drift_risk");
g = gradeStability({ payto_changes_90d: 0, distinct_price_count: 1, uptime_30d: 100, compliance_grade: "A", risk_level: "high" });
ok(g.verdict === "drift_risk", "high risk_level -> drift_risk even with clean payTo");
g = gradeStability({ payto_changes_90d: 0, distinct_price_count: 4, uptime_30d: 100, compliance_grade: "A", risk_level: "low" });
ok(g.verdict === "watch" && g.signals[0].includes("4 distinct prices"), "4 distinct prices -> watch");
g = gradeStability({ payto_changes_90d: 0, distinct_price_count: 1, uptime_30d: 90, compliance_grade: "A", risk_level: "low" });
ok(g.verdict === "watch", "uptime 90% -> watch");
g = gradeStability({ payto_changes_90d: 0, distinct_price_count: 1, uptime_30d: 100, compliance_grade: "C", risk_level: "low" });
ok(g.verdict === "watch", "grade C -> watch");
g = gradeStability({ payto_changes_90d: 0, distinct_price_count: 1, uptime_30d: 100, compliance_grade: "A", risk_level: "low" });
ok(g.verdict === "stable" && g.signals.length === 0, "clean record -> stable, no signals");

// 13-16: module shape
ok(paytoStabilityTool.slug === "x402-payto-stability", "slug correct");
ok(paytoStabilityTool.priceAtomic === 2000, "price 0.002");
ok(paytoStabilityTool.description.includes("x402-payto-stability"), "slug in description");
ok(paytoStabilityTool.description.length <= 500, `description ${paytoStabilityTool.description.length} <= 500`);

console.log(`${pass} pass, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
