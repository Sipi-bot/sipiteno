// Tests for x402-directory-listing-roi (sweep k, 20 Dec 2026).
// Every expectation is hand-computed from the module formula:
// conversions = imp * ctr * conv; net = convs * price * (1-rail);
// break_even_conversions = ceil(cost_horizon / (price*(1-rail)));
// payback = ceil(one_off_fee / (net_month/30)); net_gain_year = net*12 - cost_horizon.
import assert from "node:assert/strict";
import { x402DirectoryListingRoiTool } from "../api/_lib/x402tools/x402-directory-listing-roi.mjs";

const T = x402DirectoryListingRoiTool;
let n = 0;
const ok = (name, fn) => { if (fn) fn(); n++; console.log("ok", n, name); };

// 1. validate: happy path
{
  const v = T.validate({ listing_fee_usd: "25", fee_mode: "one_off", impressions_per_month: "20000", ctr_pct: "2", conv_pct: "10", price_usd: "0.002", rail_fee_pct: "2" });
  assert.equal(v.ok, true);
  assert.deepEqual(v.value, { listing_fee_usd: 25, fee_mode: "one_off", impressions_per_month: 20000, ctr_pct: 2, conv_pct: 10, price_usd: 0.002, rail_fee_pct: 2 });
  ok("validate happy path");
}

// 2. validate: required / enum / bounds
{
  assert.equal(T.validate({ fee_mode: "one_off", impressions_per_month: "10", ctr_pct: "2", conv_pct: "10", price_usd: "0.002" }).ok, false); // no fee
  assert.equal(T.validate({ listing_fee_usd: "25", impressions_per_month: "10", ctr_pct: "2", conv_pct: "10", price_usd: "0.002" }).ok, false); // no mode
  assert.equal(T.validate({ listing_fee_usd: "25", fee_mode: "yearly", impressions_per_month: "10", ctr_pct: "2", conv_pct: "10", price_usd: "0.002" }).ok, false);
  assert.equal(T.validate({ listing_fee_usd: "0", fee_mode: "one_off", impressions_per_month: "10", ctr_pct: "2", conv_pct: "10", price_usd: "0.002" }).ok, false); // fee 0 -> Infinity guard
  assert.equal(T.validate({ listing_fee_usd: "25", fee_mode: "one_off", impressions_per_month: "10", ctr_pct: "25", conv_pct: "10", price_usd: "0.002" }).ok, false); // ctr > 20
  assert.equal(T.validate({ listing_fee_usd: "25", fee_mode: "one_off", impressions_per_month: "10", ctr_pct: "2", conv_pct: "95", price_usd: "0.002" }).ok, false); // conv > 90
  assert.equal(T.validate({ listing_fee_usd: "25", fee_mode: "one_off", impressions_per_month: "10", ctr_pct: "2", conv_pct: "10", price_usd: "0.002", rail_fee_pct: "60" }).ok, false); // rail > 50
  assert.equal(T.validate({ listing_fee_usd: "25", fee_mode: "one_off", impressions_per_month: "10.5", ctr_pct: "2", conv_pct: "10", price_usd: "0.002" }).ok, false); // impressions not int
  ok("validate rejections");
}

// 3. run: exampleQuery, hand-checked (not_worth_paying)
{
  const r = T.run({ listing_fee_usd: 25, fee_mode: "one_off", impressions_per_month: 20000, ctr_pct: 2, conv_pct: 10, price_usd: 0.002, rail_fee_pct: 2 });
  // conversions = 20000*0.02*0.10 = 40
  assert.equal(r.conversions_per_month, 40);
  // gross = 40*0.002 = 0.08; net = 0.08*0.98 = 0.0784
  assert.ok(Math.abs(r.gross_month_usd - 0.08) < 1e-9);
  assert.ok(Math.abs(r.net_month_usd - 0.0784) < 1e-9);
  // cost_horizon = 25; net_gain_year = 0.0784*12 - 25 = -24.0592
  assert.ok(Math.abs(r.net_gain_year_usd - (-24.0592)) < 1e-6);
  // break_even = ceil(25 / (0.002*0.98)) = ceil(12755.102) = 12756
  assert.equal(r.break_even_conversions, 12756);
  // break_even_calls_per_day = ceil((12756/12/30)*100)/100 = ceil(3543.33)/100 = 35.44
  assert.equal(r.break_even_calls_per_day, 35.44);
  // payback = ceil(25 / (0.0784/30)) = ceil(9566.33) = 9567
  assert.equal(r.payback_days, 9567);
  assert.equal(r.verdict, "not_worth_paying");
  assert.equal(r.checks.length, 4);
  assert.ok(r.snapshot_date === "2026-12-20" && r.snapshot_tools === undefined);
  ok("run exampleQuery (not_worth_paying)");
}

// 4. run: worth_paying one-off, hand-checked
{
  // imp 50000, ctr 3%, conv 20% -> convs 300/mo; price 0.005, rail 2%
  // gross 1.50, net 1.47; fee 0.50 -> net_gain_year = 17.64 - 0.50 = 17.14
  // break_even = ceil(0.5/0.0049) = ceil(102.04) = 103
  // be_calls/day = ceil((103/360)*100)/100 = 28.62
  // payback = ceil(0.5/(1.47/30)) = ceil(10.20) = 11
  const r = T.run({ listing_fee_usd: 0.5, fee_mode: "one_off", impressions_per_month: 50000, ctr_pct: 3, conv_pct: 20, price_usd: 0.005, rail_fee_pct: 2 });
  assert.equal(r.conversions_per_month, 300);
  assert.ok(Math.abs(r.net_month_usd - 1.47) < 1e-9);
  assert.ok(Math.abs(r.net_gain_year_usd - 17.14) < 1e-6);
  assert.equal(r.break_even_conversions, 103);
  // be_calls/day: 103 conversions / 360 days = 0.2861/day -> ceil to 2dp = 0.29
  assert.equal(r.break_even_calls_per_day, 0.29);
  assert.equal(r.payback_days, 11);
  assert.equal(r.verdict, "worth_paying");
  ok("run worth_paying one-off");
}

// 5. run: monthly fee, hand-checked (worth_paying via volume)
{
  // imp 400000, ctr 1%, conv 15% -> convs 600/mo; price 0.01, rail 5% -> net 5.70/mo
  // cost_horizon = 3*12 = 36; net_gain_year = 68.40 - 36 = 32.40; payback null
  const r = T.run({ listing_fee_usd: 3, fee_mode: "monthly", impressions_per_month: 400000, ctr_pct: 1, conv_pct: 15, price_usd: 0.01, rail_fee_pct: 5 });
  assert.equal(r.conversions_per_month, 600);
  assert.ok(Math.abs(r.net_month_usd - 5.7) < 1e-9);
  assert.ok(Math.abs(r.net_gain_year_usd - 32.4) < 1e-9);
  // break_even = ceil(36/0.0095) = ceil(3789.47) = 3790
  assert.equal(r.break_even_conversions, 3790);
  assert.equal(r.payback_days, null);
  assert.equal(r.verdict, "worth_paying");
  ok("run monthly worth_paying");
}

// 6. run: monthly not worth
{
  // imp 10000, ctr 1%, conv 15% -> convs 15; price 0.01 rail 5 -> net 0.1425/mo
  // cost 36 -> net_gain_year = 1.71 - 36 = -34.29
  const r = T.run({ listing_fee_usd: 3, fee_mode: "monthly", impressions_per_month: 10000, ctr_pct: 1, conv_pct: 15, price_usd: 0.01, rail_fee_pct: 5 });
  assert.ok(Math.abs(r.net_gain_year_usd - (-34.29)) < 1e-6);
  assert.equal(r.verdict, "not_worth_paying");
  ok("run monthly not_worth_paying");
}

// 7. run: payback_slow band (one-off, positive but > 90 days)
{
  // imp 20000, ctr 2%, conv 10% -> convs 40; price 0.02, rail 2% -> net 0.784/mo
  // fee 25 -> net_gain_year = 9.408 - 25 = -15.59 -> still not_worth; adjust price 0.05: net 1.96/mo
  // fee 25 -> net_gain_year = 23.52 - 25 = -1.48 -> still negative. price 0.06: net 2.352/mo -> 28.22-25=3.22 positive
  // payback = ceil(25/(2.352/30)) = ceil(318.9) = 319 -> payback_slow
  const r = T.run({ listing_fee_usd: 25, fee_mode: "one_off", impressions_per_month: 20000, ctr_pct: 2, conv_pct: 10, price_usd: 0.06, rail_fee_pct: 2 });
  // net_gain_year = 2.352*12 - 25 = 3.224
  assert.ok(Math.abs(r.net_gain_year_usd - 3.224) < 1e-9);
  // break_even = ceil(25/0.0588) = ceil(425.17) = 426
  assert.equal(r.break_even_conversions, 426);
  assert.equal(r.payback_days, 319);
  assert.equal(r.verdict, "payback_slow");
  ok("run payback_slow band");
}

// 8. outputSchema / description hygiene
{
  const props = Object.keys(T.outputSchema.properties);
  const run = T.run(T.validate({ listing_fee_usd: "25", fee_mode: "one_off", impressions_per_month: "20000", ctr_pct: "2", conv_pct: "10", price_usd: "0.002" }).value);
  for (const p of props) assert.ok(p in run, `schema key ${p} missing in output`);
  assert.ok(T.description.includes("x402-directory-listing-roi"));
  assert.ok(T.description.includes("$0.002 on Base"));
  assert.ok(T.description.length <= 500);
  assert.ok(T.exampleQuery.listing_fee_usd === "25");
  ok("schema and description hygiene");
}

console.log(`passed ${n}`);
