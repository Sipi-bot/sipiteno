// Tests for x402-position-sizing (run: node tests-x402/test-position-sizing.mjs)
import assert from "node:assert";
import { positionSizingTool, sizePosition } from "../api/_lib/x402tools/x402-position-sizing.mjs";

let passed = 0;
let failed = 0;
function check(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`ok: ${name}`);
  } catch (e) {
    failed += 1;
    console.log(`FAIL: ${name}: ${e.message}`);
  }
}

// ---- module shape ----
check("slug", () => assert.equal(positionSizingTool.slug, "x402-position-sizing"));
check("price 50000", () => assert.equal(positionSizingTool.priceAtomic, 50000));
check("description <= 500", () => assert.ok(positionSizingTool.description.length <= 500, `len ${positionSizingTool.description.length}`));
check("slug in description", () => assert.ok(positionSizingTool.description.includes("x402-position-sizing")));
check("exampleQuery all strings", () => {
  for (const v of Object.values(positionSizingTool.exampleQuery)) assert.equal(typeof v, "string", `${v} not string`);
});

// ---- validate: error codes ----
const v = (q) => positionSizingTool.validate(q);
check("no equity -> EQUITY_REQUIRED", () => assert.equal(v({ stopPct: "2" }).error, "EQUITY_REQUIRED"));
check("equity 0 -> EQUITY_INVALID", () => assert.equal(v({ equity: "0", stopPct: "2" }).error, "EQUITY_INVALID"));
check("no stopPct -> STOPPCT_REQUIRED", () => assert.equal(v({ equity: "1000" }).error, "STOPPCT_REQUIRED"));
check("stopPct 0 -> STOPPCT_INVALID", () => assert.equal(v({ equity: "1", stopPct: "0" }).error, "STOPPCT_INVALID"));
check("stopPct 100 -> STOPPCT_INVALID", () => assert.equal(v({ equity: "1", stopPct: "100" }).error, "STOPPCT_INVALID"));
check("bad mode -> BAD_MODE", () => assert.equal(v({ mode: "martingale", equity: "1", stopPct: "5" }).error, "BAD_MODE"));
check("kelly no winRate -> WINRATE_REQUIRED", () => assert.equal(v({ equity: "1", stopPct: "5" }).error, "WINRATE_REQUIRED"));
check("kelly winRate 0 -> WINRATE_INVALID", () => assert.equal(v({ equity: "1", stopPct: "5", winRate: "0", payoffRatio: "2" }).error, "WINRATE_INVALID"));
check("kelly winRate 1 -> WINRATE_INVALID", () => assert.equal(v({ equity: "1", stopPct: "5", winRate: "1", payoffRatio: "2" }).error, "WINRATE_INVALID"));
check("kelly no payoff -> PAYOFFRATIO_REQUIRED", () => assert.equal(v({ equity: "1", stopPct: "5", winRate: "55" }).error, "PAYOFFRATIO_REQUIRED"));
check("kelly payoff 0 -> PAYOFFRATIO_INVALID", () => assert.equal(v({ equity: "1", stopPct: "5", winRate: "55", payoffRatio: "0" }).error, "PAYOFFRATIO_INVALID"));
check("fixed_fraction no riskPct -> RISKPCT_REQUIRED", () => assert.equal(v({ mode: "fixed_fraction", equity: "1", stopPct: "5" }).error, "RISKPCT_REQUIRED"));
check("vol_target no targetVol -> TARGETVOL_REQUIRED", () => assert.equal(v({ mode: "vol_target", equity: "1", stopPct: "5" }).error, "TARGETVOL_REQUIRED"));
check("vol_target realized 0 -> REALIZEDVOL_INVALID", () => assert.equal(v({ mode: "vol_target", equity: "1", stopPct: "5", targetVol: "20", realizedVol: "0" }).error, "REALIZEDVOL_INVALID"));
check("fundingApr negative -> FUNDINGAPR_INVALID", () => assert.equal(v({ equity: "1", stopPct: "5", fundingApr: "-3" }).error, "FUNDINGAPR_INVALID"));
check("maxLeverage 0 -> MAXLEVERAGE_INVALID", () => assert.equal(v({ equity: "1", stopPct: "5", maxLeverage: "0" }).error, "MAXLEVERAGE_INVALID"));
check("percent winRate coerced", () => {
  const r = v({ equity: "10000", stopPct: "2", winRate: "55", payoffRatio: "1.8" });
  assert.ok(r.ok);
  assert.equal(r.value.winRate, 0.55);
});
check("exampleQuery validates", () => {
  const r = v(positionSizingTool.exampleQuery);
  assert.ok(r.ok, JSON.stringify(r));
});

// ---- kelly math ----
check("kelly big fraction capped then leverage capped", () => {
  const r = sizePosition({ mode: "kelly", equity: 10000, stopPct: 2, winRate: 0.6, payoffRatio: 1.5, fundingApr: 0, maxLeverage: 10 });
  // kelly = 0.3333 -> half-Kelly cap 0.25 -> risk 2500 -> pos raw 125000 (12.5x) -> leverage cap 10
  assert.equal(r.verdict, "capped");
  assert.equal(r.flags.half_kelly_cap_active, true);
  assert.equal(r.flags.leverage_capped, true);
  assert.equal(r.numbers.risk_usd, 2000);
  assert.equal(r.numbers.position_usd, 100000);
  assert.equal(r.numbers.leverage_used, 10);
});
check("kelly no edge -> blocked NO_EDGE", () => {
  const r = sizePosition({ mode: "kelly", equity: 10000, stopPct: 2, winRate: 0.4, payoffRatio: 1.2 });
  assert.equal(r.verdict, "blocked");
  assert.equal(r.blocked_reason, "NO_EDGE");
  assert.equal(r.numbers, null);
});
check("kelly edge exactly zero -> blocked", () => {
  // w - (1-w)/R = 0.5 - 0.5/1 = 0
  const r = sizePosition({ mode: "kelly", equity: 10000, stopPct: 2, winRate: 0.5, payoffRatio: 1 });
  assert.equal(r.verdict, "blocked");
});
check("small kelly uncapped", () => {
  const r = sizePosition({ mode: "kelly", equity: 10000, stopPct: 2, winRate: 0.55, payoffRatio: 1.2, fundingApr: 0 });
  // kelly = 0.55 - 0.45/1.2 = 0.175 -> no cap
  assert.equal(r.verdict, "sized");
  assert.ok(!r.flags.half_kelly_cap_active);
  assert.equal(r.numbers.risk_fraction, 0.175);
});

// ---- fixed_fraction ----
check("fixed_fraction sized", () => {
  const r = sizePosition({ mode: "fixed_fraction", equity: 5000, stopPct: 1, riskPct: 2, fundingApr: 0 });
  assert.equal(r.verdict, "sized");
  assert.equal(r.numbers.risk_usd, 100);
  assert.equal(r.numbers.position_usd, 10000);
  assert.equal(r.numbers.leverage_used, 2);
});

// ---- vol_target ----
check("vol_target scales down", () => {
  const r = sizePosition({ mode: "vol_target", equity: 20000, stopPct: 5, targetVol: 20, realizedVol: 40, fundingApr: 0 });
  // ratio 0.5 -> risk 10000 -> pos 10000/0.05 = 200000 -> leverage 10 = default cap, not exceeded
  assert.equal(r.verdict, "sized");
  assert.equal(r.numbers.risk_fraction, 0.5);
  assert.equal(r.numbers.position_usd, 200000);
});
check("vol_target caps at 1.0", () => {
  const r = sizePosition({ mode: "vol_target", equity: 10000, stopPct: 5, targetVol: 60, realizedVol: 20, fundingApr: 0 });
  assert.equal(r.numbers.risk_fraction, 1);
  assert.ok(r.notes.some((s) => s.includes("capped at 1.0x")));
});

// ---- funding cap ----
check("funding blocks below 1x", () => {
  const r = sizePosition({ mode: "fixed_fraction", equity: 1000, stopPct: 1, riskPct: 5, fundingApr: 12, fundingBudgetApr: 5 });
  assert.equal(r.verdict, "blocked");
  assert.equal(r.blocked_reason, "FUNDING_BUDGET_EXCEEDED");
});
check("funding cap binds: example query math", () => {
  // equity 10000, kelly 0.3 -> half-Kelly 0.25, pos raw 125000 (12.5x),
  // funding cap 15/12 = 1.25, maxLev 5 -> effective cap 1.25
  const r = sizePosition({ mode: "kelly", equity: 10000, winRate: 0.55, payoffRatio: 1.8, stopPct: 2, fundingApr: 12, fundingBudgetApr: 15, maxLeverage: 5 });
  assert.equal(r.verdict, "capped");
  assert.equal(r.flags.leverage_capped, true);
  assert.equal(r.flags.funding_cap_active, true);
  assert.equal(r.numbers.leverage_cap, 1.25);
  assert.equal(r.numbers.position_usd, 12500);
  assert.equal(r.numbers.annual_funding_cost_usd, 1500);
});
check("maxLeverage cap without funding", () => {
  const r = sizePosition({ mode: "fixed_fraction", equity: 10000, stopPct: 1, riskPct: 10, maxLeverage: 3, fundingApr: 0 });
  assert.equal(r.verdict, "capped");
  assert.equal(r.numbers.leverage_used, 3);
  assert.ok(!r.flags.funding_cap_active);
});
check("zero fundingApr = no funding cap", () => {
  const r = sizePosition({ mode: "fixed_fraction", equity: 1000, stopPct: 10, riskPct: 1, fundingApr: 0 });
  assert.equal(r.numbers.funding_cap_leverage, null);
  assert.equal(r.verdict, "sized");
});

// ---- run() shape ----
check("run sized result fields", async () => {
  const out = await positionSizingTool.run(positionSizingTool.validate(positionSizingTool.exampleQuery).value);
  assert.ok(out.ok);
  assert.equal(out.result.verdict, "capped");
  assert.ok(out.result.headline.includes("Position sizing"));
  assert.ok(out.result.action.length > 0);
  assert.ok(out.result.money_note.includes("$0.05"));
});
check("run blocked result fields", async () => {
  const val = positionSizingTool.validate({ mode: "kelly", equity: "100", stopPct: "5", winRate: "10", payoffRatio: "1" }).value;
  const out = await positionSizingTool.run(val);
  assert.equal(out.result.verdict, "blocked");
  assert.equal(out.result.blocked_reason, "NO_EDGE");
});

// outputExample must equal a real compute on exampleQuery (PayAPI repair wave)
check("exampleQuery/outputExample match compute", () => {
  const val = positionSizingTool.validate(positionSizingTool.exampleQuery).value;
  const r = sizePosition(val);
  assert.equal(positionSizingTool.outputExample.verdict, r.verdict);
  assert.equal(positionSizingTool.outputExample.numbers.position_usd, r.numbers.position_usd);
  assert.equal(positionSizingTool.outputExample.numbers.leverage_used, r.numbers.leverage_used);
  assert.equal(positionSizingTool.outputExample.numbers.leverage_cap, r.numbers.leverage_cap);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
