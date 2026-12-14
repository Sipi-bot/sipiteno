// x402-agent-bug-bounty-cost: HackerOne bounty spend analog for agentic
// economy - what does one valid vulnerability report really cost? Paid reports
// x reward with duplicate and NDA waste, returning fix_triage / tier_payouts /
// bounty_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function bugBountyCost(v) {
  const payout_usd = round2(v.reports_per_month * v.avg_reward_usd);
  const dup_waste_usd = round2(v.reports_per_month * (v.dup_pct / 100) * v.avg_reward_usd);
  const valid_reports = Math.max(1, Math.round(v.reports_per_month * (1 - v.dup_pct / 100)));
  const total_monthly_usd = payout_usd;
  const per_valid_report_usd = round2(payout_usd / valid_reports);
  let verdict;
  if (v.dup_pct >= 40) verdict = "fix_triage";
  else if (v.avg_reward_usd > 1000 && v.dup_pct > 15) verdict = "tier_payouts";
  else verdict = "bounty_healthy";
  const copy = {
    fix_triage: {
      money_note: "bug bounty: nearly half the paid reports are duplicates - the same findings are cashed twice",
      action: "publish a detailed known-issues list and gate intake with dedup tooling before payment",
    },
    tier_payouts: {
      money_note: "bug bounty: high average rewards with real duplicate drag - flat tiers pay noise the same as gold",
      action: "split rewards into severity tiers so low-severity noise pays a token, not the top rate",
    },
    bounty_healthy: {
      money_note: "bug bounty: duplicate share and reward mix are in a sane band",
      action: "no action needed; re-check when the program scope changes",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month across ${valid_reports} valid reports (${per_valid_report_usd.toFixed(2)} each, ${dup_waste_usd.toFixed(2)} paid on duplicates)`;
  return {
    payout_usd,
    dup_waste_usd,
    valid_reports,
    per_valid_report_usd,
    total_monthly_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const bugBountyCostTool = {
  slug: "x402-agent-bug-bounty-cost",
  path: "/api/x402/x402-agent-bug-bounty-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Bug Bounty Cost",
  tags: ["agent-tools", "security", "cost"],
  description:
    "x402-agent-bug-bounty-cost: what does one valid vulnerability report really cost? Paid reports x average reward with duplicate-report waste, returning cost per valid report and fix_triage / tier_payouts / bounty_healthy. Params: reports_per_month= (required), avg_reward_usd=, dup_pct=. Deterministic math, no account, $0.002 on Base.",
  params: {
    reports_per_month: { description: "paid bounty reports per month, required" },
    avg_reward_usd: { description: "average reward per report, default 500" },
    dup_pct: { description: "percent of reports that are duplicates 0-100, default 20" },
  },
  required: ["reports_per_month"],
  exampleQuery: { reports_per_month: "30", avg_reward_usd: "500", dup_pct: "45" },
  outputSchema: { type: "object", properties: { payout_usd: { type: "number" }, dup_waste_usd: { type: "number" }, valid_reports: { type: "number" }, per_valid_report_usd: { type: "number" }, total_monthly_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "payout_usd", "per_valid_report_usd"] },
  outputExample: {
    payout_usd: 15000,
    dup_waste_usd: 6750,
    valid_reports: 17,
    per_valid_report_usd: 882.35,
    total_monthly_usd: 15000,
    verdict: "fix_triage",
    money_note: "bug bounty: nearly half the paid reports are duplicates - the same findings are cashed twice",
    headline: "fix_triage: 15000.00 USD/month across 17 valid reports (882.35 each, 6750.00 paid on duplicates)",
    action: "publish a detailed known-issues list and gate intake with dedup tooling before payment",
  },
  validate(q) {
    const reports_per_month = Number(q?.reports_per_month);
    if (!Number.isInteger(reports_per_month) || reports_per_month < 1) return { ok: false, error: "REPORTS_PER_MONTH_INVALID (integer >= 1)" };
    const avg_reward_usd = q.avg_reward_usd !== undefined && q.avg_reward_usd !== "" ? Number(q.avg_reward_usd) : 500;
    if (!Number.isFinite(avg_reward_usd) || avg_reward_usd <= 0) return { ok: false, error: "AVG_REWARD_USD_INVALID (positive number)" };
    const dup_pct = q.dup_pct !== undefined && q.dup_pct !== "" ? Number(q.dup_pct) : 20;
    if (!Number.isFinite(dup_pct) || dup_pct < 0 || dup_pct > 100) return { ok: false, error: "DUP_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { reports_per_month, avg_reward_usd, dup_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return bugBountyCost(w.value);
  },
};

export default bugBountyCostTool;
