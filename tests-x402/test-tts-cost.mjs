// tests-x402/test-tts-cost.mjs — offline checks
import { ttsCostTool } from "../api/_lib/x402tools/x402-tts-cost.mjs";

const t = ttsCostTool;
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-tts-cost");
ok("path", t.path === "/api/x402/x402-tts-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc", t.description.includes("x402-tts-cost") && t.description.length <= 500 && t.description.endsWith("Deterministic math, no account, $0.002 on Base."));
ok("exampleQuery strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery covers required", t.required.every((k) => t.exampleQuery[k] !== undefined));
ok("validate ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("raw 600000", res.raw_chars_month === 600000);
ok("retry extra 90000", res.retry_extra_chars === 90000);
ok("total chars 690000", res.total_chars_month === 690000);
ok("tts month 69", res.tts_month_usd === 69);
ok("retry tax 9", res.retry_tax_month_usd === 9);
ok("audio minutes 600", res.audio_minutes_month === 600);
ok("human equiv 30000", res.human_equiv_month_usd === 30000);
ok("share 13", res.retry_share_pct === 13);
ok("keep_automating verdict", res.verdict === "keep_automating");
ok("formula_note", typeof res.formula_note === "string" && res.formula_note.includes("chars_per_audio_minute"));
// cut_regen: 1000 chars/day, 0.1, 80% retries -> tax 2.4 of 5.4 = 44.4% share
ok("cut_regen verdict", t.run({ chars_day: 1000, price_per_1k_chars_usd: 0.1, retry_rate_pct: 80, chars_per_audio_minute: 1000, human_vo_usd_min: 1 }).verdict === "cut_regen");
// cost_fine: human 300 < 10x33, share 9.1%
ok("cost_fine verdict", t.run({ chars_day: 10000, price_per_1k_chars_usd: 0.1, retry_rate_pct: 10, chars_per_audio_minute: 1000, human_vo_usd_min: 1 }).verdict === "cost_fine");
// boundary: share is retry-rate driven only (r/(100+r)); 66% -> 39.8% -> cost_fine (human 0)
ok("boundary 39.8% share is cost_fine", t.run({ chars_day: 1000, price_per_1k_chars_usd: 0.2, retry_rate_pct: 66, chars_per_audio_minute: 1000, human_vo_usd_min: 0 }).verdict === "cost_fine");
// 67% -> 40.1% -> cut_regen
ok("boundary 40.1% share is cut_regen", t.run({ chars_day: 1000, price_per_1k_chars_usd: 0.2, retry_rate_pct: 67, chars_per_audio_minute: 1000, human_vo_usd_min: 0 }).verdict === "cut_regen");
// boundary: human exactly 10x total (330 = 10x33) -> keep_automating
ok("boundary exactly 10x human is keep_automating", t.run({ chars_day: 10000, price_per_1k_chars_usd: 0.1, retry_rate_pct: 10, chars_per_audio_minute: 1000, human_vo_usd_min: 1.1 }).verdict === "keep_automating");
// just under 10x (327 < 330) -> cost_fine
ok("boundary just under 10x is cost_fine", t.run({ chars_day: 10000, price_per_1k_chars_usd: 0.1, retry_rate_pct: 10, chars_per_audio_minute: 1000, human_vo_usd_min: 1.09 }).verdict === "cost_fine");
// zero volume stays cost_fine, no division blowup
const zero = t.run({ chars_day: 0, price_per_1k_chars_usd: 0, retry_rate_pct: 0, chars_per_audio_minute: 0, human_vo_usd_min: 0 });
ok("zero volume cost_fine", zero.verdict === "cost_fine" && zero.tts_month_usd === 0 && zero.retry_share_pct === 0 && zero.audio_minutes_month === 0);
ok("bad retry 101 rejected", t.validate({ chars_day: 1, price_per_1k_chars_usd: 0.1, retry_rate_pct: 101, chars_per_audio_minute: 1000, human_vo_usd_min: 1 }).ok === false);
ok("fractional chars_day rejected", t.validate({ chars_day: 1.5, price_per_1k_chars_usd: 0.1, retry_rate_pct: 0, chars_per_audio_minute: 1000, human_vo_usd_min: 1 }).ok === false);
ok("negative price rejected", t.validate({ chars_day: 1, price_per_1k_chars_usd: -0.01, retry_rate_pct: 0, chars_per_audio_minute: 1000, human_vo_usd_min: 1 }).ok === false);
ok("run throws on invalid", (() => { try { t.run({}); return false; } catch { return true; } })());
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
