// Tests for x402-registry-noise-index: pure helpers and verdict copy (offline, no network).
import { pctOf, liveVerdict, chainStats, verdictCopy } from "../api/_lib/x402tools/x402-registry-noise-index.mjs";

let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) pass++; else { fail++; console.log("FAIL", label); } };

// pctOf
ok(pctOf(50, 200) === 25, "pct: 50/200 = 25");
ok(pctOf(1, 3) === 33.3, "pct: rounds to 1 decimal");
ok(pctOf(0, 100) === 0, "pct: zero part");
ok(pctOf(10, 0) === null, "pct: zero whole -> null");
ok(pctOf(10, -5) === null, "pct: negative whole -> null");
ok(pctOf(NaN, 100) === null, "pct: NaN part -> null");

// liveVerdict boundaries
ok(liveVerdict(9.9) === "discovery_danger_zone", "verdict: 9.9 danger");
ok(liveVerdict(10) === "thin_market", "verdict: 10 thin (boundary)");
ok(liveVerdict(24.9) === "thin_market", "verdict: 24.9 thin");
ok(liveVerdict(25) === "healthy_market", "verdict: 25 healthy");
ok(liveVerdict(0) === "discovery_danger_zone", "verdict: 0 danger");
ok(liveVerdict(-1) === "thin_market", "verdict: negative falls back to thin");
ok(liveVerdict(NaN) === "thin_market", "verdict: NaN falls back to thin");

// chainStats on real pulse-style numbers (12 Dec: 1,291,878 / 27,528 / 2,798)
const s = chainStats(1291878, 27528, 2798);
ok(s.noise_pct === 97.9, "stats: noise_pct 97.9");
ok(s.live_ratio_pct === 10.2, "stats: live_ratio 10.2");
ok(s.verdict === "thin_market", "stats: verdict thin_market");
const d = chainStats(0, 0, 0);
ok(d.noise_pct === null && d.live_ratio_pct === null, "stats: zero chain -> null pcts");

// verdictCopy: every verdict yields all three fields with real strings
for (const v of ["discovery_danger_zone", "thin_market", "healthy_market"]) {
  const c = verdictCopy(v, 10.2, 97.9);
  ok(!!c.money_note && !!c.headline && !!c.action, `copy: ${v} has all fields`);
  ok(c.money_note.includes("97.9"), `copy: ${v} interpolates noise pct`);
}
ok(verdictCopy("nope", 1, 1) === undefined, "copy: unknown verdict -> undefined");

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
