// Tests for x402-delist-risk (tool #281). Offline grading + validation.
import assert from "node:assert";
import { delistRiskTool, gradeDelist } from "../api/_lib/x402tools/x402-delist-risk.mjs";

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
ok(delistRiskTool.validate({}).error === "url_or_slug_required", "missing both rejected");
ok(delistRiskTool.validate({ url: "nope!!" }).error === "url_must_be_origin_or_endpoint", "garbage url rejected");
ok(delistRiskTool.validate({ slug: "Bad Slug!" }).error === "slug_must_be_a_service_slug", "bad slug rejected");
ok(delistRiskTool.validate({ url: "seller.example.com" }).ok === true, "bare host ok");
ok(delistRiskTool.validate({ url: "https://x.y", days_offline: "abc" }).error === "days_offline_not_a_number", "non-numeric days rejected");
ok(delistRiskTool.validate({ url: "https://x.y", days_offline: 401 }).error === "days_offline_out_of_range_0_to_400", "days high range");
ok(delistRiskTool.validate({ slug: "sipiteno-agent-pre-checks", days_offline: 12 }).ok === true, "good input ok");

// 8-15: grading (30d wall, 10d buffer)
let g = gradeDelist({ status: "online", uptime_30d: 98 });
ok(g.verdict === "healthy" && g.days_left === null, "online 98% -> healthy");
g = gradeDelist({ status: "online", uptime_30d: 60 });
ok(g.verdict === "at_risk" && g.signals[0].includes("60%"), "online but 60% uptime -> at_risk (flaky)");
g = gradeDelist({ status: "offline", days_offline: null, uptime_30d: 90 });
ok(g.verdict === "at_risk" && g.days_left === null && g.signals[0].includes("clock may already be running"), "offline unknown days -> conservative at_risk");
g = gradeDelist({ status: "offline", days_offline: 5 });
ok(g.verdict === "at_risk" && g.days_left === 25, "offline 5d -> at_risk, 25 days left");
g = gradeDelist({ status: "offline", days_offline: 21 });
ok(g.verdict === "delist_imminent" && g.days_left === 9, "offline 21d -> imminent, 9 left (inside 10d buffer)");
g = gradeDelist({ status: "offline", days_offline: 30 });
ok(g.verdict === "delist_imminent" && g.days_left === 0, "offline 30d -> imminent, 0 left");
g = gradeDelist({ status: "offline", days_offline: 45 });
ok(g.verdict === "delist_imminent" && g.days_left === 0, "offline 45d -> past wall, clamped 0");
g = gradeDelist({ status: "online", uptime_30d: 100 });
ok(g.verdict === "healthy" && g.signals.length === 1, "clean online has exactly the healthy signal");

// 16-19: module shape
ok(delistRiskTool.slug === "x402-delist-risk" && delistRiskTool.priceAtomic === 2000, "slug + price");
ok(delistRiskTool.description.includes("x402-delist-risk"), "slug in description");
ok(delistRiskTool.description.length <= 500, `desc ${delistRiskTool.description.length} <= 500`);
ok(delistRiskTool.required.length === 0, "url/slug either");

console.log(`${pass} pass, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
