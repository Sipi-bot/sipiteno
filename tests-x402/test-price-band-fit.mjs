import { priceBandFitTool as t } from "../api/_lib/x402tools/x402-price-band-fit.mjs";

let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; } else { fail++; console.log("FAIL", name); } }
const err = (q) => t.validate(q);
const run = async (q) => (await t.run(t.validate(q).value)).result;

ok("valid", err({ current_price_usd: "0.002", calls_per_day: "50" }).ok === true);
ok("missing price", err({ calls_per_day: "1" }).error === "current_price_usd_required");
ok("missing calls", err({ current_price_usd: "0.01" }).error === "calls_per_day_required");
ok("zero price", err({ current_price_usd: "0", calls_per_day: "1" }).error === "current_price_usd_invalid");
ok("negative calls", err({ current_price_usd: "0.01", calls_per_day: "-1" }).error === "calls_per_day_invalid");
ok("float calls", err({ current_price_usd: "0.01", calls_per_day: "2.5" }).error === "calls_per_day_invalid");

const micro = await run({ current_price_usd: "0.002", calls_per_day: "50" });
ok("micro band", micro.band === "micro");
ok("micro verdict", micro.verdict === "raise_band");
ok("micro revenue", micro.revenue_month_usd === 3);
ok("micro headline cheap cmp", micro.headline.includes("3.9069"));
ok("micro action", micro.action.includes("cheap band"));
ok("micro vs avg", micro.multiple_of_band_avg === 12.0724);

const b5 = await run({ current_price_usd: "0.005", calls_per_day: "1" });
ok("0.005 is cheap", b5.band === "cheap" && b5.verdict === "hold");
const b5001 = await run({ current_price_usd: "0.0051", calls_per_day: "1" });
ok("0.0051 is cheap", b5001.band === "cheap");

const cheap = await run({ current_price_usd: "0.01", calls_per_day: "200" });
ok("cheap band", cheap.band === "cheap");
ok("cheap verdict hold", cheap.verdict === "hold");
ok("cheap revenue", cheap.revenue_month_usd === 60);
ok("cheap money note", cheap.money_note.includes("$60/mo"));

const b5c = await run({ current_price_usd: "0.05", calls_per_day: "1" });
ok("0.05 is mid", b5c.band === "mid" && b5c.verdict === "premium_watch");
const b51 = await run({ current_price_usd: "0.051", calls_per_day: "1" });
ok("0.051 is mid", b51.band === "mid");

const prem = await run({ current_price_usd: "0.5", calls_per_day: "1" });
ok("premium band", prem.band === "premium");
ok("premium verdict", prem.verdict === "premium_watch");
const high = await run({ current_price_usd: "10", calls_per_day: "1" });
ok("high band", high.band === "high");
ok("high range null", high.band_range_usd[1] === null);
ok("high headline", high.headline.includes("2,606"));

ok("market snapshot", t.market === undefined || typeof t.slug === "string");
const withMarket = micro.market;
ok("market listed total", withMarket.total_listings === 66843);
ok("market bands count", withMarket.bands.length === 5);
ok("micro avg", withMarket.bands[0].avg_per_listing_30d_usd === 0.2485);
ok("cheap avg", withMarket.bands[1].avg_per_listing_30d_usd === 3.9069);
ok("gmv", withMarket.gmv_30d_usd === 141300.48);
ok("price fields", t.priceAtomic === 2000 && t.priceLabel === "0.002");
ok("slug/path", t.slug === "x402-price-band-fit" && t.path === "/api/x402/x402-price-band-fit");
ok("description length", t.description.length <= 500);

console.log(`${pass}/${pass + fail} pass`);
process.exit(fail ? 1 : 0);
