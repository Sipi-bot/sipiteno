// x402-loyalty-points-liability: before a finance team books a loyalty points
// program (Smile.io-style) or answers "what is this points balance worth",
// price the liability: active members x average points x point value, split by
// the redemption rate into expected redemption vs breakage. Low redemption
// means a dead program; high redemption means points behave like cash and the
// liability is a cash-flow risk. Pure math, no network. $0.002 USDC on Base.
// Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export function loyaltyVerdict(redemption_rate_pct) {
  if (redemption_rate_pct < 10) return "dead_program";
  if (redemption_rate_pct > 70) return "points_creep";
  return "healthy_breakage";
}

export function loyaltyPointsLiability({ active_members, avg_points_per_member, point_value_usd, redemption_rate_pct, program_cost_monthly_usd, revenue_monthly_usd } = {}) {
  const members = Number(active_members);
  const points = Number(avg_points_per_member);
  const value = Number(point_value_usd);
  const redemption = Number(redemption_rate_pct) || 45;
  const revenue = Number(revenue_monthly_usd) || 0;

  const total_liability_usd = r2(members * points * value);
  const expected_redemption_usd = r2((total_liability_usd * redemption) / 100);
  const breakage_usd = r2(total_liability_usd - expected_redemption_usd);
  const breakage_pct = r4(100 - redemption);
  const liability_pct_of_revenue = revenue > 0 ? r2((total_liability_usd / revenue) * 100) : null;
  const verdict = loyaltyVerdict(redemption);

  const copy = {
    points_creep: {
      money_note: "loyalty points liability: over 70% of issued points are expected to be redeemed - points behave like deferred cash, so the full liability is near-term cash-flow risk",
      headline: `points_creep: ${members} members hold ${total_liability_usd.toFixed(2)} USD in points - ${expected_redemption_usd.toFixed(2)} USD expected redeemed, only ${breakage_usd.toFixed(2)} USD breakage (${breakage_pct.toFixed(2)}% of liability)`,
      action: "taper earn rates or add redemption caps now; re-run when the redemption rate drops back toward 70% or the points balance stops growing month over month",
    },
    healthy_breakage: {
      money_note: "loyalty points liability: redemption sits in the 10-70% healthy zone - breakage funds the program while points still drive behavior, so book the liability and let breakage do its job",
      headline: `healthy_breakage: ${members} members hold ${total_liability_usd.toFixed(2)} USD in points - ${expected_redemption_usd.toFixed(2)} USD expected redeemed, ${breakage_usd.toFixed(2)} USD breakage (${breakage_pct.toFixed(2)}% of liability)`,
      action: "keep earn and burn rates as they are; re-run when the redemption rate moves 10 points, member count shifts 20%, or point_value_usd changes",
    },
    dead_program: {
      money_note: "loyalty points liability: under 10% of points are ever redeemed - the program is dead weight on the balance sheet and drives no member behavior, so the liability is mostly accounting optics",
      headline: `dead_program: ${members} members hold ${total_liability_usd.toFixed(2)} USD in points - only ${expected_redemption_usd.toFixed(2)} USD expected redeemed, ${breakage_usd.toFixed(2)} USD breakage (${breakage_pct.toFixed(2)}% of liability)`,
      action: "re-launch earn prompts or expire stale points; re-run after any redemption campaign to see if the rate climbs back above 10%",
    },
  };

  return {
    total_liability_usd,
    expected_redemption_usd,
    breakage_usd,
    breakage_pct,
    liability_pct_of_revenue,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const loyaltyPointsLiabilityTool = {
  slug: "x402-loyalty-points-liability",
  path: "/api/x402/x402-loyalty-points-liability",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Loyalty Points Liability",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-loyalty-points-liability prices a loyalty points program's liability: members x avg points x point value, split by redemption rate into expected redemption vs breakage. Smile.io-style valuation; flags points creep. Returns total_liability_usd, expected_redemption_usd, breakage_usd, breakage_pct, liability_pct_of_revenue, verdict points_creep / healthy_breakage / dead_program. Pure math, $0.002 on Base. Params: active_members=, avg_points_per_member=, point_value_usd=, redemption_rate_pct=.",
  params: {
    active_members: { description: "active loyalty program members, required, integer >= 1" },
    avg_points_per_member: { description: "average outstanding points per member, required, > 0" },
    point_value_usd: { description: "cash value of one point in USD, required, > 0" },
    redemption_rate_pct: { description: "expected share of points ever redeemed, default 45" },
    program_cost_monthly_usd: { description: "monthly program operating cost in USD, default 0" },
    revenue_monthly_usd: { description: "monthly revenue in USD, default 0" },
  },
  required: ["active_members", "avg_points_per_member", "point_value_usd"],
  exampleQuery: {
    active_members: "5000",
    avg_points_per_member: "850",
    point_value_usd: "0.01",
    redemption_rate_pct: "45",
    program_cost_monthly_usd: "0",
    revenue_monthly_usd: "0",
  },
  outputSchema: {
    type: "object",
    properties: {
      total_liability_usd: { type: ["number", "null"] },
      expected_redemption_usd: { type: "number" },
      breakage_usd: { type: "number" },
      breakage_pct: { type: "number" },
      liability_pct_of_revenue: { type: ["number", "null"] },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["total_liability_usd", "expected_redemption_usd", "breakage_usd", "breakage_pct", "liability_pct_of_revenue", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "total_liability_usd": 42500,
      "expected_redemption_usd": 19125,
      "breakage_usd": 23375,
      "breakage_pct": 55,
      "liability_pct_of_revenue": null,
      "verdict": "healthy_breakage",
      "money_note": "loyalty points liability: redemption sits in the 10-70% healthy zone - breakage funds the program while points still drive behavior, so book the liability and let breakage do its job",
      "headline": "healthy_breakage: 5000 members hold 42500.00 USD in points - 19125.00 USD expected redeemed, 23375.00 USD breakage (55.00% of liability)",
      "action": "keep earn and burn rates as they are; re-run when the redemption rate moves 10 points, member count shifts 20%, or point_value_usd changes"
    },
  validate(q) {
    if (q?.active_members === undefined || String(q.active_members).trim() === "") return { ok: false, error: "ACTIVE_MEMBERS_REQUIRED" };
    const members = Number(q.active_members);
    if (!Number.isInteger(members) || members < 1) return { ok: false, error: "ACTIVE_MEMBERS_INVALID (INTEGER >= 1)" };
    if (q?.avg_points_per_member === undefined || String(q.avg_points_per_member).trim() === "") return { ok: false, error: "AVG_POINTS_PER_MEMBER_REQUIRED" };
    const points = Number(q.avg_points_per_member);
    if (!Number.isFinite(points) || points <= 0) return { ok: false, error: "AVG_POINTS_PER_MEMBER_INVALID (POSITIVE NUMBER)" };
    if (q?.point_value_usd === undefined || String(q.point_value_usd).trim() === "") return { ok: false, error: "POINT_VALUE_USD_REQUIRED" };
    const value = Number(q.point_value_usd);
    if (!Number.isFinite(value) || value <= 0) return { ok: false, error: "POINT_VALUE_USD_INVALID (POSITIVE NUMBER)" };
    const redemptionRaw = q.redemption_rate_pct;
    let redemption = 45;
    if (redemptionRaw !== undefined && String(redemptionRaw).trim() !== "") {
      redemption = Number(redemptionRaw);
      if (!Number.isFinite(redemption) || redemption <= 0 || redemption >= 100) return { ok: false, error: "REDEMPTION_RATE_PCT_INVALID (NUMBER > 0 AND < 100)" };
    }
    const costRaw = q.program_cost_monthly_usd;
    if (costRaw !== undefined && String(costRaw).trim() !== "") {
      const cost = Number(costRaw);
      if (!Number.isFinite(cost) || cost < 0) return { ok: false, error: "PROGRAM_COST_MONTHLY_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const revenueRaw = q.revenue_monthly_usd;
    if (revenueRaw !== undefined && String(revenueRaw).trim() !== "") {
      const revenue = Number(revenueRaw);
      if (!Number.isFinite(revenue) || revenue < 0) return { ok: false, error: "REVENUE_MONTHLY_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    return { ok: true, value: {
      active_members: members,
      avg_points_per_member: points,
      point_value_usd: value,
      redemption_rate_pct: redemption,
      program_cost_monthly_usd: costRaw === undefined || String(costRaw).trim() === "" ? 0 : Number(costRaw),
      revenue_monthly_usd: revenueRaw === undefined || String(revenueRaw).trim() === "" ? 0 : Number(revenueRaw),
    } };
  },
  async run(v) {
    return loyaltyPointsLiability(v);
  },
};

export default loyaltyPointsLiabilityTool;
