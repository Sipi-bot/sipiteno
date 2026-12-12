// Tests for x402-rail-fit (tool #269). Hand-computed expectations; if a
// hand-computed expectation disagrees with the tool, check the tool's
// arithmetic first - it is usually right.
import assert from "node:assert";
import { railFitTool } from "../api/_lib/x402tools/x402-rail-fit.mjs";

let pass = 0;
let fail = 0;
const ok = (cond, name) => {
  if (cond) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}`);
  }
};

const run = async (q) => (await railFitTool.run(railFitTool.validate(q).value)).result;

// 1-3: validation
ok(railFitTool.validate({}).ok === false && railFitTool.validate({}).error === "price_usd_required", "missing price_usd rejected");
ok(railFitTool.validate({ price_usd: "abc" }).error === "price_usd_not_a_number", "non-numeric price rejected");
ok(railFitTool.validate({ price_usd: -1 }).error === "price_usd_must_be_positive" && railFitTool.validate({ price_usd: 20000 }).error === "price_usd_too_high_max_10000", "range checks");
ok(railFitTool.validate({ price_usd: 0.5, ada_price_usd: 9 }).error === "ada_price_usd_out_of_range_0.05_to_5", "ada rate range check");
ok(railFitTool.validate({ price_usd: "0.5" }).ok === true && railFitTool.validate({ price_usd: "0.5" }).value.price_usd === 0.5, "string price coerced");

// 6-8: $0.10 under Cardano floor -> bundle_required
let r = await run({ price_usd: 0.1 });
ok(r.verdict === "bundle_required", "0.10 -> bundle_required");
ok(r.rails.find((x) => x.rail === "cardano_ada").fits === false, "cardano flagged not fitting at 0.10");
ok(r.rails.find((x) => x.rail === "base_usdc").fits === true, "base always fits");

// 9-12: $0.50 -> bundle_recommended, fee 13.6%, bundle 2 calls @ $1.00 fee 6.8%
r = await run({ price_usd: 0.5 });
ok(r.verdict === "bundle_recommended", "0.50 -> bundle_recommended");
ok(r.rails.find((x) => x.rail === "cardano_ada").seller_fee_pct === 13.6, "cardano fee share 13.6% at $0.50");
ok(r.bundling.recommended_bundle_calls === 2 && r.bundling.bundle_price_usd === 1 && r.bundling.bundle_fee_share_pct === 6.8, "bundle math 2 calls, $1.00, 6.8%");

// 13-14: $1.50 -> keep_base (fee 4.5% <= 10 but price < 2)
r = await run({ price_usd: 1.5 });
ok(r.verdict === "keep_base", "1.50 -> keep_base");
ok(r.bundling === null, "keep_base has no bundling");

// 15-16: $5.00 -> multi_rail_ready
r = await run({ price_usd: 5 });
ok(r.verdict === "multi_rail_ready", "5.00 -> multi_rail_ready");
ok(r.rails.every((x) => x.fits === true), "all rails fit at $5");

// 17-18: ada rate input shifts the floor
r = await run({ price_usd: 4, ada_price_usd: 5 });
ok(r.verdict === "bundle_required", "ada=5.00 moves floor to $5, $4 fails");
r = await run({ price_usd: 0.5, ada_price_usd: 0.1 });
ok(r.verdict === "keep_base", "ada=0.10 makes $0.50 fee share 3.4% -> keep_base");

// 19-20: output contract
r = await run({ price_usd: 0.5 });
ok(typeof r.headline === "string" && r.headline.length > 20 && typeof r.action === "string" && r.action.length > 20, "headline and action present");
ok(typeof r.money_note === "string" && r.news_context && r.news_context.cardano_fee_ada === 0.17, "money_note and news context present");

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
