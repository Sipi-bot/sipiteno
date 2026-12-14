// x402-agent-background-check-cost: Checkr-per-screen analog for agentic
// economy - what does one completed background check really cost? Screens x
// price with rerun waste and ghosting candidates, returning run_screen_late /
// fix_data_entry / screening_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function backgroundCheckCost(v) {
  const screen_cost_usd = round2(v.screens_per_month * v.price_per_screen_usd);
  const rerun_waste_usd = round2(screen_cost_usd * (v.rerun_pct / 100));
  const completed_screens = Math.max(1, Math.round(v.screens_per_month * (1 - v.candidate_drop_pct / 100)));
  const drop_waste_usd = round2(v.screens_per_month * (v.candidate_drop_pct / 100) * v.price_per_screen_usd);
  const per_completed_screen_usd = round2(screen_cost_usd / completed_screens);
  let verdict;
  if (v.candidate_drop_pct >= 25) verdict = "run_screen_late";
  else if (v.rerun_pct >= 15) verdict = "fix_data_entry";
  else verdict = "screening_healthy";
  const copy = {
    run_screen_late: {
      money_note: "background checks: a quarter or more of candidates ghost after the paid screen fires",
      action: "move the check to the offer stage so only committed candidates trigger the fee",
    },
    fix_data_entry: {
      money_note: "background checks: nearly one screen in five is a rerun - bad input data is billed at full price",
      action: "validate candidate SSN and address formats in the form before the paid screen fires",
    },
    screening_healthy: {
      money_note: "background checks: rerun share and candidate drop-off are in a sane band",
      action: "no action needed; re-check when hiring volume changes",
    },
  };
  const headline = `${verdict}: ${screen_cost_usd.toFixed(2)} USD/month across ${completed_screens} completed screens (${per_completed_screen_usd.toFixed(2)} each, ${rerun_waste_usd.toFixed(2)} rerun waste, ${drop_waste_usd.toFixed(2)} on ghosted candidates)`;
  return {
    screen_cost_usd,
    rerun_waste_usd,
    drop_waste_usd,
    completed_screens,
    per_completed_screen_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const backgroundCheckCostTool = {
  slug: "x402-agent-background-check-cost",
  path: "/api/x402/x402-agent-background-check-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Background Check Cost",
  tags: ["agent-tools", "hr", "cost"],
  description:
    "x402-agent-background-check-cost: what does one completed background check really cost? Screens x price with rerun waste and ghosted candidates, returning cost per completed screen and run_screen_late / fix_data_entry / screening_healthy. Params: screens_per_month= (required), price_per_screen_usd=, rerun_pct=, candidate_drop_pct=. Deterministic math, no account, $0.002 on Base.",
  params: {
    screens_per_month: { description: "paid background screens per month, required" },
    price_per_screen_usd: { description: "price per screen, default 55" },
    rerun_pct: { description: "percent of screens needing rerun 0-100, default 8" },
    candidate_drop_pct: { description: "percent of candidates dropping after screen 0-100, default 15" },
  },
  required: ["screens_per_month"],
  exampleQuery: {
    screens_per_month: "60",
    price_per_screen_usd: "55",
    rerun_pct: "18",
    candidate_drop_pct: "15",
  },
  outputSchema: { type: "object", properties: { screen_cost_usd: { type: "number" }, rerun_waste_usd: { type: "number" }, drop_waste_usd: { type: "number" }, completed_screens: { type: "number" }, per_completed_screen_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "screen_cost_usd", "per_completed_screen_usd"] },
  outputExample: {
    screen_cost_usd: 3300,
    rerun_waste_usd: 594,
    drop_waste_usd: 495,
    completed_screens: 51,
    per_completed_screen_usd: 64.71,
    verdict: "fix_data_entry",
    money_note: "background checks: nearly one screen in five is a rerun - bad input data is billed at full price",
    headline: "fix_data_entry: 3300.00 USD/month across 51 completed screens (64.71 each, 594.00 rerun waste, 495.00 on ghosted candidates)",
    action: "validate candidate SSN and address formats in the form before the paid screen fires",
  },
  validate(q) {
    const screens_per_month = Number(q?.screens_per_month);
    if (!Number.isInteger(screens_per_month) || screens_per_month < 1) return { ok: false, error: "SCREENS_PER_MONTH_INVALID (integer >= 1)" };
    const price_per_screen_usd = q.price_per_screen_usd !== undefined && q.price_per_screen_usd !== "" ? Number(q.price_per_screen_usd) : 55;
    if (!Number.isFinite(price_per_screen_usd) || price_per_screen_usd <= 0) return { ok: false, error: "PRICE_PER_SCREEN_USD_INVALID (positive number)" };
    const rerun_pct = q.rerun_pct !== undefined && q.rerun_pct !== "" ? Number(q.rerun_pct) : 8;
    if (!Number.isFinite(rerun_pct) || rerun_pct < 0 || rerun_pct > 100) return { ok: false, error: "RERUN_PCT_INVALID (number 0-100)" };
    const candidate_drop_pct = q.candidate_drop_pct !== undefined && q.candidate_drop_pct !== "" ? Number(q.candidate_drop_pct) : 15;
    if (!Number.isFinite(candidate_drop_pct) || candidate_drop_pct < 0 || candidate_drop_pct > 100) return { ok: false, error: "CANDIDATE_DROP_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { screens_per_month, price_per_screen_usd, rerun_pct, candidate_drop_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return backgroundCheckCost(w.value);
  },
};

export default backgroundCheckCostTool;
