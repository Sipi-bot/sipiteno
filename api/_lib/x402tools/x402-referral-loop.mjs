// x402-referral-loop: what a referral program is really worth. Each
// customer invites some people each month and a share accept; that is
// your k-factor. This tool compounds new customers for 6 months, costs
// the rewards, compares them with the margin each referred customer
// brings, and gives a verdict with the max reward you can afford.
// Offline arithmetic. Send customers_count=,
// invites_per_customer_monthly=, accept_pct=, reward_usd=,
// margin_per_customer_usd=. $0.002 USDC on Base. Preview at
// /api/x402/x402-referral-loop-preview.

const r2 = (x) => Math.round(x * 100) / 100;

export const referralLoopTool = {
  slug: "x402-referral-loop",
  path: "/api/x402/x402-referral-loop",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Referral Loop",
  tags: ["growth", "referrals", "saas"],
  description:
    "x402 referral loop calculator: What a referral program is really worth: k-factor from invites and accept rate, new customers compounded over 6 months, reward cost versus the margin each referred customer brings, and a verdict with the max reward you can afford. Offline arithmetic. Send customers_count=, invites_per_customer_monthly=, accept_pct=, reward_usd=, margin_per_customer_usd=. $0.002 USDC on Base. Preview at /api/x402/x402-referral-loop-preview.",
  params: {
    customers_count: { description: "customers who can refer today" },
    invites_per_customer_monthly: { description: "referral invites each customer sends per month" },
    accept_pct: { description: "share of invites that turn into customers, percent" },
    reward_usd: { description: "reward you pay per successful referral, USD" },
    margin_per_customer_usd: { description: "contribution margin one referred customer brings, USD" },
  },
  required: ["customers_count", "invites_per_customer_monthly", "accept_pct", "reward_usd", "margin_per_customer_usd"],
  exampleQuery: { customers_count: "100", invites_per_customer_monthly: "0.5", accept_pct: "20", reward_usd: "25", margin_per_customer_usd: "75" },
  outputSchema: { type: "object", properties: { k_factor: { type: "number" }, "new_customers_6mo": { "type": "number" }, "reward_cost_usd": { "type": "number" }, "margin_delivered_usd": { "type": "number" }, "net_usd": { "type": "number" }, "reward_to_margin_roi": { "type": "number" }, "max_reward_usd": { "type": "number" }, "money_note": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "k_factor": 0.1,
      "new_customers_6mo": 77.16,
      "reward_cost_usd": 1929,
      "margin_delivered_usd": 5787,
      "net_usd": 3858,
      "reward_to_margin_roi": 3,
      "max_reward_usd": 30,
      "money_note": "k-factor 0.1: 77.16 new customers in 6 months, $1929 in rewards vs $5787 delivered, net $3858, max safe reward $30",
      "action": "the loop pays: a k-factor of 0.1 compounds 77.16 new customers in 6 months for $1929 in rewards against $5787 in margin, netting $3858; your reward is safe, you could pay up to $30 and still keep margin"
    },
  validate(q) {
    for (const k of ["customers_count", "invites_per_customer_monthly", "accept_pct", "reward_usd", "margin_per_customer_usd"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
    }
    const cust = Number(q.customers_count);
    const invites = Number(q.invites_per_customer_monthly);
    const accept = Number(q.accept_pct);
    const reward = Number(q.reward_usd);
    const margin = Number(q.margin_per_customer_usd);
    if (!Number.isFinite(cust) || cust <= 0) return { ok: false, error: "customers_count_invalid" };
    if (!Number.isFinite(invites) || invites < 0) return { ok: false, error: "invites_per_customer_monthly_invalid" };
    if (!Number.isFinite(accept) || accept < 0 || accept > 100) return { ok: false, error: "accept_pct_must_be_0_to_100" };
    if (!Number.isFinite(reward) || reward < 0) return { ok: false, error: "reward_usd_invalid" };
    if (!Number.isFinite(margin) || margin <= 0) return { ok: false, error: "margin_per_customer_usd_invalid" };
    return { ok: true, value: { cust, invites, accept, reward, margin } };
  },
  async run(v) {
    const k = r2(v.invites * v.accept / 100);
    const months = 6;
    const newCustomers = r2(v.cust * (Math.pow(1 + k, months) - 1));
    const rewardCost = r2(newCustomers * v.reward);
    const valueDelivered = r2(newCustomers * v.margin);
    const net = r2(valueDelivered - rewardCost);
    const maxReward = r2(v.margin * 0.4);
    const roi = rewardCost > 0 ? r2(valueDelivered / rewardCost) : null;
    let action;
    if (k === 0) {
      action = `no loop yet: with these numbers referrals add zero customers; the lever is invite volume, ask every new customer for one referral while they are happiest, right after a win`;
    } else if (net > 0 && v.reward <= maxReward) {
      action = `the loop pays: a k-factor of ${k} compounds ${r2(newCustomers)} new customers in 6 months for $${rewardCost} in rewards against $${valueDelivered} in margin, netting $${net}; your reward is safe, you could pay up to $${maxReward} and still keep margin`;
    } else if (net > 0) {
      action = `it works but the reward is fat: referrals bring $${valueDelivered} against $${rewardCost} paid out, net $${net}; cap the reward at $${maxReward} (40% of margin) and give the rest as credit, which costs you less cash`;
    } else {
      action = `the reward eats the loop: $${rewardCost} paid out against $${valueDelivered} delivered; cut the reward to $${maxReward} or pay in product credit, and push invite volume instead of reward size`;
    }
    return { ok: true, result: {
      k_factor: k,
      new_customers_6mo: newCustomers,
      reward_cost_usd: rewardCost,
      margin_delivered_usd: valueDelivered,
      net_usd: net,
      reward_to_margin_roi: roi,
      max_reward_usd: maxReward,
      money_note: `k-factor ${k}: ${r2(newCustomers)} new customers in 6 months, $${rewardCost} in rewards vs $${valueDelivered} delivered, net $${net}, max safe reward $${maxReward}`,
      action,
    } };
  },
};
