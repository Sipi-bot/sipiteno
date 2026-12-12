// Tests for x402-price-drift (tool #282). Offline grading + validation.
import assert from "node:assert";
import { priceDriftTool, gradeDrift } from "../api/_lib/x402tools/x402-price-drift.mjs";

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
ok(priceDriftTool.validate({}).error === "url_or_slug_required", "missing both rejected");
ok(priceDriftTool.validate({ url: "nope!!" }).error === "url_must_be_origin_or_endpoint", "garbage url rejected");
ok(priceDriftTool.validate({ slug: "Bad Slug!" }).error === "slug_must_be_a_service_slug", "bad slug rejected");
ok(priceDriftTool.validate({ url: "seller.example.com" }).ok === true, "bare host ok");
ok(priceDriftTool.validate({ url: "https://x.y", days_back: "abc" }).error === "days_back_not_a_number", "non-numeric days rejected");
ok(priceDriftTool.validate({ url: "https://x.y", days_back: 5 }).error === "days_back_out_of_range_7_to_90", "range low");
ok(priceDriftTool.validate({ url: "https://x.y", days_back: 91 }).error === "days_back_out_of_range_7_to_90", "range high");
const good = priceDriftTool.validate({ slug: "x-y", days_back: 14 });
ok(good.ok === true && good.value.days_back === 14, "good input ok, days floor kept");

// 9-15: grading
let g = gradeDrift([], 30);
ok(g.verdict === "price_stable" && g.moves === 0, "empty window -> stable");
g = gradeDrift([{ pct: 5 }], 30);
ok(g.verdict === "price_moved" && g.last_pct === 5, "one small move -> moved");
g = gradeDrift([{ pct: -10 }], 30);
ok(g.verdict === "price_moved" && g.last_pct === -10, "one price cut -> moved (negative ok)");
g = gradeDrift([{ pct: 60 }], 30);
ok(g.verdict === "price_escalating", "single 60% raise -> escalating");
g = gradeDrift([{ pct: 2 }, { pct: 3 }], 30);
ok(g.verdict === "price_escalating" && g.moves === 2, "two moves -> escalating");
g = gradeDrift([{ pct: null }, { pct: 4 }], 30);
ok(g.verdict === "price_moved" && g.moves === 1, "null pct excluded from moves");
g = gradeDrift([{ pct: 25 }, { pct: -5 }, { pct: 10 }], 60);
ok(g.verdict === "price_escalating" && g.signals.length >= 2, "3 moves -> escalating with 2+ signals");

// 16-19: module shape
ok(priceDriftTool.slug === "x402-price-drift" && priceDriftTool.priceAtomic === 2000, "slug + price");
ok(priceDriftTool.description.includes("x402-price-drift"), "slug in description");
ok(priceDriftTool.description.length <= 500, `desc ${priceDriftTool.description.length} <= 500`);
ok(priceDriftTool.required.length === 0, "url/slug either");

console.log(`${pass} pass, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
