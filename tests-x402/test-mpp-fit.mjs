// Tests for x402-mpp-fit (tool #276). Hand-computed expectations.
import assert from "node:assert";
import { mppFitTool } from "../api/_lib/x402tools/x402-mpp-fit.mjs";

let pass = 0;
let fail = 0;
const ok = (cond, name) => {
  if (cond) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}`);
  }
};

const run = async (q) => (await mppFitTool.run(mppFitTool.validate(q).value)).result;

// 1-10: validation
ok(mppFitTool.validate({}).error === "price_amount_usd_required", "missing price rejected");
ok(mppFitTool.validate({ price_amount_usd: "abc" }).error === "price_amount_usd_not_a_number", "non-numeric price rejected");
ok(mppFitTool.validate({ price_amount_usd: 0 }).error === "price_amount_usd_must_be_positive", "zero price rejected");
ok(mppFitTool.validate({ price_amount_usd: 1001 }).error === "price_amount_usd_too_high_max_1000", "price high range");
ok(mppFitTool.validate({ price_amount_usd: 0.004 }).error === "rail_must_be_x402_mpp_tempo_or_both", "missing rail rejected");
ok(mppFitTool.validate({ price_amount_usd: 0.004, rail: "stripe" }).error === "rail_must_be_x402_mpp_tempo_or_both", "bad rail rejected");
ok(mppFitTool.validate({ price_amount_usd: 0.004, rail: "x402" }).error === "offers_shape_must_be_yes_or_no", "missing shape rejected");
ok(mppFitTool.validate({ price_amount_usd: 0.004, rail: "x402", offers_shape: "maybe" }).error === "offers_shape_must_be_yes_or_no", "bad shape rejected");
ok(mppFitTool.validate({ price_amount_usd: 0.004, rail: "x402", offers_shape: "yes", www_auth: "maybe" }).error === "www_auth_must_be_yes_or_no", "bad www rejected");
ok(mppFitTool.validate({ price_amount_usd: "0.004", rail: "BOTH", offers_shape: "YES" }).ok === true && mppFitTool.validate({ price_amount_usd: "0.004", rail: "BOTH", offers_shape: "YES" }).value.www_auth === false, "string coercion + defaults");

// 11-15: verdict branches
let r = await run({ price_amount_usd: 0.004, rail: "x402", offers_shape: "no" });
ok(r.verdict === "fix_offers_shape" && r.fixes[0].includes("offers[]"), "shape no -> fix_offers_shape");
r = await run({ price_amount_usd: 0.004, rail: "x402", offers_shape: "yes" });
ok(r.verdict === "add_www_auth" && r.fixes[0].includes("WWW-Authenticate"), "shape yes www no -> add_www_auth");
r = await run({ price_amount_usd: 0.004, rail: "x402", offers_shape: "yes", www_auth: "yes" });
ok(r.verdict === "x402_only_rail_gap" && r.fixes.join(" ").includes("mpp.dev"), "x402 clean -> rail gap, mpp.dev named");
r = await run({ price_amount_usd: 0.004, rail: "both", offers_shape: "yes", www_auth: "yes" });
ok(r.verdict === "mpp_ready" && r.fixes.join(" ").includes("both protocols"), "both rails clean -> mpp_ready");
r = await run({ price_amount_usd: 0.004, rail: "mpp-tempo", offers_shape: "yes", www_auth: "yes" });
ok(r.verdict === "mpp_ready" && r.fixes.join(" ").includes("Tempo"), "tempo clean -> mpp_ready");

// 16-18: field hygiene
r = await run({ price_amount_usd: 0.004, rail: "x402", offers_shape: "yes", www_auth: "yes" });
ok(r.price_amount_usd === 0.004 && r.offers_shape === true && r.www_auth === true, "echo fields typed");
ok(r.fix_count === 3, "rail-gap case: 3 fixes (mpp.dev, preview, no price note above 0.05)");
r = await run({ price_amount_usd: 0.2, rail: "x402", offers_shape: "yes", www_auth: "yes" });
ok(r.fix_count === 4 && r.fixes.join(" ").includes("48h"), "price 0.2 adds nohumans window note");

// 19-21: honesty + context + slug
ok(r.spec_note.includes("mppscan.com/discovery/spec"), "spec source cited");
ok(r.headline.length > 40 && r.action.length > 40, "headline + action non-trivial");
ok(mppFitTool.slug === "x402-mpp-fit" && mppFitTool.description.includes("x402-mpp-fit"), "slug in module + description");

console.log(`${pass} pass, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
