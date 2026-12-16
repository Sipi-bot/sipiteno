// tests-x402/test-video-gen-cost.mjs — offline checks
import { videoGenCostTool } from "../api/_lib/x402tools/x402-video-gen-cost.mjs";

const t = videoGenCostTool;
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-video-gen-cost");
ok("path", t.path === "/api/x402/x402-video-gen-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc", t.description.includes("x402-video-gen-cost") && t.description.length <= 500 && t.description.endsWith("Deterministic math, no account, $0.002 on Base."));
ok("exampleQuery strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery covers required", t.required.every((k) => t.exampleQuery[k] !== undefined));
ok("validate ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("clips month 300", res.clips_month === 300);
ok("raw seconds 3000", res.raw_seconds_month === 3000);
ok("regen extra 750", res.regen_extra_seconds === 750);
ok("total seconds 3750", res.total_seconds_month === 3750);
ok("video month 562.5", res.video_month_usd === 562.5);
ok("regen tax 112.5", res.regen_tax_month_usd === 112.5);
ok("finished minutes 50", res.finished_minutes_month === 50);
ok("human equiv 6000", res.human_equiv_month_usd === 6000);
ok("share 20", res.regen_share_pct === 20);
ok("keep_automating verdict", res.verdict === "keep_automating");
ok("formula_note", typeof res.formula_note === "string" && res.formula_note.includes("seconds_per_clip"));
// cut_regen: 10 clips/day x 10s, 0.15, 80% regen -> share = 80/180 = 44.4%
ok("cut_regen verdict", t.run({ clips_day: 10, seconds_per_clip: 10, price_per_second_usd: 0.15, regen_rate_pct: 80, human_editor_usd_min: 1 }).verdict === "cut_regen");
// cost_fine: regen 0, editor 80 -> human 4000 < 10x450
ok("cost_fine verdict", t.run({ clips_day: 10, seconds_per_clip: 10, price_per_second_usd: 0.15, regen_rate_pct: 0, human_editor_usd_min: 80 }).verdict === "cost_fine");
// boundary: share is regen-rate driven only (r/(100+r)); 66% -> 39.8% -> cost_fine (human 0)
ok("boundary 39.8% share is cost_fine", t.run({ clips_day: 10, seconds_per_clip: 10, price_per_second_usd: 0.15, regen_rate_pct: 66, human_editor_usd_min: 0 }).verdict === "cost_fine");
// 67% -> 40.1% -> cut_regen
ok("boundary 40.1% share is cut_regen", t.run({ clips_day: 10, seconds_per_clip: 10, price_per_second_usd: 0.15, regen_rate_pct: 67, human_editor_usd_min: 0 }).verdict === "cut_regen");
// boundary: human exactly 10x total (4500 = 10x450) -> keep_automating
ok("boundary exactly 10x human is keep_automating", t.run({ clips_day: 10, seconds_per_clip: 10, price_per_second_usd: 0.15, regen_rate_pct: 0, human_editor_usd_min: 90 }).verdict === "keep_automating");
// just under 10x (4495 < 4500) -> cost_fine
ok("boundary just under 10x is cost_fine", t.run({ clips_day: 10, seconds_per_clip: 10, price_per_second_usd: 0.15, regen_rate_pct: 0, human_editor_usd_min: 89.9 }).verdict === "cost_fine");
// zero volume stays cost_fine, no division blowup
const zero = t.run({ clips_day: 0, seconds_per_clip: 0, price_per_second_usd: 0, regen_rate_pct: 0, human_editor_usd_min: 0 });
ok("zero volume cost_fine", zero.verdict === "cost_fine" && zero.video_month_usd === 0 && zero.regen_share_pct === 0 && zero.finished_minutes_month === 0);
// fractional seconds_per_clip accepted
ok("fractional seconds accepted", t.run({ clips_day: 10, seconds_per_clip: 7.5, price_per_second_usd: 0.15, regen_rate_pct: 0, human_editor_usd_min: 0 }).total_seconds_month === 2250);
ok("bad regen 101 rejected", t.validate({ clips_day: 1, seconds_per_clip: 10, price_per_second_usd: 0.15, regen_rate_pct: 101, human_editor_usd_min: 1 }).ok === false);
ok("fractional clips_day rejected", t.validate({ clips_day: 1.5, seconds_per_clip: 10, price_per_second_usd: 0.15, regen_rate_pct: 0, human_editor_usd_min: 1 }).ok === false);
ok("negative price rejected", t.validate({ clips_day: 1, seconds_per_clip: 10, price_per_second_usd: -0.01, regen_rate_pct: 0, human_editor_usd_min: 1 }).ok === false);
ok("run throws on invalid", (() => { try { t.run({}); return false; } catch { return true; } })());
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
