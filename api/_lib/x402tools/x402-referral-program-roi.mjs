// x402-referral-program-roi: before a store budgeting growth pays for ads or a
// ReferralCandy-style subscription, size the double-sided referral loop on real
// numbers. Monthly customers become advocates at a participation rate, each
// advocate sends a fraction of a referred order, and rewards are paid per
// referred order against contribution margin. One call answers "should this
// store launch, sweeten, or skip the program": launch_program / sweeten_reward
// / organic_fine. Pure math, no network. $0.002 USDC on Base. Preview at the
// -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;
const num = (v, d) => (v === undefined || v === null || String(v).trim() === "" ? d : Number(v));

const PAID_CPA_PROXY_USD = 50;

export function referralVerdict(net_monthly, effective_cpa, paid_cpa_proxy_usd = PAID_CPA_PROXY_USD) {
  if (net_monthly > 0 && effective_cpa < paid_cpa_proxy_usd / 2) return "launch_program";
  if (net_monthly > 0) return "sweeten_reward";
  return "organic_fine";
}

export function referralProgramRoi({ customers_per_month, avg_order_value_usd, advocate_participation_pct, referrals_per_advocate, reward_giver_usd, reward_invitee_usd, product_margin_pct } = {}) {
  const customers = Number(customers_per_month);
  const aov = Number(avg_order_value_usd);
  const participation = num(advocate_participation_pct, 10);
  const perAdvocate = num(referrals_per_advocate, 0.6);
  const giver = num(reward_giver_usd, 20);
  const invitee = num(reward_invitee_usd, 15);
  const margin = num(product_margin_pct, 60);

  const advocates = r4((customers * participation) / 100);
  const referred_customers = r2(advocates * perAdvocate);
  const referred_revenue = r2(referred_customers * aov);
  const reward_cost = r2(referred_customers * (giver + invitee));
  const margin_cost = r2(referred_revenue * (1 - margin / 100));
  const net_monthly = r2(referred_revenue - reward_cost - margin_cost);
  const net_per_referral = referred_customers > 0 ? r2(net_monthly / referred_customers) : 0;
  const effective_cpa = referred_customers > 0 ? r2(reward_cost / referred_customers) : 0;
  const verdict = referralVerdict(net_monthly, effective_cpa);

  const copy = {
    launch_program: {
      money_note: "referral program roi: each referred customer costs less than half the paid-CPA proxy and the program is net positive - the reward loop is the cheapest acquisition channel this month, so launch it",
      headline: `launch_program: ${customers}/mo customers yield ${referred_customers} referred orders worth ${referred_revenue.toFixed(2)} USD revenue - reward spend ${reward_cost.toFixed(2)} USD against contribution leaves ${net_monthly.toFixed(2)} USD net monthly at an effective CPA of ${effective_cpa.toFixed(2)} USD`,
      action: "launch the program this month; re-run whenever the reward mix or participation shifts so effective CPA stays under 25 USD (half the 50 USD paid proxy)",
    },
    sweeten_reward: {
      money_note: "referral program roi: the program is net positive but each referred customer costs half the paid-CPA proxy or more - sweeten the invitee reward to lift participation while contribution still covers the spend",
      headline: `sweeten_reward: ${customers}/mo customers yield ${referred_customers} referred orders worth ${referred_revenue.toFixed(2)} USD revenue - reward spend ${reward_cost.toFixed(2)} USD against contribution leaves ${net_monthly.toFixed(2)} USD net monthly at an effective CPA of ${effective_cpa.toFixed(2)} USD`,
      action: "raise the invitee reward or advocate visibility and re-run with the higher participation estimate; keep effective CPA under 25 USD before scaling spend",
    },
    organic_fine: {
      money_note: "referral program roi: rewards eat the contribution margin on referred orders at this mix - organic word of mouth is already free, so skip the paid reward loop this month",
      headline: `organic_fine: ${customers}/mo customers yield ${referred_customers} referred orders worth ${referred_revenue.toFixed(2)} USD revenue - reward spend ${reward_cost.toFixed(2)} USD leaves ${net_monthly.toFixed(2)} USD net monthly, below the paid-acquisition bar`,
      action: "hold off on paid rewards and re-run only if AOV or product margin rises enough that contribution per referral clears the reward cost",
    },
  };

  return {
    advocates,
    referred_customers,
    referred_revenue,
    reward_cost,
    margin_cost,
    net_monthly,
    net_per_referral,
    effective_cpa,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const referralProgramRoiTool = {
  slug: "x402-referral-program-roi",
  path: "/api/x402/x402-referral-program-roi",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Referral Program ROI",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-referral-program-roi sizes a referral program before you fund it: advocates from customers, rewards paid per referral vs margin. Returns referred_customers, referred_revenue, reward_cost, margin_cost, net_monthly, effective_cpa, launch_program / sweeten_reward / organic_fine. Pure math. $0.002 on Base. Params: customers_per_month= (required), avg_order_value_usd= (required), advocate_participation_pct=, referrals_per_advocate=, reward_giver_usd=, reward_invitee_usd=, product_margin_pct=.",
  params: {
    customers_per_month: { description: "orders/customers per month, required, integer >= 1" },
    avg_order_value_usd: { description: "average order value in USD, required, > 0" },
    advocate_participation_pct: { description: "share of customers who advocate, 0-100, default 10" },
    referrals_per_advocate: { description: "referred orders per advocate per month, >= 0, default 0.6" },
    reward_giver_usd: { description: "reward to the advocate per referred order in USD, >= 0, default 20" },
    reward_invitee_usd: { description: "reward to the referred customer in USD, >= 0, default 15" },
    product_margin_pct: { description: "product margin percent, 0-100, default 60" },
  },
  required: ["customers_per_month", "avg_order_value_usd"],
  exampleQuery: {
    customers_per_month: "400",
    avg_order_value_usd: "85",
    advocate_participation_pct: "10",
    referrals_per_advocate: "0.6",
    reward_giver_usd: "20",
    reward_invitee_usd: "15",
    product_margin_pct: "60",
  },
  outputSchema: {
    type: "object",
    properties: {
      advocates: { type: "number" },
      referred_customers: { type: "number" },
      referred_revenue: { type: "number" },
      reward_cost: { type: "number" },
      margin_cost: { type: "number" },
      net_monthly: { type: "number" },
      net_per_referral: { type: "number" },
      effective_cpa: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["advocates", "referred_customers", "referred_revenue", "reward_cost", "margin_cost", "net_monthly", "net_per_referral", "effective_cpa", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "advocates": 40,
      "referred_customers": 24,
      "referred_revenue": 2040,
      "reward_cost": 840,
      "margin_cost": 816,
      "net_monthly": 384,
      "net_per_referral": 16,
      "effective_cpa": 35,
      "verdict": "sweeten_reward",
      "money_note": "referral program roi: the program is net positive but each referred customer costs half the paid-CPA proxy or more - sweeten the invitee reward to lift participation while contribution still covers the spend",
      "headline": "sweeten_reward: 400/mo customers yield 24 referred orders worth 2040.00 USD revenue - reward spend 840.00 USD against contribution leaves 384.00 USD net monthly at an effective CPA of 35.00 USD",
      "action": "raise the invitee reward or advocate visibility and re-run with the higher participation estimate; keep effective CPA under 25 USD before scaling spend"
    },
  validate(q) {
    if (q?.customers_per_month === undefined || String(q.customers_per_month).trim() === "") return { ok: false, error: "CUSTOMERS_PER_MONTH_REQUIRED" };
    const customers = Number(q.customers_per_month);
    if (!Number.isInteger(customers) || customers < 1) return { ok: false, error: "CUSTOMERS_PER_MONTH_INVALID (INTEGER >= 1)" };
    if (q?.avg_order_value_usd === undefined || String(q.avg_order_value_usd).trim() === "") return { ok: false, error: "AVG_ORDER_VALUE_USD_REQUIRED" };
    const aov = Number(q.avg_order_value_usd);
    if (!Number.isFinite(aov) || aov <= 0) return { ok: false, error: "AVG_ORDER_VALUE_USD_INVALID (POSITIVE NUMBER)" };
    const partRaw = q.advocate_participation_pct;
    if (partRaw !== undefined && String(partRaw).trim() !== "") {
      const part = Number(partRaw);
      if (!Number.isFinite(part) || part < 0 || part > 100) return { ok: false, error: "ADVOCATE_PARTICIPATION_PCT_INVALID (0-100)" };
    }
    const perRaw = q.referrals_per_advocate;
    if (perRaw !== undefined && String(perRaw).trim() !== "") {
      const per = Number(perRaw);
      if (!Number.isFinite(per) || per < 0) return { ok: false, error: "REFERRALS_PER_ADVOCATE_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const giverRaw = q.reward_giver_usd;
    if (giverRaw !== undefined && String(giverRaw).trim() !== "") {
      const giver = Number(giverRaw);
      if (!Number.isFinite(giver) || giver < 0) return { ok: false, error: "REWARD_GIVER_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const inviteeRaw = q.reward_invitee_usd;
    if (inviteeRaw !== undefined && String(inviteeRaw).trim() !== "") {
      const invitee = Number(inviteeRaw);
      if (!Number.isFinite(invitee) || invitee < 0) return { ok: false, error: "REWARD_INVITEE_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const marginRaw = q.product_margin_pct;
    if (marginRaw !== undefined && String(marginRaw).trim() !== "") {
      const margin = Number(marginRaw);
      if (!Number.isFinite(margin) || margin < 0 || margin > 100) return { ok: false, error: "PRODUCT_MARGIN_PCT_INVALID (0-100)" };
    }
    return { ok: true, value: {
      customers_per_month: customers,
      avg_order_value_usd: aov,
      advocate_participation_pct: partRaw === undefined || String(partRaw).trim() === "" ? 10 : Number(partRaw),
      referrals_per_advocate: perRaw === undefined || String(perRaw).trim() === "" ? 0.6 : Number(perRaw),
      reward_giver_usd: giverRaw === undefined || String(giverRaw).trim() === "" ? 20 : Number(giverRaw),
      reward_invitee_usd: inviteeRaw === undefined || String(inviteeRaw).trim() === "" ? 15 : Number(inviteeRaw),
      product_margin_pct: marginRaw === undefined || String(marginRaw).trim() === "" ? 60 : Number(marginRaw),
    } };
  },
  async run(v) {
    return referralProgramRoi(v);
  },
};

export default referralProgramRoiTool;
