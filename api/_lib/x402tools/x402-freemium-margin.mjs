// x402-freemium-margin: before a micro-SaaS founder keeps expanding the free
// tier (or panics and kills it), price what the free tier actually costs every
// month against the MRR it converts. Infra per free user plus support hours
// per 1000 free users sets the burn; paid users x price sets the payload. One
// call answers "which side of the line is this product on": freemium_pays /
// cap_features / cut_free_tier. Pure math, no network. $0.002 USDC on Base.
// Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

// free_ratio in 2x-20x OR cost share in 10%-25% -> cap; free > 20x AND share
// > 25% -> cut; otherwise the funnel funds the free tier.
export function freemiumVerdict(free_ratio, cost_share_pct) {
  if (free_ratio > 20 && cost_share_pct > 25) return "cut_free_tier";
  if ((free_ratio >= 2 && free_ratio <= 20) || (cost_share_pct >= 10 && cost_share_pct <= 25)) return "cap_features";
  return "freemium_pays";
}

export function freemiumMargin({
  free_users,
  paid_users,
  infra_cost_per_free_user_usd,
  support_hours_per_1000_free,
  ops_hourly_usd,
  conversion_rate_pct,
  paid_price_usd,
} = {}) {
  const free = Number(free_users);
  const paid = Number(paid_users);
  const infraPerFree = Number(infra_cost_per_free_user_usd) || 0.4;
  const supportHours = Number(support_hours_per_1000_free) || 6;
  const hourly = Number(ops_hourly_usd) || 35;
  const conv = Number(conversion_rate_pct) || 4;
  const price = Number(paid_price_usd) || 15;

  const infra_monthly_usd = r2(free * infraPerFree);
  const support_hours = r2((free / 1000) * supportHours);
  const support_monthly_usd = r2(support_hours * hourly);
  const free_tier_cost = r2(infra_monthly_usd + support_monthly_usd);
  const paid_mrr = r2(paid * price);

  const converters = (free * conv) / 100;
  const cac_proxy = converters > 0 ? r4(free_tier_cost / converters) : -1;
  const has_paid = paid > 0;
  const free_ratio = has_paid ? r4(free / paid) : -1;
  const cost_share_pct = paid_mrr > 0 ? r4((free_tier_cost / paid_mrr) * 100) : -1;

  // zero-paid guard: no MRR means the free tier is pure burn -> cut, no NaN
  const ratioRaw = has_paid ? free / paid : Infinity;
  const shareRaw = paid_mrr > 0 ? (free_tier_cost / paid_mrr) * 100 : Infinity;
  const verdict = has_paid ? freemiumVerdict(ratioRaw, shareRaw) : "cut_free_tier";

  const ratioLabel = has_paid ? `${free_ratio.toFixed(2)}x` : "no paid users yet";
  const shareLabel = has_paid ? `${cost_share_pct.toFixed(2)}%` : "n/a";

  const copy = {
    cut_free_tier: {
      money_note: "freemium margin: the free tier is a subsidy machine - more than 20 free users per payer and over a quarter of MRR burns on non-converting users, so shrink the burn before it eats the business",
      headline: has_paid
        ? `cut_free_tier: ${free} free users cost ${free_tier_cost.toFixed(2)} USD/mo against ${paid_mrr.toFixed(2)} USD MRR from ${paid} paid (ratio ${ratioLabel}, cost share ${shareLabel})`
        : `cut_free_tier: ${free} free users cost ${free_tier_cost.toFixed(2)} USD/mo with no paid users yet - the free tier is pure burn until conversion starts`,
      action: "cut the free tier: throttle limits, gate the heaviest features behind paid, or kill free entirely - re-run with a lower infra_cost_per_free_user_usd after trimming",
    },
    cap_features: {
      money_note: "freemium margin: the free tier is survivable but not cheap - user ratio sits in the 2x-20x band or cost share in the 10-25% band, so fence the free tier instead of killing it",
      headline: `cap_features: ${free} free users cost ${free_tier_cost.toFixed(2)} USD/mo against ${paid_mrr.toFixed(2)} USD MRR from ${paid} paid (ratio ${ratioLabel}, cost share ${shareLabel})`,
      action: "cap the free tier: tighten feature limits and storage so free stays cheap without killing the funnel - re-run after each cap to watch cost share against the 25% line",
    },
    freemium_pays: {
      money_note: "freemium margin: the free tier pays for itself - fewer than 2 free users per payer or under a tenth of MRR funds the funnel, so leave conversion to do the work",
      headline: `freemium_pays: ${free} free users cost ${free_tier_cost.toFixed(2)} USD/mo against ${paid_mrr.toFixed(2)} USD MRR from ${paid} paid (ratio ${ratioLabel}, cost share ${shareLabel})`,
      action: "leave the free tier alone and keep optimizing conversion; re-run monthly as free volume grows to catch cost share drifting past 10%",
    },
  };

  return {
    infra_monthly_usd,
    support_hours,
    support_monthly_usd,
    free_tier_cost,
    paid_mrr,
    cac_proxy,
    free_ratio,
    cost_share_pct,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const freemiumMarginTool = {
  slug: "x402-freemium-margin",
  path: "/api/x402/x402-freemium-margin",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Freemium Margin",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-freemium-margin prices a micro-SaaS free tier against its conversion: infra + support set the burn, paid users x price set MRR. Use when deciding if freemium survives or gets cut. Returns free_tier_cost, paid_mrr, cac_proxy, free_ratio, freemium_pays / cap_features / cut_free_tier. Pure math, no network. $0.002 on Base. Params: free_users= (required), paid_users= (required), infra_cost_per_free_user_usd=, support_hours_per_1000_free=, ops_hourly_usd=, conversion_rate_pct=, paid_price_usd=.",
  params: {
    free_users: { description: "free-tier users this month, required, integer >= 1" },
    paid_users: { description: "converting paid users this month, required, integer >= 0" },
    infra_cost_per_free_user_usd: { description: "monthly infra cost per free user in USD, default 0.4" },
    support_hours_per_1000_free: { description: "support hours per 1000 free users per month, default 6" },
    ops_hourly_usd: { description: "support/operator hourly rate in USD, default 35" },
    conversion_rate_pct: { description: "free-to-paid conversion rate in percent, default 4" },
    paid_price_usd: { description: "monthly price per paid user in USD, default 15" },
  },
  required: ["free_users", "paid_users"],
  exampleQuery: {
    free_users: "8000",
    paid_users: "320",
    infra_cost_per_free_user_usd: "0.1",
    support_hours_per_1000_free: "1",
    ops_hourly_usd: "35",
    conversion_rate_pct: "4",
    paid_price_usd: "15",
  },
  outputSchema: {
    type: "object",
    properties: {
      infra_monthly_usd: { type: "number" },
      support_hours: { type: "number" },
      support_monthly_usd: { type: "number" },
      free_tier_cost: { type: "number" },
      paid_mrr: { type: "number" },
      cac_proxy: { type: "number" },
      free_ratio: { type: "number" },
      cost_share_pct: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["infra_monthly_usd", "support_hours", "support_monthly_usd", "free_tier_cost", "paid_mrr", "cac_proxy", "free_ratio", "cost_share_pct", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "infra_monthly_usd": 800,
      "support_hours": 8,
      "support_monthly_usd": 280,
      "free_tier_cost": 1080,
      "paid_mrr": 4800,
      "cac_proxy": 3.375,
      "free_ratio": 25,
      "cost_share_pct": 22.5,
      "verdict": "cap_features",
      "money_note": "freemium margin: the free tier is survivable but not cheap - user ratio sits in the 2x-20x band or cost share in the 10-25% band, so fence the free tier instead of killing it",
      "headline": "cap_features: 8000 free users cost 1080.00 USD/mo against 4800.00 USD MRR from 320 paid (ratio 25.00x, cost share 22.50%)",
      "action": "cap the free tier: tighten feature limits and storage so free stays cheap without killing the funnel - re-run after each cap to watch cost share against the 25% line"
    },
  validate(q) {
    if (q?.free_users === undefined || String(q.free_users).trim() === "") return { ok: false, error: "FREE_USERS_REQUIRED" };
    const free = Number(q.free_users);
    if (!Number.isInteger(free) || free < 1) return { ok: false, error: "FREE_USERS_INVALID (INTEGER >= 1)" };
    if (q?.paid_users === undefined || String(q.paid_users).trim() === "") return { ok: false, error: "PAID_USERS_REQUIRED" };
    const paid = Number(q.paid_users);
    if (!Number.isInteger(paid) || paid < 0) return { ok: false, error: "PAID_USERS_INVALID (INTEGER >= 0)" };
    const infraRaw = q.infra_cost_per_free_user_usd;
    if (infraRaw !== undefined && String(infraRaw).trim() !== "") {
      const infra = Number(infraRaw);
      if (!Number.isFinite(infra) || infra < 0) return { ok: false, error: "INFRA_COST_PER_FREE_USER_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const hoursRaw = q.support_hours_per_1000_free;
    if (hoursRaw !== undefined && String(hoursRaw).trim() !== "") {
      const hours = Number(hoursRaw);
      if (!Number.isFinite(hours) || hours < 0) return { ok: false, error: "SUPPORT_HOURS_PER_1000_FREE_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const hourlyRaw = q.ops_hourly_usd;
    if (hourlyRaw !== undefined && String(hourlyRaw).trim() !== "") {
      const hourly = Number(hourlyRaw);
      if (!Number.isFinite(hourly) || hourly <= 0) return { ok: false, error: "OPS_HOURLY_USD_INVALID (POSITIVE NUMBER)" };
    }
    const convRaw = q.conversion_rate_pct;
    if (convRaw !== undefined && String(convRaw).trim() !== "") {
      const conv = Number(convRaw);
      if (!Number.isFinite(conv) || conv <= 0 || conv > 100) return { ok: false, error: "CONVERSION_RATE_PCT_INVALID (NUMBER IN (0, 100])" };
    }
    const priceRaw = q.paid_price_usd;
    if (priceRaw !== undefined && String(priceRaw).trim() !== "") {
      const price = Number(priceRaw);
      if (!Number.isFinite(price) || price <= 0) return { ok: false, error: "PAID_PRICE_USD_INVALID (POSITIVE NUMBER)" };
    }
    return { ok: true, value: {
      free_users: free,
      paid_users: paid,
      infra_cost_per_free_user_usd: infraRaw === undefined || String(infraRaw).trim() === "" ? 0.4 : Number(infraRaw),
      support_hours_per_1000_free: hoursRaw === undefined || String(hoursRaw).trim() === "" ? 6 : Number(hoursRaw),
      ops_hourly_usd: hourlyRaw === undefined || String(hourlyRaw).trim() === "" ? 35 : Number(hourlyRaw),
      conversion_rate_pct: convRaw === undefined || String(convRaw).trim() === "" ? 4 : Number(convRaw),
      paid_price_usd: priceRaw === undefined || String(priceRaw).trim() === "" ? 15 : Number(priceRaw),
    } };
  },
  async run(v) {
    return freemiumMargin(v);
  },
};

export default freemiumMarginTool;
