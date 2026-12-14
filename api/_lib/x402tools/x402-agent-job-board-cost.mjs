// x402-agent-job-board-cost: Indeed-sponsored-post analog for agentic economy
// - what does one qualified applicant really cost? Posts x price with ghost
// applicants and off-target clicks, returning fix_ad_copy / budget_posts /
// hiring_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function jobBoardCost(v) {
  const post_cost_usd = round2(v.sponsored_posts_per_month * v.price_per_post_usd);
  const total_monthly_usd = post_cost_usd;
  const qualified_applicants = Math.max(1, Math.round(v.applicants_per_month * (v.qualified_pct / 100)));
  const per_qualified_applicant_usd = round2(total_monthly_usd / qualified_applicants);
  const unqualified_waste_usd = round2(total_monthly_usd * (1 - v.qualified_pct / 100));
  let verdict;
  if (v.qualified_pct < 20) verdict = "fix_ad_copy";
  else if (per_qualified_applicant_usd > 200) verdict = "budget_posts";
  else verdict = "hiring_healthy";
  const copy = {
    fix_ad_copy: {
      money_note: "hiring board: under one applicant in five is qualified - the ad is paying for noise",
      action: "tighten the post title and must-have list so unqualified clicks stop before they bill",
    },
    budget_posts: {
      money_note: "hiring board: each qualified applicant costs over two hundred - sponsored slots bid against the whole market",
      action: "cap the daily budget per post and shift spend to the two boards that produce interviews",
    },
    hiring_healthy: {
      money_note: "hiring board: applicant quality and cost per qualified applicant are in a sane band",
      action: "no action needed; re-check when roles change",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month across ${qualified_applicants} qualified applicants (${per_qualified_applicant_usd.toFixed(2)} each, ${unqualified_waste_usd.toFixed(2)} spent on unqualified clicks)`;
  return {
    post_cost_usd,
    qualified_applicants,
    per_qualified_applicant_usd,
    unqualified_waste_usd,
    total_monthly_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const jobBoardCostTool = {
  slug: "x402-agent-job-board-cost",
  path: "/api/x402/x402-agent-job-board-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Job Board Cost",
  tags: ["agent-tools", "hr", "cost"],
  description:
    "x402-agent-job-board-cost: what does one qualified applicant really cost? Sponsored posts x price split by applicant quality, returning cost per qualified applicant and fix_ad_copy / budget_posts / hiring_healthy. Params: sponsored_posts_per_month= (required), applicants_per_month= (required), price_per_post_usd=, qualified_pct=. Deterministic math, no account, $0.002 on Base.",
  params: {
    sponsored_posts_per_month: { description: "sponsored job posts per month, required" },
    applicants_per_month: { description: "total applicants per month, required" },
    price_per_post_usd: { description: "price per sponsored post, default 120" },
    qualified_pct: { description: "percent of applicants meeting requirements 0-100, default 35" },
  },
  required: ["sponsored_posts_per_month", "applicants_per_month"],
  exampleQuery: {
    sponsored_posts_per_month: "5",
    applicants_per_month: "400",
    price_per_post_usd: "120",
    qualified_pct: "12",
  },
  outputSchema: { type: "object", properties: { post_cost_usd: { type: "number" }, qualified_applicants: { type: "number" }, per_qualified_applicant_usd: { type: "number" }, unqualified_waste_usd: { type: "number" }, total_monthly_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd", "per_qualified_applicant_usd"] },
  outputExample: {
    post_cost_usd: 600,
    qualified_applicants: 48,
    per_qualified_applicant_usd: 12.5,
    unqualified_waste_usd: 528,
    total_monthly_usd: 600,
    verdict: "fix_ad_copy",
    money_note: "hiring board: under one applicant in five is qualified - the ad is paying for noise",
    headline: "fix_ad_copy: 600.00 USD/month across 48 qualified applicants (12.50 each, 528.00 spent on unqualified clicks)",
    action: "tighten the post title and must-have list so unqualified clicks stop before they bill",
  },
  validate(q) {
    const sponsored_posts_per_month = Number(q?.sponsored_posts_per_month);
    if (!Number.isInteger(sponsored_posts_per_month) || sponsored_posts_per_month < 1) return { ok: false, error: "SPONSORED_POSTS_PER_MONTH_INVALID (integer >= 1)" };
    const applicants_per_month = Number(q.applicants_per_month);
    if (!Number.isInteger(applicants_per_month) || applicants_per_month < 1) return { ok: false, error: "APPLICANTS_PER_MONTH_INVALID (integer >= 1)" };
    const price_per_post_usd = q.price_per_post_usd !== undefined && q.price_per_post_usd !== "" ? Number(q.price_per_post_usd) : 120;
    if (!Number.isFinite(price_per_post_usd) || price_per_post_usd <= 0) return { ok: false, error: "PRICE_PER_POST_USD_INVALID (positive number)" };
    const qualified_pct = q.qualified_pct !== undefined && q.qualified_pct !== "" ? Number(q.qualified_pct) : 35;
    if (!Number.isFinite(qualified_pct) || qualified_pct < 0 || qualified_pct > 100) return { ok: false, error: "QUALIFIED_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { sponsored_posts_per_month, applicants_per_month, price_per_post_usd, qualified_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return jobBoardCost(w.value);
  },
};

export default jobBoardCostTool;
