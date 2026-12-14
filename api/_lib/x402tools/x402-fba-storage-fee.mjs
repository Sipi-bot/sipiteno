// x402-fba-storage-fee: before an Amazon seller keeps stacking units into FBA,
// price what the warehouse actually charges each month: cubic-foot storage plus
// the long-term (aged >180d) surcharge, against pulling the stock out now via
// removal fees. One call answers "is this inventory an asset or a meter":
// liquidate_aged / keep_selling / volume_fix. Pure math, no network. $0.002
// USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export function fbaAgedFlag(months_stored) {
  return Number(months_stored) > 6;
}

export function fbaVerdict(aged_units, sell_through_months, total_monthly_usd) {
  if (aged_units > 0 && sell_through_months > 6) return "liquidate_aged";
  if (total_monthly_usd > 500 && sell_through_months > 4) return "volume_fix";
  return "keep_selling";
}

export function fbaStorageFee({ units_stored, avg_unit_volume_cuft, months_stored, monthly_rate_per_cuft_usd, aged_surcharge_per_unit_usd, sell_through_units_month, removal_fee_per_unit_usd } = {}) {
  const units = Number(units_stored);
  const volume = Number(avg_unit_volume_cuft) || 0.15;
  const months = Number(months_stored) || 6;
  const rate = Number(monthly_rate_per_cuft_usd) || 0.78;
  const surcharge = Number(aged_surcharge_per_unit_usd) || 1.5;
  const flow = Number(sell_through_units_month) || 40;
  const removal = Number(removal_fee_per_unit_usd) || 0.5;

  const storage_monthly = r2(units * volume * rate);
  const aged_units = fbaAgedFlag(months) ? units : 0;
  const aged_surcharge_monthly = r2(aged_units * surcharge);
  const total_monthly = r2(storage_monthly + aged_surcharge_monthly);
  const sell_through_months = flow > 0 ? r2(units / flow) : 0;
  const removal_now_cost = r2(units * removal);
  const verdict = fbaVerdict(aged_units, sell_through_months, total_monthly);

  const copy = {
    liquidate_aged: {
      money_note: "fba storage fee: stock is past 180 days and at this flow it sits for months more - the aged surcharge alone outpaces what the units can earn, so paying removal fees to exit is the cheaper contract",
      headline: `liquidate_aged: ${units} units burn ${total_monthly.toFixed(2)} USD/month in storage (${storage_monthly.toFixed(2)} USD cubic feet + ${aged_surcharge_monthly.toFixed(2)} USD aged surcharge) and need ${sell_through_months.toFixed(2)} months to clear - removal now costs ${removal_now_cost.toFixed(2)} USD, under two months of holding`,
      action: "raise removal orders on the aged lot this week; re-run after restock with months_stored under 7 so the surcharge never arms",
    },
    keep_selling: {
      money_note: "fba storage fee: holding costs are small relative to the sell-through pace - the warehouse is not the bottleneck here, so keep the units in place and let the flow drain them",
      headline: `keep_selling: ${units} units cost ${total_monthly.toFixed(2)} USD/month in storage (${storage_monthly.toFixed(2)} USD cubic feet + ${aged_surcharge_monthly.toFixed(2)} USD aged surcharge) and clear in ${sell_through_months.toFixed(2)} months - removal now would cost ${removal_now_cost.toFixed(2)} USD for nothing`,
      action: "hold the inventory and monitor monthly; re-run if units_stored climbs or sell_through_units_month drops so the flow math changes",
    },
    volume_fix: {
      money_note: "fba storage fee: the cubic-foot bill alone is over 500 USD/month and the flow drains it slowly - this is a volume problem, not an age problem, so cut the resting lot before the aged clock arms at 180 days",
      action: "pause inbound shipments and run a deal or clearance batch to speed sell-through; re-run with a higher sell_through_units_month to confirm the fix",
      headline: `volume_fix: ${units} units burn ${total_monthly.toFixed(2)} USD/month in storage (${storage_monthly.toFixed(2)} USD cubic feet + ${aged_surcharge_monthly.toFixed(2)} USD aged surcharge) and need ${sell_through_months.toFixed(2)} months to clear at ${flow} units/month - still under 180 days, so fix throughput now instead of paying removal later`,
    },
  };

  return {
    storage_monthly_usd: storage_monthly,
    aged_units,
    aged_surcharge_monthly,
    total_monthly,
    sell_through_months,
    removal_now_cost,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const fbaStorageFeeTool = {
  slug: "x402-fba-storage-fee",
  path: "/api/x402/x402-fba-storage-fee",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno FBA Storage Fee",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-fba-storage-fee prices FBA inventory monthly: cubic-foot storage plus the aged (>180d) surcharge, versus removal fees to exit now. Returns storage_monthly_usd, aged_units, aged_surcharge_monthly, total_monthly, sell_through_months, removal_now_cost, liquidate_aged / keep_selling / volume_fix. Pure math, $0.002 on Base. Params: units_stored= (required), avg_unit_volume_cuft=, months_stored=, monthly_rate_per_cuft_usd=, aged_surcharge_per_unit_usd=, sell_through_units_month=.",
  params: {
    units_stored: { description: "units currently sitting in FBA, required, integer >= 1" },
    avg_unit_volume_cuft: { description: "average cubic feet per unit, default 0.15" },
    months_stored: { description: "months the lot has been stored, default 6" },
    monthly_rate_per_cuft_usd: { description: "storage rate per cubic foot per month in USD, default 0.78" },
    aged_surcharge_per_unit_usd: { description: "monthly long-term surcharge per unit past 180 days in USD, default 1.5" },
    sell_through_units_month: { description: "units sold per month at current flow, default 40" },
    removal_fee_per_unit_usd: { description: "one-time removal/disposal fee per unit in USD, default 0.5" },
  },
  required: ["units_stored"],
  exampleQuery: {
    units_stored: "3000",
    avg_unit_volume_cuft: "0.15",
    months_stored: "8",
    sell_through_units_month: "40",
  },
  outputSchema: {
    type: "object",
    properties: {
      storage_monthly_usd: { type: "number" },
      aged_units: { type: "number" },
      aged_surcharge_monthly: { type: "number" },
      total_monthly: { type: "number" },
      sell_through_months: { type: "number" },
      removal_now_cost: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["storage_monthly_usd", "aged_units", "aged_surcharge_monthly", "total_monthly", "sell_through_months", "removal_now_cost", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "storage_monthly_usd": 351,
      "aged_units": 3000,
      "aged_surcharge_monthly": 4500,
      "total_monthly": 4851,
      "sell_through_months": 75,
      "removal_now_cost": 1500,
      "verdict": "liquidate_aged",
      "money_note": "fba storage fee: stock is past 180 days and at this flow it sits for months more - the aged surcharge alone outpaces what the units can earn, so paying removal fees to exit is the cheaper contract",
      "headline": "liquidate_aged: 3000 units burn 4851.00 USD/month in storage (351.00 USD cubic feet + 4500.00 USD aged surcharge) and need 75.00 months to clear - removal now costs 1500.00 USD, under two months of holding",
      "action": "raise removal orders on the aged lot this week; re-run after restock with months_stored under 7 so the surcharge never arms"
    },
  validate(q) {
    if (q?.units_stored === undefined || String(q.units_stored).trim() === "") return { ok: false, error: "UNITS_STORED_REQUIRED" };
    const units = Number(q.units_stored);
    if (!Number.isInteger(units) || units < 1) return { ok: false, error: "UNITS_STORED_INVALID (INTEGER >= 1)" };
    const volumeRaw = q.avg_unit_volume_cuft;
    if (volumeRaw !== undefined && String(volumeRaw).trim() !== "") {
      const volume = Number(volumeRaw);
      if (!Number.isFinite(volume) || volume <= 0) return { ok: false, error: "AVG_UNIT_VOLUME_CUFT_INVALID (POSITIVE NUMBER)" };
    }
    const monthsRaw = q.months_stored;
    if (monthsRaw !== undefined && String(monthsRaw).trim() !== "") {
      const months = Number(monthsRaw);
      if (!Number.isFinite(months) || months < 0) return { ok: false, error: "MONTHS_STORED_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const rateRaw = q.monthly_rate_per_cuft_usd;
    if (rateRaw !== undefined && String(rateRaw).trim() !== "") {
      const rate = Number(rateRaw);
      if (!Number.isFinite(rate) || rate <= 0) return { ok: false, error: "MONTHLY_RATE_PER_CUFT_USD_INVALID (POSITIVE NUMBER)" };
    }
    const surchargeRaw = q.aged_surcharge_per_unit_usd;
    if (surchargeRaw !== undefined && String(surchargeRaw).trim() !== "") {
      const surcharge = Number(surchargeRaw);
      if (!Number.isFinite(surcharge) || surcharge < 0) return { ok: false, error: "AGED_SURCHARGE_PER_UNIT_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const flowRaw = q.sell_through_units_month;
    if (flowRaw !== undefined && String(flowRaw).trim() !== "") {
      const flow = Number(flowRaw);
      if (!Number.isFinite(flow) || flow <= 0) return { ok: false, error: "SELL_THROUGH_UNITS_MONTH_INVALID (POSITIVE NUMBER)" };
    }
    const removalRaw = q.removal_fee_per_unit_usd;
    if (removalRaw !== undefined && String(removalRaw).trim() !== "") {
      const removal = Number(removalRaw);
      if (!Number.isFinite(removal) || removal < 0) return { ok: false, error: "REMOVAL_FEE_PER_UNIT_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    return { ok: true, value: {
      units_stored: units,
      avg_unit_volume_cuft: volumeRaw === undefined || String(volumeRaw).trim() === "" ? 0.15 : Number(volumeRaw),
      months_stored: monthsRaw === undefined || String(monthsRaw).trim() === "" ? 6 : Number(monthsRaw),
      monthly_rate_per_cuft_usd: rateRaw === undefined || String(rateRaw).trim() === "" ? 0.78 : Number(rateRaw),
      aged_surcharge_per_unit_usd: surchargeRaw === undefined || String(surchargeRaw).trim() === "" ? 1.5 : Number(surchargeRaw),
      sell_through_units_month: flowRaw === undefined || String(flowRaw).trim() === "" ? 40 : Number(flowRaw),
      removal_fee_per_unit_usd: removalRaw === undefined || String(removalRaw).trim() === "" ? 0.5 : Number(removalRaw),
    } };
  },
  async run(v) {
    return fbaStorageFee(v);
  },
};

export default fbaStorageFeeTool;
