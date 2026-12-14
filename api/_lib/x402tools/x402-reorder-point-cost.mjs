// x402-reorder-point-cost: before an agent (or an operator) running lean
// inventory in Zoho Inventory / inFlow, price the month both ways: what the
// safety buffer costs to carry vs what stockouts are expected to burn. One
// call answers "is this SKU's reorder point on the right side of the line":
// safety_too_thin / balanced / carrying_bloat. Pure math, no network.
// $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;

export function reorderVerdict(stockout_cost_usd, carrying_cost_usd) {
  if (stockout_cost_usd > carrying_cost_usd) return "safety_too_thin";
  if (carrying_cost_usd > stockout_cost_usd * 3) return "carrying_bloat";
  return "balanced";
}

export function reorderPointCost({ sku_demand_units_month, lead_time_days, safety_stock_days, holding_cost_pct_monthly, stockout_frequency_per_month, lost_margin_per_unit } = {}) {
  const demand = Number(sku_demand_units_month);
  const lead = Number(lead_time_days);
  const safetyDays = safety_stock_days === undefined ? 7 : Number(safety_stock_days);
  const holdingPct = holding_cost_pct_monthly === undefined ? 2.5 : Number(holding_cost_pct_monthly);
  const freq = stockout_frequency_per_month === undefined ? 0.5 : Number(stockout_frequency_per_month);
  const margin = lost_margin_per_unit === undefined ? 12 : Number(lost_margin_per_unit);

  const daily = demand / 30;
  const reorder_point_units = r2(daily * (lead + safetyDays));
  const safety_units = r2(daily * safetyDays);
  // carrying cost: safety buffer priced at the lost margin per unit as the
  // unit-value proxy, times the monthly holding percentage
  const carrying_cost_usd = r2(safety_units * margin * (holdingPct / 100));
  // expected stockout cost: stockout frequency x margin lost per stockout x a
  // 1.5-day demand proxy for the units lost while dark
  const units_lost_proxy = r2(daily * 1.5);
  const expected_stockout_cost = r2(freq * margin * units_lost_proxy);
  const total_monthly_cost = r2(carrying_cost_usd + expected_stockout_cost);
  const verdict = reorderVerdict(expected_stockout_cost, carrying_cost_usd);

  const copy = {
    safety_too_thin: {
      money_note: "reorder point cost: the expected stockout bill is bigger than what the safety buffer costs to carry - every unit you stock out eats margin you could have rented shelf space to protect, so fatten safety_stock_days",
      headline: `safety_too_thin: ${reorder_point_units.toFixed(2)} unit reorder point carries a ${carrying_cost_usd.toFixed(2)} USD holding bill vs ${expected_stockout_cost.toFixed(2)} USD expected stockout cost - stockouts win that fight ${total_monthly_cost.toFixed(2)} USD/month`,
      action: "raise safety_stock_days until carrying_cost_usd meets or passes expected_stockout_cost, then re-run this tool to confirm the new point is balanced",
    },
    balanced: {
      money_note: "reorder point cost: stockout exposure and the carrying bill sit in the same band - the current safety_stock_days is priced fairly against the stockouts it prevents",
      headline: `balanced: ${reorder_point_units.toFixed(2)} unit reorder point carries a ${carrying_cost_usd.toFixed(2)} USD holding bill vs ${expected_stockout_cost.toFixed(2)} USD expected stockout cost - ${total_monthly_cost.toFixed(2)} USD/month all-in`,
      action: "hold this reorder point; re-run whenever demand, lead time or margin per unit shifts enough to break the balance",
    },
    carrying_bloat: {
      money_note: "reorder point cost: the safety buffer costs over 3x the stockouts it prevents - capital is sitting on shelves rotting while stockouts were never the real risk, so trim safety_stock_days",
      headline: `carrying_bloat: ${reorder_point_units.toFixed(2)} unit reorder point carries a ${carrying_cost_usd.toFixed(2)} USD holding bill vs ${expected_stockout_cost.toFixed(2)} USD expected stockout cost - overkill ${total_monthly_cost.toFixed(2)} USD/month`,
      action: "cut safety_stock_days toward 3x expected_stockout_cost / the per-unit carrying rate, then re-run this tool to confirm the trimmed point is balanced",
    },
  };

  return {
    reorder_point_units,
    safety_units,
    carrying_cost_usd,
    expected_stockout_cost,
    total_monthly_cost,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const reorderPointCostTool = {
  slug: "x402-reorder-point-cost",
  path: "/api/x402/x402-reorder-point-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Reorder Point Cost",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-reorder-point-cost prices a SKU reorder buffer: safety-stock carrying cost vs expected stockout bill (frequency x lost margin x 1.5-day demand proxy). The inFlow/Zoho reorder-point check. Returns reorder point, safety units, carrying cost, stockout cost, verdict safety_too_thin / balanced / carrying_bloat. Pure math, $0.002 on Base. Params: sku_demand_units_month=, lead_time_days= required; safety_stock_days=, holding_cost_pct_monthly=, stockout_frequency_per_month=, lost_margin_per_unit=.",
  params: {
    sku_demand_units_month: { description: "units of this SKU sold per month, required, number > 0" },
    lead_time_days: { description: "supplier lead time in days, required, number >= 1" },
    safety_stock_days: { description: "extra demand-days of buffer above lead-time demand, default 7" },
    holding_cost_pct_monthly: { description: "monthly holding cost as percent of unit value, default 2.5" },
    stockout_frequency_per_month: { description: "expected stockout events per month, default 0.5" },
    lost_margin_per_unit: { description: "margin lost per unit you fail to sell, USD, default 12" },
  },
  required: ["sku_demand_units_month", "lead_time_days"],
  exampleQuery: {
    sku_demand_units_month: "600",
    lead_time_days: "21",
    safety_stock_days: "7",
    holding_cost_pct_monthly: "2.5",
    stockout_frequency_per_month: "0.5",
    lost_margin_per_unit: "12",
  },
  outputSchema: {
    type: "object",
    properties: {
      reorder_point_units: { type: "number" },
      safety_units: { type: "number" },
      carrying_cost_usd: { type: "number" },
      expected_stockout_cost: { type: "number" },
      total_monthly_cost: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["reorder_point_units", "safety_units", "carrying_cost_usd", "expected_stockout_cost", "total_monthly_cost", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "reorder_point_units": 560,
      "safety_units": 140,
      "carrying_cost_usd": 42,
      "expected_stockout_cost": 180,
      "total_monthly_cost": 222,
      "verdict": "safety_too_thin",
      "money_note": "reorder point cost: the expected stockout bill is bigger than what the safety buffer costs to carry - every unit you stock out eats margin you could have rented shelf space to protect, so fatten safety_stock_days",
      "headline": "safety_too_thin: 560.00 unit reorder point carries a 42.00 USD holding bill vs 180.00 USD expected stockout cost - stockouts win that fight 222.00 USD/month",
      "action": "raise safety_stock_days until carrying_cost_usd meets or passes expected_stockout_cost, then re-run this tool to confirm the new point is balanced"
    },
  validate(q) {
    if (q?.sku_demand_units_month === undefined || String(q.sku_demand_units_month).trim() === "") return { ok: false, error: "SKU_DEMAND_UNITS_MONTH_REQUIRED" };
    const demand = Number(q.sku_demand_units_month);
    if (!Number.isFinite(demand) || demand <= 0) return { ok: false, error: "SKU_DEMAND_UNITS_MONTH_INVALID (POSITIVE NUMBER)" };
    if (q?.lead_time_days === undefined || String(q.lead_time_days).trim() === "") return { ok: false, error: "LEAD_TIME_DAYS_REQUIRED" };
    const lead = Number(q.lead_time_days);
    if (!Number.isFinite(lead) || lead < 1) return { ok: false, error: "LEAD_TIME_DAYS_INVALID (NUMBER >= 1)" };
    const safetyRaw = q.safety_stock_days;
    if (safetyRaw !== undefined && String(safetyRaw).trim() !== "") {
      const safety = Number(safetyRaw);
      if (!Number.isFinite(safety) || safety < 0) return { ok: false, error: "SAFETY_STOCK_DAYS_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const holdingRaw = q.holding_cost_pct_monthly;
    if (holdingRaw !== undefined && String(holdingRaw).trim() !== "") {
      const holding = Number(holdingRaw);
      if (!Number.isFinite(holding) || holding < 0) return { ok: false, error: "HOLDING_COST_PCT_MONTHLY_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const freqRaw = q.stockout_frequency_per_month;
    if (freqRaw !== undefined && String(freqRaw).trim() !== "") {
      const freq = Number(freqRaw);
      if (!Number.isFinite(freq) || freq < 0) return { ok: false, error: "STOCKOUT_FREQUENCY_PER_MONTH_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const marginRaw = q.lost_margin_per_unit;
    if (marginRaw !== undefined && String(marginRaw).trim() !== "") {
      const margin = Number(marginRaw);
      if (!Number.isFinite(margin) || margin <= 0) return { ok: false, error: "LOST_MARGIN_PER_UNIT_INVALID (POSITIVE NUMBER)" };
    }
    return { ok: true, value: {
      sku_demand_units_month: demand,
      lead_time_days: lead,
      safety_stock_days: safetyRaw === undefined || String(safetyRaw).trim() === "" ? 7 : Number(safetyRaw),
      holding_cost_pct_monthly: holdingRaw === undefined || String(holdingRaw).trim() === "" ? 2.5 : Number(holdingRaw),
      stockout_frequency_per_month: freqRaw === undefined || String(freqRaw).trim() === "" ? 0.5 : Number(freqRaw),
      lost_margin_per_unit: marginRaw === undefined || String(marginRaw).trim() === "" ? 12 : Number(marginRaw),
    } };
  },
  async run(v) {
    return reorderPointCost(v);
  },
};

export default reorderPointCostTool;
