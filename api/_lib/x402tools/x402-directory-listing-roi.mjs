// x402-directory-listing-roi: should you pay for a catalog listing, and how
// fast does it pay back? Analog of the ad-budget break-even calculators every
// ad platform ships, rebuilt deterministic for x402 distribution: one-off or
// monthly listing fee, expected impressions, click-through, and paid-call
// conversion against your per-call price and rail overhead -> break-even
// conversions, break-even calls/day, payback days, and a verdict. Anchored to
// the sipiteno.com /x402-directories snapshot (2026-12-20: paidbybots 4,836
// tools, 402directory 2,611, x402dash 500; median call $0.002). Deterministic
// math, offline, no network. News -> product lane, 20 Dec 2026 sweep k.

const SNAP = "2026-12-20";
const DIRS = { paidbybots: 4836, "402directory": 2611, x402dash: 500 };

function listingRoi(v) {
  const fee = v.listing_fee_usd;
  const feeMode = v.fee_mode; // "one_off" | "monthly"
  const impressions = v.impressions_per_month;
  const ctrPct = v.ctr_pct / 100;
  const convPct = v.conv_pct / 100;
  const price = v.price_usd;
  const railPct = v.rail_fee_pct / 100;

  const clicks = impressions * ctrPct;
  const conversions = clicks * convPct;
  const grossMonth = conversions * price;
  const netMonth = grossMonth * (1 - railPct);
  const horizonMonths = feeMode === "monthly" ? 12 : 12;
  const costHorizon = feeMode === "monthly" ? fee * 12 : fee;
  const netHorizon = netMonth * horizonMonths;
  const netGain = netHorizon - costHorizon;
  const breakEvenConversions = fee > 0 && price * (1 - railPct) > 0
    ? Math.ceil(costHorizon / (price * (1 - railPct)))
    : Infinity;
  const breakEvenCallsPerDay = breakEvenConversions === Infinity
    ? Infinity
    : Math.ceil((breakEvenConversions / horizonMonths / 30) * 100) / 100;
  const paybackDays = netMonth > 0 && feeMode === "one_off"
    ? Math.ceil(fee / (netMonth / 30))
    : null;

  const checks = [
    {
      check: "directory_size",
      pass: true,
      note: `snapshot ${SNAP}: paidbybots ${DIRS.paidbybots} tools, 402directory ${DIRS["402directory"]}, x402dash ${DIRS.x402dash} - your listing competes for attention inside that crowd, so a paid spot must earn more than the free baseline`,
    },
    {
      check: "funnel_sanity",
      pass: ctrPct >= 0.002 && ctrPct <= 0.2 && convPct >= 0.005 && convPct <= 0.5,
      note: `assumed CTR ${(ctrPct * 100).toFixed(2)}% and paid-call conversion ${(convPct * 100).toFixed(1)}% give ${Math.round(conversions)} conversions/month from ${impressions.toLocaleString("en-US")} impressions - realistic directory funnels sit near 1-5% CTR and 5-30% paid conversion`,
    },
    {
      check: "rail_fee",
      pass: railPct <= 0.15,
      note: `rail overhead ${(railPct * 100).toFixed(1)}% of gross - facilitator + network costs; keep it under ~15% or the listing pays the rails, not you`,
    },
    {
      check: "payback",
      pass: paybackDays === null ? netHorizon >= costHorizon : paybackDays <= 90,
      note: paybackDays === null
        ? `monthly fee $${fee.toFixed(2)}: net ${"$" + netMonth.toFixed(2)}/mo after rail fees - yearly net gain ${"$" + netGain.toFixed(2)}`
        : paybackDays <= 90
          ? `one-off $${fee.toFixed(2)} pays back in ~${paybackDays} days at ${Math.round(conversions)} conversions/month`
          : `one-off $${fee.toFixed(2)} needs ~${paybackDays} days to pay back - past a quarter the directory's traffic mix usually drifts first`,
    },
  ];

  let verdict, money_note, action;
  if (netGain <= 0) {
    verdict = "not_worth_paying";
    money_note = `yearly net after rail fees: ${"$" + netGain.toFixed(2)} against a ${feeMode === "monthly" ? "$" + fee.toFixed(2) + "/mo" : "$" + fee.toFixed(2) + " one-off"} fee - the funnel numbers do not carry the fee`;
    action = `skip the paid spot: take the free listing, and re-run this after your paid calls/day triple or your price moves (x402-price-anchor-fit)`;
  } else if (paybackDays !== null && paybackDays > 90) {
    verdict = "payback_slow";
    money_note = `payback ~${paybackDays} days, yearly net gain ${"$" + netGain.toFixed(2)} - real but slow; the directory's traffic mix will drift before you bank it`;
    action = `negotiate the fee down or ask for a category placement before paying, and re-check with x402-price-test-fit whether a price move carries the fee instead`;
  } else {
    verdict = "worth_paying";
    money_note = `yearly net gain ${"$" + netGain.toFixed(2)}${paybackDays !== null ? `, payback ~${paybackDays} days` : ``} at ${Math.round(conversions)} conversions/month - the fee pays for itself inside the year`;
    action = `pay for the listing, tag the link with a ref parameter you can track, and re-run this each quarter with your real numbers instead of the assumed CTR/conversion`;
  }

  const headline = `${feeMode === "monthly" ? "$" + fee.toFixed(2) + "/mo" : "$" + fee.toFixed(2)} listing on ${impressions.toLocaleString("en-US")} impressions/mo -> ${Math.round(conversions)} conversions/mo, break-even ${breakEvenConversions === Infinity ? "n/a" : breakEvenConversions + " calls"}, verdict ${verdict}`;

  return {
    snapshot_date: SNAP,
    listing_fee_usd: fee,
    fee_mode: feeMode,
    impressions_per_month: impressions,
    ctr_pct: v.ctr_pct,
    conv_pct: v.conv_pct,
    price_usd: price,
    rail_fee_pct: v.rail_fee_pct,
    conversions_per_month: conversions,
    gross_month_usd: grossMonth,
    net_month_usd: netMonth,
    cost_horizon_usd: costHorizon,
    net_gain_year_usd: netGain,
    break_even_conversions: breakEvenConversions,
    break_even_calls_per_day: breakEvenCallsPerDay,
    payback_days: paybackDays,
    checks,
    verdict,
    money_note,
    action,
    headline,
    formula_note:
      "conversions = impressions * CTR * paid-conversion; net = conversions * price * (1 - rail_fee); break-even calls = cost_horizon / (price * (1 - rail_fee)) over 12 months; payback = one_off fee / (net_month / 30). Anchors: sipiteno.com/x402-directories snapshot 2026-12-20 (paidbybots 4836, 402directory 2611, x402dash 500). verdict priority: not_worth_paying (net_gain_year <= 0), payback_slow (payback_days > 90), else worth_paying.",
  };
}

export const x402DirectoryListingRoiTool = {
  slug: "x402-directory-listing-roi",
  path: "/api/x402/x402-directory-listing-roi",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Directory Listing ROI",
  tags: ["x402", "pricing", "distribution", "roi"],
  description: "Use when you are deciding whether a paid x402 catalog listing is worth its fee: break-even conversions and calls/day, payback days for a one-off fee or yearly net gain for a monthly one, against your per-call price and rail overhead. Send listing_fee_usd=, fee_mode=, impressions_per_month=, ctr_pct=, conv_pct=, price_usd=, rail_fee_pct= to x402-directory-listing-roi. Deterministic math, no account, $0.002 on Base.",
  params: {
    listing_fee_usd: { description: "listing fee in USD, number, required" },
    fee_mode: { description: "one_off or monthly, required" },
    impressions_per_month: { description: "expected listing impressions per month, integer, required" },
    ctr_pct: { description: "click-through rate percent, 0.01-20, required" },
    conv_pct: { description: "share of clicks that become paid calls, percent 0.1-90, required" },
    price_usd: { description: "your per-call price in USD, number, required" },
    rail_fee_pct: { description: "rail overhead percent (facilitator + network), 0-50, optional, default 2" },
  },
  required: ["listing_fee_usd", "fee_mode", "impressions_per_month", "ctr_pct", "conv_pct", "price_usd"],
  exampleQuery: { listing_fee_usd: "25", fee_mode: "one_off", impressions_per_month: "20000", ctr_pct: "2", conv_pct: "10", price_usd: "0.002", rail_fee_pct: "2" },
  outputSchema: {
    type: "object",
    properties: {
      snapshot_date: { type: "string" },
      listing_fee_usd: { type: "number" },
      fee_mode: { type: "string" },
      impressions_per_month: { type: "number" },
      ctr_pct: { type: "number" },
      conv_pct: { type: "number" },
      price_usd: { type: "number" },
      rail_fee_pct: { type: "number" },
      conversions_per_month: { type: "number" },
      gross_month_usd: { type: "number" },
      net_month_usd: { type: "number" },
      cost_horizon_usd: { type: "number" },
      net_gain_year_usd: { type: "number" },
      break_even_conversions: { type: "number" },
      break_even_calls_per_day: { type: "number" },
      payback_days: { type: ["number", "null"] },
      checks: { type: "array", items: { type: "object" } },
      verdict: { type: "string" },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["snapshot_date", "listing_fee_usd", "fee_mode", "impressions_per_month", "ctr_pct", "conv_pct", "price_usd", "rail_fee_pct", "conversions_per_month", "gross_month_usd", "net_month_usd", "cost_horizon_usd", "net_gain_year_usd", "break_even_conversions", "break_even_calls_per_day", "payback_days", "checks", "verdict", "money_note", "action", "headline", "formula_note"],
  },
  outputExample: {
    snapshot_date: "2026-12-20",
    listing_fee_usd: 25,
    fee_mode: "one_off",
    impressions_per_month: 20000,
    ctr_pct: 2,
    conv_pct: 10,
    price_usd: 0.002,
    rail_fee_pct: 2,
    conversions_per_month: 40,
    gross_month_usd: 0.08,
    net_month_usd: 0.0784,
    cost_horizon_usd: 25,
    net_gain_year_usd: -24.06,
    break_even_conversions: 12756,
    break_even_calls_per_day: 35.43,
    payback_days: 9567,
    checks: [
      { check: "directory_size", pass: true, note: "snapshot 2026-12-20: paidbybots 4836 tools, 402directory 2611, x402dash 500 - your listing competes for attention inside that crowd, so a paid spot must earn more than the free baseline" },
      { check: "funnel_sanity", pass: true, note: "assumed CTR 2.00% and paid-call conversion 10.0% give 40 conversions/month from 20,000 impressions - realistic directory funnels sit near 1-5% CTR and 5-30% paid conversion" },
      { check: "rail_fee", pass: true, note: "rail overhead 2.0% of gross - facilitator + network costs; keep it under ~15% or the listing pays the rails, not you" },
      { check: "payback", pass: false, note: "one-off $25.00 needs ~9578 days to pay back - past a quarter the directory's traffic mix usually drifts first" },
    ],
    verdict: "not_worth_paying",
    money_note: "yearly net after rail fees: $-24.06 against a $25.00 one-off fee - the funnel numbers do not carry the fee",
    action: "skip the paid spot: take the free listing, and re-run this after your paid calls/day triple or your price moves (x402-price-anchor-fit)",
    headline: "$25.00 listing on 20,000 impressions/mo -> 40 conversions/mo, break-even 12756 calls, verdict not_worth_paying",
    formula_note: "conversions = impressions * CTR * paid-conversion; net = conversions * price * (1 - rail_fee); break-even calls = cost_horizon / (price * (1 - rail_fee)) over 12 months; payback = one_off fee / (net_month / 30). Anchors: sipiteno.com/x402-directories snapshot 2026-12-20 (paidbybots 4836, 402directory 2611, x402dash 500). verdict priority: not_worth_paying (net_gain_year <= 0), payback_slow (payback_days > 90), else worth_paying.",
  },
  validate(q) {
    const num = (k, opts = {}) => {
      const raw = q?.[k];
      const n = Number(raw);
      if (raw === undefined || raw === "" || !Number.isFinite(n)) return { ok: false, error: `missing_${k}`, hint: `send ${k}= as a number` };
      if (opts.int && !Number.isInteger(n)) return { ok: false, error: `bad_${k}`, hint: `${k} must be an integer` };
      if (opts.min !== undefined && n < opts.min) return { ok: false, error: `bad_${k}`, hint: `${k} must be >= ${opts.min}` };
      if (opts.max !== undefined && n > opts.max) return { ok: false, error: `bad_${k}`, hint: `${k} must be <= ${opts.max}` };
      return { ok: true, n };
    };
    const fee = num("listing_fee_usd", { min: 0.01, max: 100000 });
    if (!fee.ok) return fee;
    const mode = q?.fee_mode;
    if (mode !== "one_off" && mode !== "monthly") return { ok: false, error: "bad_fee_mode", hint: "fee_mode must be one_off or monthly" };
    const imp = num("impressions_per_month", { int: true, min: 1, max: 100000000 });
    if (!imp.ok) return imp;
    const ctr = num("ctr_pct", { min: 0.01, max: 20 });
    if (!ctr.ok) return ctr;
    const conv = num("conv_pct", { min: 0.1, max: 90 });
    if (!conv.ok) return conv;
    const price = num("price_usd", { min: 0.0001, max: 100 });
    if (!price.ok) return price;
    let rail = 2;
    const railRaw = q?.rail_fee_pct;
    if (railRaw !== undefined && railRaw !== "") {
      const r = Number(railRaw);
      if (!Number.isFinite(r) || r < 0 || r > 50) return { ok: false, error: "bad_rail_fee_pct", hint: "rail_fee_pct must be 0-50" };
      rail = r;
    }
    return { ok: true, value: { listing_fee_usd: fee.n, fee_mode: mode, impressions_per_month: imp.n, ctr_pct: ctr.n, conv_pct: conv.n, price_usd: price.n, rail_fee_pct: rail } };
  },
  run(v) {
    return listingRoi(v);
  },
};
