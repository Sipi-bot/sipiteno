// Unit checks for x402-video-token-cost (video-input frame-sampling bill economics).
// Run: node tests-x402/test-video-token-cost.mjs
import { videoTokenCostTool as t } from "../api/_lib/x402tools/x402-video-token-cost.mjs";
let p = 0, f = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? p++ : f++; };

// module shape
ok(t.slug === "x402-video-token-cost" && t.path === "/api/x402/x402-video-token-cost", "slug and path registered");
ok(t.priceAtomic === 2000 && t.priceLabel === "0.002", "price 0.002 / atomic 2000");
ok(t.description.includes("x402-video-token-cost") && t.description.length <= 450, "description contains slug and is <=450 chars (" + t.description.length + ")");

// validation
const EX = { video_minutes_per_day: "120", calls_per_day: "30", fps: "1", tokens_per_frame: "283", usd_per_mtok: "2.5", days_per_month: "30" };
ok(t.validate(EX).ok === true, "example input accepted");
ok(t.validate({ ...EX, video_minutes_per_day: undefined }).error === "video_minutes_per_day_required", "missing minutes rejected");
ok(t.validate({ ...EX, fps: "0" }).error === "fps_invalid", "zero fps rejected");
ok(t.validate({ ...EX, fps: "11" }).error === "fps_invalid", "fps above 10 rejected");
ok(t.validate({ ...EX, tokens_per_frame: "0" }).error === "tokens_per_frame_invalid", "zero tokens per frame rejected");
ok(t.validate({ ...EX, calls_per_day: "2.5" }).error === "calls_per_day_invalid", "fractional calls rejected");
ok(t.validate({ ...EX, days_per_month: "31" }).ok === true && t.validate({ ...EX, days_per_month: "32" }).error === "days_per_month_invalid", "days_per_month 1-31 enforced");
ok(t.validate({ ...EX, prev_monthly_bill_usd: "-1" }).error === "prev_monthly_bill_usd_invalid", "negative prev bill rejected");
ok(t.validate({ ...EX, prev_monthly_bill_usd: "" }).ok === true, "empty prev bill ignored");

// math: 120 min/day = 7200s; 30 calls/day -> 240s/video; 1 fps x 283 tok = 67920 tok/video
// 900 calls/mo -> 61,128,000 tokens -> $152.82 at $2.5/MTok
let r = (await t.run(t.validate(EX).value)).result;
ok(r.calls_month === 900 && r.seconds_per_video === 240 && r.frames_per_video === 240, "900 calls, 240s per video, 240 frames");
ok(r.tokens_per_video === 67920 && r.tokens_per_month === 61128000, "67920 tokens per video, 61128000 per month");
ok(r.monthly_bill_usd === 152.82 && r.per_call_usd === 0.1698, "bill 152.82, 0.1698 per call");
ok(r.suggested_fps === 0.5 && r.savings_usd === 76.41 && r.savings_share_pct === 50, "halving fps saves exactly 76.41 (50%)");
ok(r.headline.includes("downsample_fps") && r.headline.includes("152.82"), "downsample headline carries numbers");
ok(r.action.includes("916.92"), "action carries the annual swing 916.92");
ok(r.money_note.includes("61128000") && r.money_note.includes("900"), "money_note carries token and call counts");

// verdict boundaries: noise under $1/mo, downsample above 1 with fps>0.5, shorten_watch at fps<=0.5
const noiseQ = { ...EX, video_minutes_per_day: "1", calls_per_day: "5", fps: "0.1", tokens_per_frame: "50", usd_per_mtok: "2.5", days_per_month: "1" };
let rn = (await t.run(t.validate(noiseQ).value)).result;
ok(rn.monthly_bill_usd < 1 && rn.headline.startsWith("video_noise"), "noise verdict under $1/mo (bill " + rn.monthly_bill_usd + ")");
// bill 1.05: 1 min/day, 1 call, fps 1, 70 tok/frame, 30 days, price 0.5 -> 126000 tok * 0.5 = 0.063... use price 5 -> 0.63; price 9 -> 1.134
const smallQ = { ...EX, video_minutes_per_day: "1", calls_per_day: "1", fps: "1", tokens_per_frame: "70", usd_per_mtok: "9", days_per_month: "30" };
let rs = (await t.run(t.validate(smallQ).value)).result;
ok(rs.monthly_bill_usd === 1.134 && rs.headline.startsWith("downsample_fps"), "just above $1 goes to downsample_fps");
// fps exactly 0.5 -> shorten_watch branch
const leanQ = { ...EX, fps: "0.5" };
let rl = (await t.run(t.validate(leanQ).value)).result;
ok(rl.headline.startsWith("shorten_watch") && rl.suggested_fps === 0.5, "fps 0.5 (lean) routes to shorten_watch");
ok(rl.savings_usd === 22.923 && rl.monthly_bill_usd === 76.41, "shorten_watch saves 30% of the 76.41 bill (22.923)");
// fps 0.6 stays downsample
ok((await t.run(t.validate({ ...EX, fps: "0.6", usd_per_mtok: "10" }).value)).result.headline.startsWith("downsample_fps"), "fps 0.6 stays downsample_fps");

// prev delta line
let rp = (await t.run(t.validate({ ...EX, prev_monthly_bill_usd: "200" }).value)).result;
ok(rp.prev_monthly_bill_usd === 200 && rp.delta_usd === -47.18 && rp.delta_pct === -23.59 && rp.trend === "improving", "prev delta improving -47.18 (-23.59%)");
let rp2 = (await t.run(t.validate({ ...EX, prev_monthly_bill_usd: "100" }).value)).result;
ok(rp2.trend === "worsening" && rp2.delta_usd === 52.82, "prev delta worsening +52.82");
let rp3 = (await t.run(t.validate({ ...EX, prev_monthly_bill_usd: "152.82" }).value)).result;
ok(rp3.trend === "flat", "prev delta flat at equal bill");
ok(!("prev_monthly_bill_usd" in r), "no delta keys when prev not given");

// outputExample determinism: deep-equal to a fresh run
const fresh = (await t.run(t.validate(EX).value)).result;
ok(JSON.stringify(fresh) === JSON.stringify(t.outputExample), "outputExample equals live run output");
// ASCII-only buyer-facing strings
ok(!/[^\x00-\x7F]/.test(JSON.stringify(fresh)), "result strings are ASCII-only");
// paid contract shape
ok((await t.run(t.validate(EX).value)).ok === true, "run returns ok:true wrapper for servePaid");

console.log(p + " passed, " + f + " failed");
if (f > 0) process.exit(1);
