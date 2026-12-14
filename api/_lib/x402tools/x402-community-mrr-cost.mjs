// x402-community-mrr-cost: before an agent budgeting community ops spins up a
// paid Circle/Patreon-style tier, price it like the payroll line it is - steady
// state MRR from paying members and price, monthly content hours priced at an
// honest wage plus the platform fee, and the refill math that decides if the
// pool even holds steady (join rate vs churn). One call answers "paid tier,
// free community feeding the product, or skip": launch_community /
// free_funnel / skip_community. Pure math, no network.
// $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;
const n = (x, fallback = 0) => {
  const v = Number(x);
  return Number.isFinite(v) ? v : fallback;
};

export function communityVerdict(join_rate_pct, churn_pct, net_usd, buffer_usd) {
  if (join_rate_pct <= churn_pct) return "skip_community";
  if (net_usd >= buffer_usd) return "launch_community";
  return "free_funnel";
}

export function communityMrrCost({ members_target, price_usd_monthly, join_rate_pct_monthly, content_hours_monthly, hourly_wage_usd, platform_cost_monthly_usd, churn_pct_monthly } = {}) {
  const members = Number(members_target);
  const price = Number(price_usd_monthly);
  const join = n(join_rate_pct_monthly);
  const churn = n(churn_pct_monthly);
  const hours = n(content_hours_monthly);
  const wage = n(hourly_wage_usd);
  const platform = n(platform_cost_monthly_usd);

  const steady_state_mrr = r2(members * price);
  const monthly_content_cost = r2(hours * wage);
  const platform_cost = r2(platform);
  const total_monthly_cost = r2(monthly_content_cost + platform_cost);
  const monthly_churned_members = r4((members * churn) / 100);
  const required_new_members_monthly = monthly_churned_members;
  const required_free_audience = join > 0 ? r2((required_new_members_monthly / join) * 100) : 0;
  const cost_per_member = members > 0 ? r2(total_monthly_cost / members) : 0;
  const net_usd = r2(steady_state_mrr - total_monthly_cost);
  const buffer_usd = r2(total_monthly_cost * 0.5);
  const margin_ratio = total_monthly_cost > 0 ? r4(steady_state_mrr / total_monthly_cost) : 0;
  const verdict = communityVerdict(join, churn, net_usd, buffer_usd);

  const costLine = `${total_monthly_cost.toFixed(2)} USD monthly cost (${hours} content hours at ${wage.toFixed(2)}/hour + ${platform.toFixed(2)} platform)`;
  const refillLine = `refill needs ${required_free_audience} free audience at ${join}% join vs ${churn}% churn`;

  const copy = {
    launch_community: {
      money_note: `community mrr cost: steady-state MRR covers content + platform cost ${margin_ratio}x over with a 50% cash buffer and the join rate refills churn - the paid tier pays for its own content team`,
      headline: `launch_community: ${members} paying members at ${price.toFixed(2)} USD/month = ${steady_state_mrr.toFixed(2)} USD MRR vs ${costLine} - net ${net_usd.toFixed(2)} USD, margin ${margin_ratio}x - ${refillLine}`,
      action: "launch the paid tier at the quoted price; revisit when churn spikes or content hours creep past plan, since content payroll is the cost line that quietly doubles",
    },
    free_funnel: {
      money_note: net_usd > 0
        ? "community mrr cost: the paid tier clears cost but under the 50% buffer - too thin a margin for a churn-prone subscription; keep the community free and let it feed product MRR where conversion is already proven"
        : "community mrr cost: paid memberships do not even cover the content + platform bill at steady state - run the community free and let it feed product MRR through the upsell instead",
      headline: `free_funnel: ${members} paying members at ${price.toFixed(2)} USD/month = ${steady_state_mrr.toFixed(2)} USD MRR vs ${costLine} - net ${net_usd.toFixed(2)} USD under the 50% buffer - ${refillLine}`,
      action: net_usd > 0
        ? "keep the community free as top of funnel; raise price or cut content hours until net clears 50% of cost, then flip the paid tier on"
        : "keep the community free and put the paywall on the product instead; re-run only after price, hours or platform cost move enough to flip net positive",
    },
    skip_community: {
      money_note: "community mrr cost: join rate does not beat churn, so the paying pool never holds steady state - fixed content cost on a draining bucket; fix retention or skip the paid tier",
      headline: `skip_community: ${members} paying members at ${price.toFixed(2)} USD/month = ${steady_state_mrr.toFixed(2)} USD MRR vs ${costLine}, but ${join}% join does not refill ${churn}% churn - ${refillLine}`,
      action: "do not launch a paid tier at these rates; get churn under the join rate and re-run before committing to monthly content hours",
    },
  };

  const chosen = copy[verdict];

  return {
    steady_state_mrr,
    monthly_content_cost,
    platform_cost,
    total_monthly_cost,
    monthly_churned_members,
    required_new_members_monthly,
    required_free_audience,
    cost_per_member,
    net_usd,
    buffer_usd,
    margin_ratio,
    verdict,
    money_note: chosen.money_note,
    headline: chosen.headline,
    action: chosen.action,
  };
}

// --- tool object ---

export const communityMrrCostTool = {
  slug: "x402-community-mrr-cost",
  path: "/api/x402/x402-community-mrr-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Community MRR Cost",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-community-mrr-cost prices a paid community before you staff it: steady-state MRR from members and price, monthly content hours at wage plus platform fee, refill math from join rate vs churn. Verdict launch_community / free_funnel / skip_community. Pure math, no network. $0.002 on Base. Params: members_target= (required), price_usd_monthly= (required), join_rate_pct_monthly= (required), churn_pct_monthly= (required), content_hours_monthly=, hourly_wage_usd=, platform_cost_monthly_usd=.",
  params: {
    members_target: { description: "target paying community members at steady state, required, integer >= 1" },
    price_usd_monthly: { description: "membership price per month in USD, required, > 0" },
    join_rate_pct_monthly: { description: "share of the free audience converting to paid per month in %, required, > 0 and <= 100" },
    churn_pct_monthly: { description: "share of paying members leaving per month in %, required, 0..100" },
    content_hours_monthly: { description: "hours of community content/ops per month, default 40" },
    hourly_wage_usd: { description: "fully-loaded hourly cost of the person producing content in USD, default 50" },
    platform_cost_monthly_usd: { description: "Circle/Patreon-style platform fee per month in USD, default 99" },
  },
  required: ["members_target", "price_usd_monthly", "join_rate_pct_monthly", "churn_pct_monthly"],
  exampleQuery: {
    members_target: "300",
    price_usd_monthly: "15",
    join_rate_pct_monthly: "5",
    churn_pct_monthly: "4",
    content_hours_monthly: "40",
    hourly_wage_usd: "50",
    platform_cost_monthly_usd: "99",
  },
  outputSchema: {
    type: "object",
    properties: {
      steady_state_mrr: { type: "number" },
      monthly_content_cost: { type: "number" },
      platform_cost: { type: "number" },
      total_monthly_cost: { type: "number" },
      monthly_churned_members: { type: "number" },
      required_new_members_monthly: { type: "number" },
      required_free_audience: { type: "number" },
      cost_per_member: { type: "number" },
      net_usd: { type: "number" },
      buffer_usd: { type: "number" },
      margin_ratio: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["steady_state_mrr", "monthly_content_cost", "platform_cost", "total_monthly_cost", "monthly_churned_members", "required_new_members_monthly", "required_free_audience", "cost_per_member", "net_usd", "buffer_usd", "margin_ratio", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "steady_state_mrr": 4500,
      "monthly_content_cost": 2000,
      "platform_cost": 99,
      "total_monthly_cost": 2099,
      "monthly_churned_members": 12,
      "required_new_members_monthly": 12,
      "required_free_audience": 240,
      "cost_per_member": 7,
      "net_usd": 2401,
      "buffer_usd": 1049.5,
      "margin_ratio": 2.1439,
      "verdict": "launch_community",
      "money_note": "community mrr cost: steady-state MRR covers content + platform cost 2.1439x over with a 50% cash buffer and the join rate refills churn - the paid tier pays for its own content team",
      "headline": "launch_community: 300 paying members at 15.00 USD/month = 4500.00 USD MRR vs 2099.00 USD monthly cost (40 content hours at 50.00/hour + 99.00 platform) - net 2401.00 USD, margin 2.1439x - refill needs 240 free audience at 5% join vs 4% churn",
      "action": "launch the paid tier at the quoted price; revisit when churn spikes or content hours creep past plan, since content payroll is the cost line that quietly doubles"
    },
  validate(q) {
    if (q?.members_target === undefined || String(q.members_target).trim() === "") return { ok: false, error: "MEMBERS_TARGET_REQUIRED" };
    const members = Number(q.members_target);
    if (!Number.isInteger(members) || members < 1) return { ok: false, error: "MEMBERS_TARGET_INVALID (INTEGER >= 1)" };
    if (q?.price_usd_monthly === undefined || String(q.price_usd_monthly).trim() === "") return { ok: false, error: "PRICE_USD_MONTHLY_REQUIRED" };
    const price = Number(q.price_usd_monthly);
    if (!Number.isFinite(price) || price <= 0) return { ok: false, error: "PRICE_USD_MONTHLY_INVALID (POSITIVE NUMBER)" };
    if (q?.join_rate_pct_monthly === undefined || String(q.join_rate_pct_monthly).trim() === "") return { ok: false, error: "JOIN_RATE_PCT_MONTHLY_REQUIRED" };
    const join = Number(q.join_rate_pct_monthly);
    if (!Number.isFinite(join) || join <= 0 || join > 100) return { ok: false, error: "JOIN_RATE_PCT_MONTHLY_INVALID (NUMBER > 0 AND <= 100)" };
    if (q?.churn_pct_monthly === undefined || String(q.churn_pct_monthly).trim() === "") return { ok: false, error: "CHURN_PCT_MONTHLY_REQUIRED" };
    const churn = Number(q.churn_pct_monthly);
    if (!Number.isFinite(churn) || churn < 0 || churn > 100) return { ok: false, error: "CHURN_PCT_MONTHLY_INVALID (NUMBER 0..100)" };
    const hoursRaw = q.content_hours_monthly;
    if (hoursRaw !== undefined && String(hoursRaw).trim() !== "") {
      const hours = Number(hoursRaw);
      if (!Number.isFinite(hours) || hours < 0) return { ok: false, error: "CONTENT_HOURS_MONTHLY_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const wageRaw = q.hourly_wage_usd;
    if (wageRaw !== undefined && String(wageRaw).trim() !== "") {
      const wage = Number(wageRaw);
      if (!Number.isFinite(wage) || wage < 0) return { ok: false, error: "HOURLY_WAGE_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const platformRaw = q.platform_cost_monthly_usd;
    if (platformRaw !== undefined && String(platformRaw).trim() !== "") {
      const platform = Number(platformRaw);
      if (!Number.isFinite(platform) || platform < 0) return { ok: false, error: "PLATFORM_COST_MONTHLY_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    return { ok: true, value: {
      members_target: members,
      price_usd_monthly: price,
      join_rate_pct_monthly: join,
      churn_pct_monthly: churn,
      content_hours_monthly: hoursRaw === undefined || String(hoursRaw).trim() === "" ? 40 : Number(hoursRaw),
      hourly_wage_usd: wageRaw === undefined || String(wageRaw).trim() === "" ? 50 : Number(wageRaw),
      platform_cost_monthly_usd: platformRaw === undefined || String(platformRaw).trim() === "" ? 99 : Number(platformRaw),
    } };
  },
  async run(v) {
    return communityMrrCost(v);
  },
};

export default communityMrrCostTool;
