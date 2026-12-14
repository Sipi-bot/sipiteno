// x402-auth-cost-per-user: before an agent's team ships its own auth stack,
// price the rented one - per-MAU provider bill plus the build/maintain hours
// an in-house stack would burn - and compare per login. The Auth0/Okta meter
// is cheap to RENT but the do-it-yourself quote has a payroll line item.
// One call answers "rent_auth / build_in_house / keep_renting". Pure math,
// no network. $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export function authVerdict({ price_per_mau, provider_cost, build_cost, mau }) {
  if (price_per_mau > 0 && build_cost > provider_cost * 2) return "rent_auth";
  if (build_cost <= provider_cost * 0.5 && mau >= 10000) return "build_in_house";
  return "keep_renting";
}

export function authCost({ monthly_active_users, auth_provider_price_per_mau_usd, logins_per_mau_month, build_maintain_hours_month, engineer_hourly_usd } = {}) {
  const mau = Number(monthly_active_users);
  const pricePerMau = Number(auth_provider_price_per_mau_usd) || 0;
  const logins = Number(logins_per_mau_month) || 0;
  const hours = Number(build_maintain_hours_month) || 0;
  const hourly = Number(engineer_hourly_usd) || 0;

  const provider_cost = r2(mau * pricePerMau);
  const build_cost = r2(hours * hourly);
  const cost_per_login = r4((provider_cost + build_cost) / Math.max(1, mau * logins));
  const at_10k_mau = r2(((10000 * pricePerMau + build_cost) / Math.max(1, 10000 * logins)) * 1000);
  const verdict = authVerdict({ price_per_mau: pricePerMau, provider_cost, build_cost, mau });

  const perLoginLabel = `${cost_per_login.toFixed(4)} USD per login`;
  const copy = {
    rent_auth: {
      money_note: "auth cost: the per-MAU meter looks steep but the in-house build would burn more than twice the bill in engineer hours - rent the provider and keep the payroll off your ledger",
      headline: `rent_auth: ${mau} MAU cost ${provider_cost.toFixed(2)} USD rented vs ${build_cost.toFixed(2)} USD/month of build time - ${perLoginLabel} all-in, rent the auth stack`,
      action: "stay on the provider's per-MAU plan; re-run when MAU or your engineer-hour budget shifts enough to flip the 2x ratio",
    },
    build_in_house: {
      money_note: "auth cost: at this MAU the rented meter charges half again what your own build costs to maintain - the do-it-yourself stack pays for itself and the meter is now the expensive line item",
      headline: `build_in_house: ${mau} MAU cost ${provider_cost.toFixed(2)} USD rented vs ${build_cost.toFixed(2)} USD/month of build time - ${perLoginLabel} all-in, own the auth stack`,
      action: "migrate to the in-house build at this scale and re-run quarterly - if MAU drops back under 10000 or maintenance hours creep, the meter wins again",
    },
    keep_renting: {
      money_note: "auth cost: neither side dominates - the meter is not cheap enough to celebrate nor expensive enough to justify carrying an auth stack on payroll",
      headline: `keep_renting: ${mau} MAU cost ${provider_cost.toFixed(2)} USD rented vs ${build_cost.toFixed(2)} USD/month of build time - ${perLoginLabel} all-in, too close to call`,
      action: "keep renting and re-run after the next MAU jump or scope change - the 2x and 0.5x crossover points are where this flips",
    },
  };

  return {
    mau,
    provider_cost,
    build_cost,
    cost_per_login,
    at_10k_mau,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const authCostTool = {
  slug: "x402-auth-cost-per-user",
  path: "/api/x402/x402-auth-cost-per-user",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Auth Cost Per User",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402 auth cost per user calculator: Before an agent team ships its own auth stack, x402-auth-cost-per-user prices the rented one Auth0/Okta style: per-MAU provider bill plus in-house build/maintain hours, compared per login. Returns provider_cost, cost_per_login, at_10k_mau, rent_auth / build_in_house / keep_renting. Pure math, no network. $0.002 on Base. Params: monthly_active_users= (required), auth_provider_price_per_mau_usd= (required), logins_per_mau_month=, build_maintain_hours_month=, engineer_hourly_usd=.",
  params: {
    monthly_active_users: { description: "monthly active users on the auth provider, required, integer >= 1" },
    auth_provider_price_per_mau_usd: { description: "provider price per MAU in USD, required, >= 0" },
    logins_per_mau_month: { description: "logins per MAU per month, default 12, integer >= 0" },
    build_maintain_hours_month: { description: "engineer hours/month to build and maintain auth in house, default 8, number >= 0" },
    engineer_hourly_usd: { description: "engineer hourly cost in USD, default 70, number >= 0" },
  },
  required: ["monthly_active_users", "auth_provider_price_per_mau_usd"],
  exampleQuery: {
    monthly_active_users: "8000",
    auth_provider_price_per_mau_usd: "0.035",
    logins_per_mau_month: "12",
    build_maintain_hours_month: "8",
    engineer_hourly_usd: "70",
  },
  outputSchema: {
    type: "object",
    properties: {
      mau: { type: "number" },
      provider_cost: { type: "number" },
      build_cost: { type: "number" },
      cost_per_login: { type: "number" },
      at_10k_mau: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["mau", "provider_cost", "build_cost", "cost_per_login", "at_10k_mau", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "mau": 8000,
      "provider_cost": 280,
      "build_cost": 560,
      "cost_per_login": 0.0088,
      "at_10k_mau": 7.58,
      "verdict": "keep_renting",
      "money_note": "auth cost: neither side dominates - the meter is not cheap enough to celebrate nor expensive enough to justify carrying an auth stack on payroll",
      "headline": "keep_renting: 8000 MAU cost 280.00 USD rented vs 560.00 USD/month of build time - 0.0088 USD per login all-in, too close to call",
      "action": "keep renting and re-run after the next MAU jump or scope change - the 2x and 0.5x crossover points are where this flips"
    },
  validate(q) {
    if (q?.monthly_active_users === undefined || String(q.monthly_active_users).trim() === "") return { ok: false, error: "MONTHLY_ACTIVE_USERS_REQUIRED" };
    const mau = Number(q.monthly_active_users);
    if (!Number.isInteger(mau) || mau < 1) return { ok: false, error: "MONTHLY_ACTIVE_USERS_INVALID (INTEGER >= 1)" };
    if (q.auth_provider_price_per_mau_usd === undefined || String(q.auth_provider_price_per_mau_usd).trim() === "") return { ok: false, error: "AUTH_PROVIDER_PRICE_PER_MAU_USD_REQUIRED" };
    const priceRaw = q.auth_provider_price_per_mau_usd;
    const price = Number(priceRaw);
    if (!Number.isFinite(price) || price < 0) return { ok: false, error: "AUTH_PROVIDER_PRICE_PER_MAU_USD_INVALID (NON-NEGATIVE NUMBER)" };
    const loginsRaw = q.logins_per_mau_month;
    if (loginsRaw !== undefined && String(loginsRaw).trim() !== "") {
      const logins = Number(loginsRaw);
      if (!Number.isInteger(logins) || logins < 0) return { ok: false, error: "LOGINS_PER_MAU_MONTH_INVALID (NON-NEGATIVE INTEGER)" };
    }
    const hoursRaw = q.build_maintain_hours_month;
    if (hoursRaw !== undefined && String(hoursRaw).trim() !== "") {
      const hours = Number(hoursRaw);
      if (!Number.isFinite(hours) || hours < 0) return { ok: false, error: "BUILD_MAINTAIN_HOURS_MONTH_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const hourlyRaw = q.engineer_hourly_usd;
    if (hourlyRaw !== undefined && String(hourlyRaw).trim() !== "") {
      const hourly = Number(hourlyRaw);
      if (!Number.isFinite(hourly) || hourly < 0) return { ok: false, error: "ENGINEER_HOURLY_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    return { ok: true, value: {
      monthly_active_users: mau,
      auth_provider_price_per_mau_usd: price,
      logins_per_mau_month: loginsRaw === undefined || String(loginsRaw).trim() === "" ? 12 : Number(loginsRaw),
      build_maintain_hours_month: hoursRaw === undefined || String(hoursRaw).trim() === "" ? 8 : Number(hoursRaw),
      engineer_hourly_usd: hourlyRaw === undefined || String(hourlyRaw).trim() === "" ? 70 : Number(hourlyRaw),
    } };
  },
  async run(v) {
    return authCost(v);
  },
};

export default authCostTool;
