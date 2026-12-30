// Unit checks for x402-audio-token-cost (voice-agent audio bill economics).
// Run: node tests-x402/test-x402-audio-token-cost.mjs
import { audioTokenCostTool as t } from "../api/_lib/x402tools/x402-audio-token-cost.mjs";
let p = 0, f = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? p++ : f++; };

// validation
ok(t.validate({ calls_per_day: "200", avg_in_seconds: "45", avg_out_seconds: "60", audio_in_usd_per_mtok: "32", audio_out_usd_per_mtok: "64", text_in_usd_per_mtok: "2.5", text_out_usd_per_mtok: "10", days_per_month: "30" }).ok === true, "valid input accepted");
ok(t.validate({ calls_per_day: "200", avg_in_seconds: "45", avg_out_seconds: "60", audio_in_usd_per_mtok: "32", audio_out_usd_per_mtok: "64", text_in_usd_per_mtok: "2.5", days_per_month: "30" }).error === "text_out_usd_per_mtok_required", "missing text_out price rejected");
ok(t.validate({ calls_per_day: "200", avg_in_seconds: "0", avg_out_seconds: "60", audio_in_usd_per_mtok: "32", audio_out_usd_per_mtok: "64", text_in_usd_per_mtok: "2.5", text_out_usd_per_mtok: "10", days_per_month: "30" }).error === "avg_in_seconds_invalid", "zero input seconds rejected");
ok(t.validate({ calls_per_day: "200", avg_in_seconds: "45", avg_out_seconds: "60", audio_in_usd_per_mtok: "32", audio_out_usd_per_mtok: "0", text_in_usd_per_mtok: "2.5", text_out_usd_per_mtok: "10", days_per_month: "30" }).error === "audio_out_usd_per_mtok_invalid", "zero audio-out price rejected");
ok(t.validate({ calls_per_day: "0", avg_in_seconds: "45", avg_out_seconds: "60", audio_in_usd_per_mtok: "32", audio_out_usd_per_mtok: "64", text_in_usd_per_mtok: "2.5", text_out_usd_per_mtok: "10", days_per_month: "30" }).error === "calls_per_day_invalid", "zero call volume rejected");
ok(t.validate({ calls_per_day: "200", avg_in_seconds: "45", avg_out_seconds: "60", audio_in_usd_per_mtok: "32", audio_out_usd_per_mtok: "64", text_in_usd_per_mtok: "2.5", text_out_usd_per_mtok: "10", days_per_month: "32" }).error === "days_per_month_invalid", "32 days rejected");

// math: 200/day, 45s in / 60s out, 32/64 audio + 2.5/10 text, 30d
// -> 6000 calls; in 4500 + out 12000 tok/call; 27M + 72M tok/mo
// -> voice $864 + $4608 = $5472; text $14.97; savings 5457.03 (99.7264%); out share 84.2105%
let r = (await t.run(t.validate({ calls_per_day: "200", avg_in_seconds: "45", avg_out_seconds: "60", audio_in_usd_per_mtok: "32", audio_out_usd_per_mtok: "64", text_in_usd_per_mtok: "2.5", text_out_usd_per_mtok: "10", days_per_month: "30" }).value)).result;
ok(r.in_tokens_per_call === 4500 && r.out_tokens_per_call === 12000 && r.in_tokens_month === 27000000 && r.out_tokens_month === 72000000, "token math 4500/12000 per call, 27M/72M per month");
ok(r.voice_in_usd === 864 && r.voice_out_usd === 4608 && r.voice_month_usd === 5472 && r.per_call_usd === 0.912, "voice bill 864 + 4608 = 5472, 0.912 per call");
ok(r.text_month_usd === 14.97 && r.savings_usd === 5457.03, "text compare 14.97, savings 5457.03");
ok(r.output_share_pct === 84.2105 && /out-heavy/.test(r.headline), "out-heavy branch at 84.2105% output share");

// noise branch: 10/day, 5s/5s, cheap prices -> voice $0.75 < 10
r = (await t.run(t.validate({ calls_per_day: "10", avg_in_seconds: "5", avg_out_seconds: "5", audio_in_usd_per_mtok: "1", audio_out_usd_per_mtok: "2", text_in_usd_per_mtok: "0.5", text_out_usd_per_mtok: "1", days_per_month: "30" }).value)).result;
ok(r.voice_month_usd === 0.75 && /noise/.test(r.headline), "noise branch under $10/mo");

// text-first branch: 200/day, 60s in / 5s out -> out share 25%, text saves 99.7264%
r = (await t.run(t.validate({ calls_per_day: "200", avg_in_seconds: "60", avg_out_seconds: "5", audio_in_usd_per_mtok: "32", audio_out_usd_per_mtok: "64", text_in_usd_per_mtok: "2.5", text_out_usd_per_mtok: "10", days_per_month: "30" }).value)).result;
ok(r.voice_month_usd === 1536 && r.output_share_pct === 25 && /text-first/.test(r.headline), "text-first branch with in-heavy mix");

// voice-core branch: 100/day, 120s in / 5s out, text price 1500/M -> savings 0
r = (await t.run(t.validate({ calls_per_day: "100", avg_in_seconds: "120", avg_out_seconds: "5", audio_in_usd_per_mtok: "32", audio_out_usd_per_mtok: "64", text_in_usd_per_mtok: "1500", text_out_usd_per_mtok: "1500", days_per_month: "30" }).value)).result;
ok(r.voice_month_usd === 1344 && r.savings_usd === 0 && /voice-core/.test(r.headline), "voice-core branch when text mode costs more");

console.log(`\n${p} passed, ${f} failed`);
process.exit(f ? 1 : 0);
