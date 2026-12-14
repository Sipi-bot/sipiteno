// x402-agent-kyc-cost: Persona/Onfido-per-verification analog for agentic
// economy - what does one verified user really cost? Verifications x price
// plus manual-review hours and failed-check waste, returning fix_funnel /
// automate_reviews / kyc_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function kycCost(v) {
  const api_cost_usd = round2(v.verifications_per_month * v.price_per_verification_usd);
  const manual_hours = round2((v.verifications_per_month * (v.manual_review_pct / 100) * v.review_minutes) / 60);
  const manual_cost_usd = round2(manual_hours * v.reviewer_hourly_usd);
  const total_monthly_usd = round2(api_cost_usd + manual_cost_usd);
  const verified_users = Math.max(1, Math.round(v.verifications_per_month * (v.pass_rate_pct / 100)));
  const per_verified_user_usd = round2(total_monthly_usd / verified_users);
  const failed_waste_usd = round2(api_cost_usd * (1 - v.pass_rate_pct / 100));
  let verdict;
  if (v.pass_rate_pct < 60) verdict = "fix_funnel";
  else if (v.manual_review_pct > 25) verdict = "automate_reviews";
  else verdict = "kyc_healthy";
  const copy = {
    fix_funnel: {
      money_note: "kyc: under sixty percent of users pass verification - failed checks are the biggest line item",
      action: "pre-validate document images client-side so blurry uploads never reach the paid check",
    },
    automate_reviews: {
      money_note: "kyc: a big share of verifications falls to manual review - reviewer time doubles the per-check cost",
      action: "auto-approve the low-risk band and reserve manual review for documents the model flags",
    },
    kyc_healthy: {
      money_note: "kyc: pass rate and manual review share are in a sane band",
      action: "no action needed; re-check when volume doubles",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month, ${per_verified_user_usd.toFixed(2)} per verified user (${failed_waste_usd.toFixed(2)} burned on failed checks)`;
  return {
    api_cost_usd,
    manual_hours,
    manual_cost_usd,
    verified_users,
    per_verified_user_usd,
    failed_waste_usd,
    total_monthly_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const kycCostTool = {
  slug: "x402-agent-kyc-cost",
  path: "/api/x402/x402-agent-kyc-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent KYC Cost",
  tags: ["agent-tools", "compliance", "cost"],
  description:
    "x402-agent-kyc-cost: what does one verified user really cost? Verifications x price plus manual-review hours with failed-check waste, returning cost per verified user and fix_funnel / automate_reviews / kyc_healthy. Params: verifications_per_month= (required), price_per_verification_usd=, pass_rate_pct=, manual_review_pct=, review_minutes=, reviewer_hourly_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    verifications_per_month: { description: "paid verification checks per month, required" },
    price_per_verification_usd: { description: "price per check, default 1.25" },
    pass_rate_pct: { description: "percent of users passing 0-100, default 78" },
    manual_review_pct: { description: "percent sent to manual review 0-100, default 12" },
    review_minutes: { description: "minutes per manual review, default 15" },
    reviewer_hourly_usd: { description: "compliance reviewer hourly rate, default 30" },
  },
  required: ["verifications_per_month"],
  exampleQuery: {
    verifications_per_month: "400",
    price_per_verification_usd: "1.25",
    pass_rate_pct: "78",
    manual_review_pct: "30",
    review_minutes: "15",
    reviewer_hourly_usd: "30",
  },
  outputSchema: { type: "object", properties: { api_cost_usd: { type: "number" }, manual_hours: { type: "number" }, manual_cost_usd: { type: "number" }, verified_users: { type: "number" }, per_verified_user_usd: { type: "number" }, failed_waste_usd: { type: "number" }, total_monthly_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd", "per_verified_user_usd"] },
  outputExample: {
    api_cost_usd: 500,
    manual_hours: 30,
    manual_cost_usd: 900,
    verified_users: 312,
    per_verified_user_usd: 4.49,
    failed_waste_usd: 110,
    total_monthly_usd: 1400,
    verdict: "automate_reviews",
    money_note: "kyc: a big share of verifications falls to manual review - reviewer time doubles the per-check cost",
    headline: "automate_reviews: 1400.00 USD/month, 4.49 per verified user (110.00 burned on failed checks)",
    action: "auto-approve the low-risk band and reserve manual review for documents the model flags",
  },
  validate(q) {
    const verifications_per_month = Number(q?.verifications_per_month);
    if (!Number.isInteger(verifications_per_month) || verifications_per_month < 1) return { ok: false, error: "VERIFICATIONS_PER_MONTH_INVALID (integer >= 1)" };
    const price_per_verification_usd = q.price_per_verification_usd !== undefined && q.price_per_verification_usd !== "" ? Number(q.price_per_verification_usd) : 1.25;
    if (!Number.isFinite(price_per_verification_usd) || price_per_verification_usd <= 0) return { ok: false, error: "PRICE_PER_VERIFICATION_USD_INVALID (positive number)" };
    const pass_rate_pct = q.pass_rate_pct !== undefined && q.pass_rate_pct !== "" ? Number(q.pass_rate_pct) : 78;
    if (!Number.isFinite(pass_rate_pct) || pass_rate_pct < 0 || pass_rate_pct > 100) return { ok: false, error: "PASS_RATE_PCT_INVALID (number 0-100)" };
    const manual_review_pct = q.manual_review_pct !== undefined && q.manual_review_pct !== "" ? Number(q.manual_review_pct) : 12;
    if (!Number.isFinite(manual_review_pct) || manual_review_pct < 0 || manual_review_pct > 100) return { ok: false, error: "MANUAL_REVIEW_PCT_INVALID (number 0-100)" };
    const review_minutes = q.review_minutes !== undefined && q.review_minutes !== "" ? Number(q.review_minutes) : 15;
    if (!Number.isFinite(review_minutes) || review_minutes <= 0) return { ok: false, error: "REVIEW_MINUTES_INVALID (positive number)" };
    const reviewer_hourly_usd = q.reviewer_hourly_usd !== undefined && q.reviewer_hourly_usd !== "" ? Number(q.reviewer_hourly_usd) : 30;
    if (!Number.isFinite(reviewer_hourly_usd) || reviewer_hourly_usd <= 0) return { ok: false, error: "REVIEWER_HOURLY_USD_INVALID (positive number)" };
    return { ok: true, value: { verifications_per_month, price_per_verification_usd, pass_rate_pct, manual_review_pct, review_minutes, reviewer_hourly_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return kycCost(w.value);
  },
};

export default kycCostTool;
