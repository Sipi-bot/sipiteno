// x402-agent-lms-cost: Teachable/Kajabi subscription analog for agentic
// economy - what does the course platform cost per student who actually logs
// in? Flat plan split by enrollment activity, returning rotate_catalog /
// upsell_tiers / lms_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function lmsCost(v) {
  const active_share_pct = Math.round((v.active_learners / v.enrolled_students) * 100);
  const dead_learners = v.enrolled_students - v.active_learners;
  const cost_per_active_usd = round2(v.plan_monthly_usd / v.active_learners);
  let verdict;
  if (active_share_pct < 20) verdict = "rotate_catalog";
  else if (cost_per_active_usd > 10) verdict = "upsell_tiers";
  else verdict = "lms_healthy";
  const copy = {
    rotate_catalog: {
      money_note: "lms: most enrolled students never sign in - the catalog pays for ghosts",
      action: "retire courses with zero logins in 90 days and re-market the three with the best completion rates",
    },
    upsell_tiers: {
      money_note: "lms: the flat plan concentrates on few active learners - a tiered plan would track real usage",
      action: "move to a tier with per-active-learner pricing before the next renewal",
    },
    lms_healthy: {
      money_note: "lms: enrollment activity and plan fit are in a sane band",
      action: "no action needed; re-check after the next course launch",
    },
  };
  const headline = `${verdict}: ${v.plan_monthly_usd.toFixed(2)} USD/month covers ${v.enrolled_students} enrolled students (${v.active_learners} active, ${dead_learners} dormant, ${cost_per_active_usd.toFixed(2)} per active learner)`;
  return {
    plan_monthly_usd: v.plan_monthly_usd,
    active_learners: v.active_learners,
    dead_learners,
    active_share_pct,
    cost_per_active_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const lmsCostTool = {
  slug: "x402-agent-lms-cost",
  path: "/api/x402/x402-agent-lms-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent LMS Cost",
  tags: ["agent-tools", "education", "cost"],
  description:
    "x402-agent-lms-cost: what does the course platform cost per student who actually logs in? Flat plan split by enrollment activity, returning cost per active learner and rotate_catalog / upsell_tiers / lms_healthy. Params: enrolled_students= (required), active_learners= (required), plan_monthly_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    enrolled_students: { description: "students enrolled on the platform, required" },
    active_learners: { description: "students active in the last 30 days, required" },
    plan_monthly_usd: { description: "flat monthly plan price, default 99" },
  },
  required: ["enrolled_students", "active_learners"],
  exampleQuery: { enrolled_students: "500", active_learners: "80", plan_monthly_usd: "99" },
  outputSchema: { type: "object", properties: { plan_monthly_usd: { type: "number" }, active_learners: { type: "number" }, dead_learners: { type: "number" }, active_share_pct: { type: "number" }, cost_per_active_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "active_share_pct", "cost_per_active_usd"] },
  outputExample: {
    plan_monthly_usd: 99,
    active_learners: 80,
    dead_learners: 420,
    active_share_pct: 16,
    cost_per_active_usd: 1.24,
    verdict: "rotate_catalog",
    money_note: "lms: most enrolled students never sign in - the catalog pays for ghosts",
    headline: "rotate_catalog: 99.00 USD/month covers 500 enrolled students (80 active, 420 dormant, 1.24 per active learner)",
    action: "retire courses with zero logins in 90 days and re-market the three with the best completion rates",
  },
  validate(q) {
    const enrolled_students = Number(q?.enrolled_students);
    if (!Number.isInteger(enrolled_students) || enrolled_students < 1) return { ok: false, error: "ENROLLED_STUDENTS_INVALID (integer >= 1)" };
    const active_learners = Number(q.active_learners);
    if (!Number.isInteger(active_learners) || active_learners < 1 || active_learners > enrolled_students) return { ok: false, error: "ACTIVE_LEARNERS_INVALID (integer 1..enrolled_students)" };
    const plan_monthly_usd = q.plan_monthly_usd !== undefined && q.plan_monthly_usd !== "" ? Number(q.plan_monthly_usd) : 99;
    if (!Number.isFinite(plan_monthly_usd) || plan_monthly_usd <= 0) return { ok: false, error: "PLAN_MONTHLY_USD_INVALID (positive number)" };
    return { ok: true, value: { enrolled_students, active_learners, plan_monthly_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return lmsCost(w.value);
  },
};

export default lmsCostTool;
