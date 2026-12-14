// x402-referral-program-fit: before an agent budgeting growth spend funds a
// referral rewards program, make it earn its keep against the alternative -
// invites from the existing customer base at the referral rate, referred
// customers after conversion, revenue net of rewards, program admin cost and
// the referred-vs-organic churn gap, then true referral CAC vs paid-ads CAC
// and the blended CAC of running both. One call answers "fund the program,
// buy the same customers with ads instead, or drop it": fund_referrals /
// cheaper_ads / drop_program. Pure math, no network.
// $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export function referralVerdict(referred_customers, net_revenue, referral_cac, ads_cac) {
  if (referred_customers <= 0) return "drop_program";
  if (net_revenue <= 0) return "drop_program";
  if (referral_cac < ads_cac) return "fund_referrals";
  return "cheaper_ads";
}

export function referralProgramFit({ customers, referral_rate_pct, reward_cost_usd, referred_conversion_pct, referred_arpu_usd, referred_churn_delta_pct, program_admin_cost_usd, ads_cac_usd } = {}) {
  const base = Number(customers);
  const rateNum = Number(referral_rate_pct);
  const rate = Number.isFinite(rateNum) ? rateNum : 5;
  const reward = Number(reward_cost_usd);
  const conversionNum = Number(referred_conversion_pct);
  const conversion = Number.isFinite(conversionNum) ? conversionNum : 25;
  const arpu = Number(referred_arpu_usd);
  const churnDelta = Number(referred_churn_delta_pct);
  const churnDeltaSafe = Number.isFinite(churnDelta) ? churnDelta : -10;
  const admin = Number(program_admin_cost_usd) || 0;
  const adsCacNum = Number(ads_cac_usd);
  const adsCac = Number.isFinite(adsCacNum) && adsCacNum > 0 ? adsCacNum : 120;

  const invites = r4((base * rate) / 100);
  const referred_customers = r4((invites * conversion) / 100);
  const referred_revenue_gross = r2(referred_customers * arpu);
  // churn delta > 0 = referred customers churn more than organic (a cost);
  // churn delta < 0 = referred customers stick around longer (a credit)
  const churn_penalty = r2((referred_revenue_gross * churnDeltaSafe) / 100);
  const rewards_cost = r2(referred_customers * reward);
  const program_cost = r2(rewards_cost + admin);
  const referred_net_revenue = r2(referred_revenue_gross - churn_penalty - rewards_cost - admin);
  const referral_cac = referred_customers > 0 ? r2(program_cost / referred_customers) : 0;
  const ads_equivalent_cost = r2(referred_customers * adsCac);
  const savings_vs_ads = r2(ads_equivalent_cost - program_cost);
  const blended_cac = referred_customers > 0 ? r2((program_cost + ads_equivalent_cost) / (referred_customers * 2)) : adsCac;
  const verdict = referralVerdict(referred_customers, referred_net_revenue, referral_cac, adsCac);

  const copy = {
    fund_referrals: {
      money_note: "referral program fit: each referred customer is acquired through rewards and admin for less than the paid-ads CAC, and net revenue after rewards, admin and the churn gap stays positive - the rewards earn their keep, fund the program",
      headline: `fund_referrals: ${base.toLocaleString("en-US")} customers generate ${invites} invites and ${referred_customers} referred customers - net revenue ${referred_net_revenue.toFixed(2)} USD after ${rewards_cost.toFixed(2)} USD rewards, ${admin.toFixed(2)} USD admin and ${churn_penalty.toFixed(2)} USD churn effect - referral CAC ${referral_cac.toFixed(2)} USD vs ads CAC ${adsCac.toFixed(2)} USD (blended ${blended_cac.toFixed(2)} USD)`,
      action: "fund the program and track actual redemption against reward_cost_usd; re-run quarterly with real churn deltas, since the retention edge of referred customers is the assumption that decays first",
    },
    cheaper_ads: {
      money_note: "referral program fit: rewards plus admin push the referral CAC at or above the paid-ads CAC - for these unit economics buying the same customers with ads is cheaper, so renegotiate the reward or grow the referral rate before spending here",
      headline: `cheaper_ads: ${base.toLocaleString("en-US")} customers generate ${invites} invites and ${referred_customers} referred customers - net revenue ${referred_net_revenue.toFixed(2)} USD after ${rewards_cost.toFixed(2)} USD rewards, ${admin.toFixed(2)} USD admin and ${churn_penalty.toFixed(2)} USD churn effect - referral CAC ${referral_cac.toFixed(2)} USD vs ads CAC ${adsCac.toFixed(2)} USD (blended ${blended_cac.toFixed(2)} USD)`,
      action: "shift the budget to paid ads at the measured CAC, or cut reward_cost_usd / raise referral_rate_pct until referral CAC lands under it, then re-run",
    },
    drop_program: {
      money_note: referred_customers <= 0
        ? "referral program fit: at this referral rate and conversion the program produces zero referred customers, so there is nothing to fund - fix the top of the funnel or drop the program"
        : "referral program fit: rewards and admin eat more than the referred customers generate after the churn gap - negative net revenue means the program burns cash on every conversion, drop it",
      headline: referred_customers <= 0
        ? `drop_program: ${base.toLocaleString("en-US")} customers at ${rate}% referral rate and ${conversion}% conversion produce 0 referred customers - CAC undefined vs ads CAC ${adsCac.toFixed(2)} USD`
        : `drop_program: ${base.toLocaleString("en-US")} customers generate ${invites} invites and ${referred_customers} referred customers - net revenue ${referred_net_revenue.toFixed(2)} USD after ${rewards_cost.toFixed(2)} USD rewards, ${admin.toFixed(2)} USD admin and ${churn_penalty.toFixed(2)} USD churn effect - the program is cash-negative regardless of CAC`,
      action: referred_customers <= 0
        ? "drop the program or fix the funnel first: raise referral_rate_pct with better prompts/incentives to share, then re-run before committing admin budget"
        : "drop or restructure the program: cut reward_cost_usd to a revenue share, target only high-ARPU referrers, and re-run until referred net revenue turns positive",
    },
  };

  const chosen = copy[verdict];

  return {
    invites,
    referred_customers,
    referred_revenue_gross,
    churn_penalty,
    rewards_cost,
    program_cost,
    referred_net_revenue,
    referral_cac,
    ads_cac: adsCac,
    ads_equivalent_cost,
    savings_vs_ads,
    blended_cac,
    verdict,
    money_note: chosen.money_note,
    headline: chosen.headline,
    action: chosen.action,
  };
}

// --- tool object ---

export const referralProgramFitTool = {
  slug: "x402-referral-program-fit",
  path: "/api/x402/x402-referral-program-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Referral Program Fit",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-referral-program-fit prices referral rewards before funding: invites from the base, referred customers after conversion, revenue net of rewards, admin and churn gap, referral CAC vs paid-ads CAC, blended CAC. Verdict fund_referrals / cheaper_ads / drop_program. Pure math. $0.002 on Base. Params: customers=, reward_cost_usd=, referred_arpu_usd= required; referral_rate_pct=, referred_conversion_pct=, referred_churn_delta_pct=, program_admin_cost_usd=, ads_cac_usd= optional.",
  params: {
    customers: { description: "existing customer base that can refer, required, integer >= 1" },
    reward_cost_usd: { description: "reward paid per converted referred customer in USD, required, > 0" },
    referred_arpu_usd: { description: "revenue per referred customer per period in USD, required, >= 0" },
    referral_rate_pct: { description: "share of customers who make a successful referral in %, default 5" },
    referred_conversion_pct: { description: "referral-invite-to-paying-customer conversion in %, default 25" },
    referred_churn_delta_pct: { description: "referred churn vs organic in % points; negative = referred retain better, default -10" },
    program_admin_cost_usd: { description: "fixed cost to run the program (software, payout ops) in USD per period, default 0" },
    ads_cac_usd: { description: "paid-ads CAC for the same customer in USD, default 120" },
  },
  required: ["customers", "reward_cost_usd", "referred_arpu_usd"],
  exampleQuery: {
    customers: "2000",
    reward_cost_usd: "25",
    referred_arpu_usd: "45",
    referral_rate_pct: "5",
    referred_conversion_pct: "25",
    referred_churn_delta_pct: "-10",
    program_admin_cost_usd: "150",
    ads_cac_usd: "120",
  },
  outputSchema: {
    type: "object",
    properties: {
      invites: { type: "number" },
      referred_customers: { type: "number" },
      referred_revenue_gross: { type: "number" },
      churn_penalty: { type: "number" },
      rewards_cost: { type: "number" },
      program_cost: { type: "number" },
      referred_net_revenue: { type: "number" },
      referral_cac: { type: "number" },
      ads_cac: { type: "number" },
      ads_equivalent_cost: { type: "number" },
      savings_vs_ads: { type: "number" },
      blended_cac: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["invites", "referred_customers", "referred_revenue_gross", "churn_penalty", "rewards_cost", "program_cost", "referred_net_revenue", "referral_cac", "ads_cac", "ads_equivalent_cost", "savings_vs_ads", "blended_cac", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "invites": 100,
      "referred_customers": 25,
      "referred_revenue_gross": 1125,
      "churn_penalty": -112.5,
      "rewards_cost": 625,
      "program_cost": 775,
      "referred_net_revenue": 462.5,
      "referral_cac": 31,
      "ads_cac": 120,
      "ads_equivalent_cost": 3000,
      "savings_vs_ads": 2225,
      "blended_cac": 75.5,
      "verdict": "fund_referrals",
      "money_note": "referral program fit: each referred customer is acquired through rewards and admin for less than the paid-ads CAC, and net revenue after rewards, admin and the churn gap stays positive - the rewards earn their keep, fund the program",
      "headline": "fund_referrals: 2,000 customers generate 100 invites and 25 referred customers - net revenue 462.50 USD after 625.00 USD rewards, 150.00 USD admin and -112.50 USD churn effect - referral CAC 31.00 USD vs ads CAC 120.00 USD (blended 75.50 USD)",
      "action": "fund the program and track actual redemption against reward_cost_usd; re-run quarterly with real churn deltas, since the retention edge of referred customers is the assumption that decays first"
    },
  validate(q) {
    if (q?.customers === undefined || String(q.customers).trim() === "") return { ok: false, error: "CUSTOMERS_REQUIRED" };
    const customers = Number(q.customers);
    if (!Number.isInteger(customers) || customers < 1) return { ok: false, error: "CUSTOMERS_INVALID (INTEGER >= 1)" };
    if (q?.reward_cost_usd === undefined || String(q.reward_cost_usd).trim() === "") return { ok: false, error: "REWARD_COST_USD_REQUIRED" };
    const reward = Number(q.reward_cost_usd);
    if (!Number.isFinite(reward) || reward <= 0) return { ok: false, error: "REWARD_COST_USD_INVALID (POSITIVE NUMBER)" };
    if (q?.referred_arpu_usd === undefined || String(q.referred_arpu_usd).trim() === "") return { ok: false, error: "REFERRED_ARPU_USD_REQUIRED" };
    const arpu = Number(q.referred_arpu_usd);
    if (!Number.isFinite(arpu) || arpu < 0) return { ok: false, error: "REFERRED_ARPU_USD_INVALID (NON-NEGATIVE NUMBER)" };
    const rateRaw = q.referral_rate_pct;
    if (rateRaw !== undefined && String(rateRaw).trim() !== "") {
      const rate = Number(rateRaw);
      if (!Number.isFinite(rate) || rate < 0 || rate > 100) return { ok: false, error: "REFERRAL_RATE_PCT_INVALID (NUMBER 0..100)" };
    }
    const convRaw = q.referred_conversion_pct;
    if (convRaw !== undefined && String(convRaw).trim() !== "") {
      const conv = Number(convRaw);
      if (!Number.isFinite(conv) || conv < 0 || conv > 100) return { ok: false, error: "REFERRED_CONVERSION_PCT_INVALID (NUMBER 0..100)" };
    }
    const churnRaw = q.referred_churn_delta_pct;
    if (churnRaw !== undefined && String(churnRaw).trim() !== "") {
      const churn = Number(churnRaw);
      if (!Number.isFinite(churn) || churn < -100 || churn > 100) return { ok: false, error: "REFERRED_CHURN_DELTA_PCT_INVALID (NUMBER -100..100)" };
    }
    const adminRaw = q.program_admin_cost_usd;
    if (adminRaw !== undefined && String(adminRaw).trim() !== "") {
      const admin = Number(adminRaw);
      if (!Number.isFinite(admin) || admin < 0) return { ok: false, error: "PROGRAM_ADMIN_COST_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const adsRaw = q.ads_cac_usd;
    if (adsRaw !== undefined && String(adsRaw).trim() !== "") {
      const ads = Number(adsRaw);
      if (!Number.isFinite(ads) || ads <= 0) return { ok: false, error: "ADS_CAC_USD_INVALID (POSITIVE NUMBER)" };
    }
    return { ok: true, value: {
      customers,
      reward_cost_usd: reward,
      referred_arpu_usd: arpu,
      referral_rate_pct: rateRaw === undefined || String(rateRaw).trim() === "" ? 5 : Number(rateRaw),
      referred_conversion_pct: convRaw === undefined || String(convRaw).trim() === "" ? 25 : Number(convRaw),
      referred_churn_delta_pct: churnRaw === undefined || String(churnRaw).trim() === "" ? -10 : Number(churnRaw),
      program_admin_cost_usd: adminRaw === undefined || String(adminRaw).trim() === "" ? 0 : Number(adminRaw),
      ads_cac_usd: adsRaw === undefined || String(adsRaw).trim() === "" ? 120 : Number(adsRaw),
    } };
  },
  async run(v) {
    return referralProgramFit(v);
  },
};

export default referralProgramFitTool;
