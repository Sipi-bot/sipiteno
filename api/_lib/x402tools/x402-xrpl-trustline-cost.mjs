// x402-xrpl-trustline-cost: before an agent accepts RLUSD or any IOU on XRPL,
// price the locked reserve - base account reserve plus per-trustline owner
// reserve - against monthly inbound volume. The stablecoin rail is free to USE
// but every trustline locks dead capital. One call answers "how much XRP sits
// locked and is that carry acceptable": cheap_lock / watch_lock / heavy_lock.
// Pure math, no network. $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export function trustlineVerdict(carry_pct) {
  if (carry_pct === -1 || carry_pct <= 5) return "cheap_lock";
  if (carry_pct <= 20) return "watch_lock";
  return "heavy_lock";
}

export function trustlineCost({ trustlines_planned, xrp_price_usd, monthly_inbound_usd, account_reserve_xrp, owner_reserve_xrp } = {}) {
  const trustlines = Number(trustlines_planned);
  const price = Number(xrp_price_usd) || 2.5;
  const monthly = Number(monthly_inbound_usd) || 0;
  const account = Number(account_reserve_xrp) || 1;
  const owner = Number(owner_reserve_xrp) || 0.2;

  const lockedXrpRaw = account + trustlines * owner;
  const locked_xrp = r4(lockedXrpRaw);
  const locked_usd = r2(lockedXrpRaw * price);
  const carry_pct = monthly > 0 ? r2((locked_usd / monthly) * 100) : -1;
  const per_trustline_usd = r4(owner * price);
  const verdict = trustlineVerdict(carry_pct);

  const carryLabel = carry_pct === -1 ? "no monthly volume given yet" : `${carry_pct}% of monthly inbound volume`;
  const copy = {
    cheap_lock: {
      money_note: "trustline cost: the stablecoin rail is free to USE but its trustline reserves are dead capital - this lock is small next to volume, so price it once and scale the merchant count",
      headline: `cheap_lock: ${locked_xrp} XRP locked (${locked_usd.toFixed(2)} USD) is ${carryLabel} - accept the rail`,
      action: "accept RLUSD/IOU inbound; re-run after real volume materializes to confirm the carry stays under 5% of monthly inflow",
    },
    watch_lock: {
      money_note: "trustline cost: the rail is still free to USE but the locked reserves now eat a visible slice of volume - dead capital you could deploy elsewhere",
      headline: `watch_lock: ${locked_xrp} XRP locked (${locked_usd.toFixed(2)} USD) is ${carryLabel} - workable, not free`,
      action: "accept with eyes open - batch merchants onto fewer wallets or grow monthly inflow so the locked reserve stays under 20% of it",
    },
    heavy_lock: {
      money_note: "trustline cost: the stablecoin rail is free to USE but here the trustline reserves are dead capital exceeding what this volume justifies - price them before scaling the merchant count",
      headline: `heavy_lock: ${locked_xrp} XRP locked (${locked_usd.toFixed(2)} USD) is ${carryLabel} - the lock outruns the rail`,
      action: "do not scale this rail yet - concentrate trustlines on fewer wallets or wait for monthly volume to grow before locking more reserve",
    },
  };

  return {
    locked_xrp,
    locked_usd,
    carry_pct,
    per_trustline_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const trustlineCostTool = {
  slug: "x402-xrpl-trustline-cost",
  path: "/api/x402/x402-xrpl-trustline-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno XRPL Trustline Cost",
  tags: ["agent-tools", "xrpl", "stablecoins"],
  description:
    "x402 xrpl trustline cost calculator: Before an agent accepts RLUSD or any IOU on XRPL, x402-xrpl-trustline-cost prices the locked reserve: account reserve plus per-trustline owner reserve vs monthly volume. Use when onboarding merchants to a stablecoin rail. Returns locked_usd, carry_pct, cheap_lock / watch_lock / heavy_lock. Pure math, no network. $0.002 on Base. Params: trustlines_planned= (required), xrp_price_usd=, monthly_inbound_usd=, account_reserve_xrp=, owner_reserve_xrp=.",
  params: {
    trustlines_planned: { description: "trustlines the account will hold, required, integer >= 1" },
    xrp_price_usd: { description: "XRP price in USD used for the USD lock, default 2.5" },
    monthly_inbound_usd: { description: "monthly inbound volume in USD, default 0 (carry reported as -1)" },
    account_reserve_xrp: { description: "XRPL base account reserve in XRP, default 1" },
    owner_reserve_xrp: { description: "per-trustline owner reserve in XRP, default 0.2" },
  },
  required: ["trustlines_planned"],
  exampleQuery: {
    trustlines_planned: "3",
    xrp_price_usd: "2.5",
    monthly_inbound_usd: "500",
    account_reserve_xrp: "1",
    owner_reserve_xrp: "0.2",
  },
  outputSchema: {
    type: "object",
    properties: {
      locked_xrp: { type: "number" },
      locked_usd: { type: "number" },
      carry_pct: { type: "number" },
      per_trustline_usd: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["locked_xrp", "locked_usd", "carry_pct", "per_trustline_usd", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "locked_xrp": 1.6,
      "locked_usd": 4,
      "carry_pct": 0.8,
      "per_trustline_usd": 0.5,
      "verdict": "cheap_lock",
      "money_note": "trustline cost: the stablecoin rail is free to USE but its trustline reserves are dead capital - this lock is small next to volume, so price it once and scale the merchant count",
      "headline": "cheap_lock: 1.6 XRP locked (4.00 USD) is 0.8% of monthly inbound volume - accept the rail",
      "action": "accept RLUSD/IOU inbound; re-run after real volume materializes to confirm the carry stays under 5% of monthly inflow"
    },
  validate(q) {
    if (q?.trustlines_planned === undefined || String(q.trustlines_planned).trim() === "") return { ok: false, error: "TRUSTLINES_PLANNED_REQUIRED" };
    const trustlines = Number(q.trustlines_planned);
    if (!Number.isInteger(trustlines) || trustlines < 1) return { ok: false, error: "TRUSTLINES_PLANNED_INVALID (INTEGER >= 1)" };
    const priceRaw = q.xrp_price_usd;
    if (priceRaw !== undefined && String(priceRaw).trim() !== "") {
      const price = Number(priceRaw);
      if (!Number.isFinite(price) || price <= 0) return { ok: false, error: "XRP_PRICE_USD_INVALID (POSITIVE NUMBER)" };
    }
    const monthlyRaw = q.monthly_inbound_usd;
    if (monthlyRaw !== undefined && String(monthlyRaw).trim() !== "") {
      const monthly = Number(monthlyRaw);
      if (!Number.isFinite(monthly) || monthly < 0) return { ok: false, error: "MONTHLY_INBOUND_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const accountRaw = q.account_reserve_xrp;
    if (accountRaw !== undefined && String(accountRaw).trim() !== "") {
      const account = Number(accountRaw);
      if (!Number.isFinite(account) || account < 1) return { ok: false, error: "ACCOUNT_RESERVE_XRP_INVALID (NUMBER >= 1)" };
    }
    const ownerRaw = q.owner_reserve_xrp;
    if (ownerRaw !== undefined && String(ownerRaw).trim() !== "") {
      const owner = Number(ownerRaw);
      if (!Number.isFinite(owner) || owner < 0) return { ok: false, error: "OWNER_RESERVE_XRP_INVALID (NON-NEGATIVE NUMBER)" };
    }
    return { ok: true, value: {
      trustlines_planned: trustlines,
      xrp_price_usd: priceRaw === undefined || String(priceRaw).trim() === "" ? 2.5 : Number(priceRaw),
      monthly_inbound_usd: monthlyRaw === undefined || String(monthlyRaw).trim() === "" ? 0 : Number(monthlyRaw),
      account_reserve_xrp: accountRaw === undefined || String(accountRaw).trim() === "" ? 1 : Number(accountRaw),
      owner_reserve_xrp: ownerRaw === undefined || String(ownerRaw).trim() === "" ? 0.2 : Number(ownerRaw),
    } };
  },
  async run(v) {
    return trustlineCost(v);
  },
};

export default trustlineCostTool;
