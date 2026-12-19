// x402-position-sizing: funding-aware position sizing for crypto trading
// agents. Pure deterministic math, no market data, no keys:
//   mode=kelly          - Kelly fraction from winRate + payoffRatio,
//                         capped at a 25% "half-Kelly" hard ceiling
//   mode=fixed_fraction - fixed % of equity risked per trade
//   mode=vol_target     - target annual vol / realized annual vol
// Common inputs: equity (USD), stopPct (entry-to-stop distance in %),
// fundingApr (annualized funding cost on notional, %), fundingBudgetApr
// (max acceptable funding cost as % of equity per year, default 5),
// maxLeverage (default 10). Funding caps leverage at
// fundingBudgetApr / fundingApr: a 12% APR funding rate with a 5% budget
// allows at most 0.42x leverage. Kelly with f* <= 0 blocks (no edge).
// Premium sizing verdict, $0.05 on Base (upgraded from $0.002 per payer-first policy, Maryan ok 19 Dec). Preview at /api/x402/x402-position-sizing-preview.

const HALF_KELLY_CAP = 0.25;

function num(q, key) {
  const raw = q?.[key];
  if (raw === undefined || String(raw).trim() === "") return { missing: true };
  const n = Number(raw);
  if (!Number.isFinite(n)) return { bad: true };
  return { n };
}

// Pure core, exported for offline tests.
export function sizePosition(v) {
  const equity = v.equity;
  const stopPct = v.stopPct;
  const mode = v.mode;
  const fundingApr = v.fundingApr ?? 0;
  const fundingBudgetApr = v.fundingBudgetApr ?? 5;
  const maxLeverage = v.maxLeverage ?? 10;

  const flags = {};
  const notes = [];

  // 1. risk fraction per mode
  let riskFraction;
  if (mode === "kelly") {
    const w = v.winRate;
    const R = v.payoffRatio;
    const kelly = w - (1 - w) / R;
    flags.kelly_fraction = Math.round(kelly * 10000) / 10000;
    if (kelly <= 0) {
      return {
        verdict: "blocked",
        blocked_reason: "NO_EDGE",
        flags,
        notes: ["Kelly fraction is <= 0: this win rate and payoff ratio have no positive expectancy"],
        numbers: null,
      };
    }
    riskFraction = kelly;
    if (riskFraction > HALF_KELLY_CAP) {
      riskFraction = HALF_KELLY_CAP;
      flags.half_kelly_cap_active = true;
      notes.push(`full Kelly ${flags.kelly_fraction} was capped at ${HALF_KELLY_CAP} of equity per trade (half-Kelly discipline)`);
    }
  } else if (mode === "fixed_fraction") {
    riskFraction = v.riskPct / 100;
    if (riskFraction > HALF_KELLY_CAP) {
      riskFraction = HALF_KELLY_CAP;
      flags.risk_cap_active = true;
      notes.push(`riskPct ${v.riskPct}% was capped at ${HALF_KELLY_CAP * 100}% of equity per trade`);
    }
  } else {
    // vol_target
    const ratio = v.targetVol / v.realizedVol;
    riskFraction = Math.min(ratio, 1);
    flags.vol_ratio = Math.round(ratio * 10000) / 10000;
    if (ratio > 1) notes.push(`target vol ${v.targetVol}% is above realized vol ${v.realizedVol}%; exposure capped at 1.0x equity risk`);
    if (ratio < 1) notes.push(`realized vol ${v.realizedVol}% exceeds target ${v.targetVol}%; size scaled down proportionally`);
  }

  // 2. funding leverage cap
  let fundingCapLeverage = null;
  if (fundingApr > 0) {
    fundingCapLeverage = Math.round((fundingBudgetApr / fundingApr) * 1000) / 1000;
    flags.funding_cap_leverage = fundingCapLeverage;
    if (fundingCapLeverage < 1) {
      return {
        verdict: "blocked",
        blocked_reason: "FUNDING_BUDGET_EXCEEDED",
        flags,
        notes: [`funding ${fundingApr}% APR exceeds the ${fundingBudgetApr}% annual funding budget even at 1x leverage`],
        numbers: null,
      };
    }
    if (fundingCapLeverage < maxLeverage) flags.funding_cap_active = true;
  }

  const leverageCap = Math.min(maxLeverage, fundingCapLeverage ?? Infinity);

  // 3. size
  const riskUsd = equity * riskFraction;
  const positionUsdRaw = riskUsd / (stopPct / 100);
  const leverageRaw = positionUsdRaw / equity;

  let verdict = "sized";
  let positionUsd = positionUsdRaw;
  let leverageUsed = leverageRaw;
  if (leverageRaw > leverageCap) {
    verdict = "capped";
    leverageUsed = leverageCap;
    positionUsd = leverageCap * equity;
    if (fundingCapLeverage !== null && fundingCapLeverage <= maxLeverage) flags.funding_cap_active = true;
    flags.leverage_capped = true;
    notes.push(`unconstrained size would use ${Math.round(leverageRaw * 100) / 100}x leverage; capped at ${leverageCap}x`);
  }
  const riskUsdFinal = positionUsd * (stopPct / 100);

  const numbers = {
    mode,
    equity_usd: equity,
    risk_fraction: Math.round(riskFraction * 10000) / 10000,
    risk_usd: Math.round(riskUsdFinal * 100) / 100,
    stop_pct: stopPct,
    position_usd: Math.round(positionUsd * 100) / 100,
    leverage_used: Math.round(leverageUsed * 1000) / 1000,
    leverage_cap: Math.round(leverageCap * 1000) / 1000,
    max_leverage: maxLeverage,
    funding_apr_pct: fundingApr,
    funding_budget_apr_pct: fundingBudgetApr,
    annual_funding_cost_usd: Math.round(positionUsd * (fundingApr / 100) * 100) / 100,
  };

  return { verdict, blocked_reason: null, flags, notes, numbers };
}

export const positionSizingTool = {
  slug: "x402-position-sizing",
  path: "/api/x402/x402-position-sizing",
  method: "GET",
  priceAtomic: 50000,
  priceLabel: "0.05",
  serviceName: "Sipiteno Position Sizing",
  tags: ["trading", "risk", "ai-agents"],
  description:
    "x402-position-sizing: funding-aware position sizing for trading agents, pure math no keys. mode=kelly sizes from win rate and payoff (25% half-Kelly cap), mode=fixed_fraction risks a fixed % of equity, mode=vol_target scales by target/realized vol. All modes apply your stop distance, a leverage ceiling and a funding cap, so high funding shrinks the trade or blocks it. Verdict sized, capped or blocked with full numbers and a fix list. Premium sizing verdict tier, $0.05 on Base.",
  params: {
    mode: { description: "kelly (default), fixed_fraction or vol_target" },
    equity: { description: "account equity in USD" },
    stopPct: { description: "entry-to-stop distance in % of entry price" },
    winRate: { description: "mode=kelly: win rate as 0-1 or 0-100" },
    payoffRatio: { description: "mode=kelly: average win / average loss, > 0" },
    riskPct: { description: "mode=fixed_fraction: % of equity to risk per trade" },
    targetVol: { description: "mode=vol_target: target annualized vol in %" },
    realizedVol: { description: "mode=vol_target: realized annualized vol in %" },
    fundingApr: { description: "annualized funding cost on notional in % (0 = ignore)" },
    fundingBudgetApr: { description: "max funding cost as % of equity per year (default 5)" },
    maxLeverage: { description: "leverage ceiling, 1-100 (default 10)" },
  },
  required: ["equity", "stopPct"],
  exampleQuery: {
    mode: "kelly",
    equity: "10000",
    winRate: "55",
    payoffRatio: "1.8",
    stopPct: "2",
    fundingApr: "12",
    fundingBudgetApr: "15",
    maxLeverage: "5",
  },
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string" }, numbers: { type: "object" }, flags: { type: "object" }, "notes": { "type": "array" }, "fix_list": { "type": "array" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" }, "money_note": { "type": "string" } },
  },
  outputExample: {
      "verdict": "capped",
      "flags": {
        "kelly_fraction": 0.3,
        "half_kelly_cap_active": true,
        "funding_cap_leverage": 1.25,
        "funding_cap_active": true,
        "leverage_capped": true
      },
      "notes": [
        "full Kelly 0.3 was capped at 0.25 of equity per trade (half-Kelly discipline)",
        "unconstrained size would use 12.5x leverage; capped at 1.25x"
      ],
      "numbers": {
        "mode": "kelly",
        "equity_usd": 10000,
        "risk_fraction": 0.25,
        "risk_usd": 250,
        "stop_pct": 2,
        "position_usd": 12500,
        "leverage_used": 1.25,
        "leverage_cap": 1.25,
        "max_leverage": 5,
        "funding_apr_pct": 12,
        "funding_budget_apr_pct": 15,
        "annual_funding_cost_usd": 1500
      },
      "fix_list": [
        "size is capped: loosen maxLeverage or fundingBudgetApr only if you accept the extra drag"
      ],
      "headline": "Position sizing (kelly): 12500 USD at 1.25x on 10000 USD equity (capped)",
      "action": "cap binds at 1.25x - max fundable position is 12500 USD",
      "source_note": "pure deterministic math (Kelly criterion, fixed-fraction and volatility-target sizing); no market data is fetched",
      "context_note": "funding cap = fundingBudgetApr / fundingApr, applied on top of maxLeverage",
      "money_note": "one $0.05 USDC call sizes or blocks a trade before your agent sends it"
    },
  validate(q) {
    const mode = String(q?.mode || "kelly").toLowerCase();
    if (!["kelly", "fixed_fraction", "vol_target"].includes(mode)) return { ok: false, error: "BAD_MODE" };

    const equity = num(q, "equity");
    if (equity.missing) return { ok: false, error: "EQUITY_REQUIRED" };
    if (equity.bad || equity.n <= 0) return { ok: false, error: "EQUITY_INVALID" };

    const stop = num(q, "stopPct");
    if (stop.missing) return { ok: false, error: "STOPPCT_REQUIRED" };
    if (stop.bad || stop.n <= 0 || stop.n >= 100) return { ok: false, error: "STOPPCT_INVALID" };

    const funding = num(q, "fundingApr");
    if (!funding.missing && (funding.bad || funding.n < 0 || funding.n > 500)) return { ok: false, error: "FUNDINGAPR_INVALID" };
    const budget = num(q, "fundingBudgetApr");
    if (!budget.missing && (budget.bad || budget.n <= 0 || budget.n > 100)) return { ok: false, error: "FUNDBUDGET_INVALID" };
    const maxLev = num(q, "maxLeverage");
    if (!maxLev.missing && (maxLev.bad || maxLev.n < 1 || maxLev.n > 100)) return { ok: false, error: "MAXLEVERAGE_INVALID" };

    let modeValue = {};
    if (mode === "kelly") {
      let wr = num(q, "winRate");
      if (wr.missing) return { ok: false, error: "WINRATE_REQUIRED" };
      if (wr.bad) return { ok: false, error: "WINRATE_INVALID" };
      if (wr.n > 1 && wr.n <= 100) wr = { n: wr.n / 100 };
      if (wr.n <= 0 || wr.n >= 1) return { ok: false, error: "WINRATE_INVALID" };
      const pr = num(q, "payoffRatio");
      if (pr.missing) return { ok: false, error: "PAYOFFRATIO_REQUIRED" };
      if (pr.bad || pr.n <= 0) return { ok: false, error: "PAYOFFRATIO_INVALID" };
      modeValue = { winRate: wr.n, payoffRatio: pr.n };
    } else if (mode === "fixed_fraction") {
      const rp = num(q, "riskPct");
      if (rp.missing) return { ok: false, error: "RISKPCT_REQUIRED" };
      if (rp.bad || rp.n <= 0 || rp.n > 100) return { ok: false, error: "RISKPCT_INVALID" };
      modeValue = { riskPct: rp.n };
    } else {
      const tv = num(q, "targetVol");
      if (tv.missing) return { ok: false, error: "TARGETVOL_REQUIRED" };
      if (tv.bad || tv.n <= 0) return { ok: false, error: "TARGETVOL_INVALID" };
      const rv = num(q, "realizedVol");
      if (rv.missing) return { ok: false, error: "REALIZEDVOL_REQUIRED" };
      if (rv.bad || rv.n <= 0) return { ok: false, error: "REALIZEDVOL_INVALID" };
      modeValue = { targetVol: tv.n, realizedVol: rv.n };
    }

    return {
      ok: true,
      value: {
        mode,
        equity: equity.n,
        stopPct: stop.n,
        fundingApr: funding.missing ? 0 : funding.n,
        fundingBudgetApr: budget.missing ? 5 : budget.n,
        maxLeverage: maxLev.missing ? 10 : maxLev.n,
        ...modeValue,
      },
    };
  },
  async run(v) {
    const r = sizePosition(v);
    if (r.verdict === "blocked") {
      return {
        ok: true,
        result: {
          verdict: r.verdict,
          blocked_reason: r.blocked_reason,
          flags: r.flags,
          notes: r.notes,
          numbers: null,
          fix_list: r.blocked_reason === "NO_EDGE"
            ? ["raise the payoff ratio or the win rate until the Kelly fraction turns positive"]
            : ["raise fundingBudgetApr, pick a lower-funding market, or trade unleveraged and accept the drag"],
          headline: `Position sizing (${v.mode}): blocked (${r.blocked_reason})`,
          action: r.blocked_reason === "NO_EDGE"
            ? "no positive expectancy at these win-rate/payoff inputs - do not open this trade"
            : "funding cost alone breaks the budget - the trade is not fundable at your settings",
          source_note: "pure deterministic math (Kelly criterion, fixed-fraction and volatility-target sizing); no market data is fetched",
          context_note: "funding cap = fundingBudgetApr / fundingApr, applied on top of maxLeverage",
          money_note: "one $0.05 USDC call sizes or blocks a trade before your agent sends it",
        },
      };
    }
    const n = r.numbers;
    return {
      ok: true,
      result: {
        verdict: r.verdict,
        flags: r.flags,
        notes: r.notes,
        numbers: n,
        fix_list: r.verdict === "capped"
          ? ["size is capped: loosen maxLeverage or fundingBudgetApr only if you accept the extra drag"]
          : ["no caps hit: size is within your leverage and funding budget"],
        headline: `Position sizing (${v.mode}): ${n.position_usd} USD at ${n.leverage_used}x on ${n.equity_usd} USD equity (${r.verdict})`,
        action: r.verdict === "sized"
          ? `open up to ${n.position_usd} USD notional with the stop ${n.stop_pct}% away; annual funding cost ${n.annual_funding_cost_usd} USD`
          : `cap binds at ${n.leverage_cap}x - max fundable position is ${n.position_usd} USD`,
        source_note: "pure deterministic math (Kelly criterion, fixed-fraction and volatility-target sizing); no market data is fetched",
        context_note: "funding cap = fundingBudgetApr / fundingApr, applied on top of maxLeverage",
        money_note: "one $0.05 USDC call sizes or blocks a trade before your agent sends it",
      },
    };
  },
};
