// Unit checks for x402-vision-token-cost (tool #250). Run: node tests-x402/test-vision-token-cost.mjs
import { visionTokenCostTool as t } from "../api/_lib/x402tools/x402-vision-token-cost.mjs";
let p = 0, f = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? p++ : f++; };

// validation
ok(t.validate({ images_per_day: "50", image_width: "1024", image_height: "1024", detail: "high", input_usd_per_mtok: "2.5", days_per_month: "30" }).ok === true, "valid input accepted");
ok(t.validate({ images_per_day: "50", image_width: "1024", image_height: "1024", detail: "high", input_usd_per_mtok: "2.5" }).error === "days_per_month_required", "missing days_per_month rejected");
ok(t.validate({ images_per_day: "50", image_width: "1024", image_height: "1024", detail: "ultra", input_usd_per_mtok: "2.5", days_per_month: "30" }).error === "detail_invalid", "bad detail tier rejected");
ok(t.validate({ images_per_day: "50", image_width: "3", image_height: "1024", detail: "low", input_usd_per_mtok: "2.5", days_per_month: "30" }).error === "image_width_invalid", "width under 16 rejected");
ok(t.validate({ images_per_day: "0", image_width: "1024", image_height: "1024", detail: "low", input_usd_per_mtok: "2.5", days_per_month: "30" }).error === "images_per_day_invalid", "zero volume rejected");
ok(t.validate({ images_per_day: "50", image_width: "1024", image_height: "1024", detail: "low", input_usd_per_mtok: "0", days_per_month: "30" }).error === "input_usd_per_mtok_invalid", "zero price rejected");

// math: 50/day 1024x1024 high 2.5 30d -> 768x768, 4 tiles, 765 tok, 1500 imgs, 1.1475M tok, $2.8688
let r = (await t.run(t.validate({ images_per_day: "50", image_width: "1024", image_height: "1024", detail: "high", input_usd_per_mtok: "2.5", days_per_month: "30" }).value)).result;
ok(r.tiles_per_image === 4 && r.scaled_dimensions === "768x768" && r.tokens_per_image === 765, "tile math 1024 sq -> 4 tiles 765 tokens");
ok(r.month_tokens === 1147500 && r.month_usd === 2.8688, "month math 2.8688");
ok(r.low_detail_month_usd === 0.3188 && r.high_detail_month_usd === 2.8688, "low vs high month split");
ok(r.downscale && r.downscale.tokens_per_image === 255 && r.downscale.month_usd === 0.9563 && r.downscale.savings_usd === 1.9125, "downscale half-res 1 tile 255 tok saves 1.9125");
ok(/noise/.test(r.headline), "cheap branch for $2.87/mo");

// volume branch: 500/day -> $28.6875 >= 10, tiles 4 -> downscale headline
r = (await t.run(t.validate({ images_per_day: "500", image_width: "1024", image_height: "1024", detail: "high", input_usd_per_mtok: "2.5", days_per_month: "30" }).value)).result;
ok(r.month_usd === 28.6875 && /downscale/.test(r.headline) && r.downscale.savings_usd === 19.125, "downscale branch at volume");

// switch-to-low branch: 600/day 512x512 high -> tiles 1, $11.475 >= 10
r = (await t.run(t.validate({ images_per_day: "600", image_width: "512", image_height: "512", detail: "high", input_usd_per_mtok: "2.5", days_per_month: "30" }).value)).result;
ok(r.tiles_per_image === 1 && r.month_usd === 11.475 && /switch to low/.test(r.headline), "switch-to-low branch tiles<4");

// low-detail branch: 1000/day 4000x3000 low -> flat 85 tok, high alt 765 tok
r = (await t.run(t.validate({ images_per_day: "1000", image_width: "4000", image_height: "3000", detail: "low", input_usd_per_mtok: "2.5", days_per_month: "30" }).value)).result;
ok(r.tokens_per_image === 85 && r.month_usd === 6.375 && r.high_detail_month_usd === 57.375 && /flat floor/.test(r.headline), "low-detail branch flat floor + high alt priced");

// long-side cap: 4000x1000 high -> scale min(768/1000, 2000/4000)=0.5 -> 2000x500 -> tiles 4x1=4 -> 765 tok
r = (await t.run(t.validate({ images_per_day: "10", image_width: "4000", image_height: "1000", detail: "high", input_usd_per_mtok: "2.5", days_per_month: "30" }).value)).result;
ok(r.tiles_per_image === 4 && r.tokens_per_image === 765 && r.scaled_dimensions === "2000x500", "long-side 2000px cap applied");

console.log(`\n${p} passed, ${f} failed`);
process.exit(f ? 1 : 0);
