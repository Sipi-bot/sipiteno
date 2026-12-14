// x402-cdp-event-cost: Segment/CDP analog - per-event pricing punishes
// duplicate and unused events; the tool prices the event pipeline and shows
// what pruning saves, with a prune_events / sample_events / clean_pipeline verdict.

const round2 = (n) => Math.round(n * 100) / 100;
const fmt = (n) => n.toFixed(2);

const num = (x, d) => { const n = x === undefined || x === null || x === "" ? d : Number(x); return Number.isFinite(n) ? n : d; };

export function cdpEventCost(v = {}) {
  const events_bill_usd = round2((v.tracked_events_per_month / 10000) * v.price_per_10k_events_usd);
  const duplicate_pct = num(v.duplicate_pct, 8);
  const unused_events_pct = num(v.unused_events_pct, 20);
  const dest_count = Math.round(num(v.dest_count, 3));
  const per_dest_overhead_usd = num(v.per_dest_overhead_usd, 25);
  const duplicate_waste_usd = round2(events_bill_usd * (duplicate_pct / 100));
  const unused_waste_usd = round2(events_bill_usd * (unused_events_pct / 100));
  const dest_overhead_usd = round2(dest_count * per_dest_overhead_usd);
  const total_monthly_usd = round2(events_bill_usd + dest_overhead_usd);
  const wasted_share_pct = round2(((duplicate_waste_usd + unused_waste_usd) / total_monthly_usd) * 100);
  let verdict;
  if (wasted_share_pct >= 25) verdict = "prune_events";
  else if (wasted_share_pct >= 12) verdict = "sample_events";
  else verdict = "clean_pipeline";
  const wasted_usd = round2(duplicate_waste_usd + unused_waste_usd);
  const share = wasted_share_pct.toFixed(2);
  const copy = {
    prune_events: {
      money_note: `event cost: ${share}% of the bill is duplicate or unread events - you are paying full price for noise before anyone even asks for a volume discount`,
      headline: `prune_events: ${share}% of your ${fmt(total_monthly_usd)} USD/month event bill is waste - ${fmt(wasted_usd)} USD/month of pure noise`,
      action: `delete the unused events this week (${fmt(unused_waste_usd)} USD/mo back), dedupe at the source (${fmt(duplicate_waste_usd)} USD/mo back), then re-price the pipeline`,
    },
    sample_events: {
      money_note: `event cost: ${share}% of the bill is duplicate or unread - not fatal yet, but every new destination and every new event multiplies it`,
      headline: `sample_events: ${share}% of ${fmt(total_monthly_usd)} USD/month is waste - ${fmt(wasted_usd)} USD/month leaks through sampling gaps`,
      action: `sample the 3 highest-volume events at 10-20% and drop events with zero downstream readers - that alone recovers most of the ${fmt(wasted_usd)} USD/month`,
    },
    clean_pipeline: {
      money_note: `event cost: only ${share}% waste - the pipeline is clean, so the bill tracks real usage instead of junk`,
      headline: `clean_pipeline: just ${share}% of ${fmt(total_monthly_usd)} USD/month is waste - the event pipeline is tight`,
      action: `keep it: audit event usage quarterly and gate every new tracked event behind one owner and one downstream reader`,
    },
  };
  return {
    events_bill_usd,
    duplicate_waste_usd,
    unused_waste_usd,
    dest_overhead_usd,
    total_monthly_usd,
    wasted_share_pct,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

export const cdpEventCostTool = {
  slug: "x402-cdp-event-cost",
  path: "/api/x402/x402-cdp-event-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno CDP Event Cost",
  tags: ["agent-tools", "data", "cost"],
  description:
    "x402 CDP event cost: Per-event CDP pricing punishes duplicate and unused events. x402-cdp-event-cost prices the whole event pipeline - bill, duplicate waste, unused-event waste, per-destination overhead - and shows what pruning saves, returning prune_events / sample_events / clean_pipeline. Deterministic math, no account, $0.002 on Base. Params: tracked_events_per_month= (required), price_per_10k_events_usd= (required), duplicate_pct=, unused_events_pct=, dest_count=, per_dest_overhead_usd=.",
  params: {
    tracked_events_per_month: { description: "events tracked per month, integer >= 1000, required" },
    price_per_10k_events_usd: { description: "price per 10,000 events in USD, positive number, required" },
    duplicate_pct: { description: "duplicate events percent 0-60, default 8" },
    unused_events_pct: { description: "events with no downstream readers percent 0-60, default 20" },
    dest_count: { description: "number of destinations, integer >= 1, default 3" },
    per_dest_overhead_usd: { description: "overhead per destination in USD, number >= 0, default 25" },
  },
  required: ["tracked_events_per_month", "price_per_10k_events_usd"],
  exampleQuery: {
    tracked_events_per_month: "20000000",
    price_per_10k_events_usd: "0.8",
    duplicate_pct: "11",
    unused_events_pct: "28",
  },
  outputSchema: {
    type: "object",
    properties: {
      events_bill_usd: { type: "number" },
      duplicate_waste_usd: { type: "number" },
      unused_waste_usd: { type: "number" },
      dest_overhead_usd: { type: "number" },
      total_monthly_usd: { type: "number" },
      wasted_share_pct: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["events_bill_usd", "duplicate_waste_usd", "unused_waste_usd", "dest_overhead_usd", "total_monthly_usd", "wasted_share_pct", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
    events_bill_usd: 1600,
    duplicate_waste_usd: 176,
    unused_waste_usd: 448,
    dest_overhead_usd: 75,
    total_monthly_usd: 1675,
    wasted_share_pct: 37.25,
    verdict: "prune_events",
    money_note: "event cost: 37.25% of the bill is duplicate or unread events - you are paying full price for noise before anyone even asks for a volume discount",
    headline: "prune_events: 37.25% of your 1675.00 USD/month event bill is waste - 624.00 USD/month of pure noise",
    action: "delete the unused events this week (448.00 USD/mo back), dedupe at the source (176.00 USD/mo back), then re-price the pipeline",
  },
  validate(q = {}) {
    const rawTracked = q?.tracked_events_per_month;
    if (rawTracked === undefined || rawTracked === null || String(rawTracked).trim() === "") return { ok: false, error: "TRACKED_EVENTS_PER_MONTH_REQUIRED" };
    const tracked_events_per_month = Number(rawTracked);
    if (!Number.isInteger(tracked_events_per_month) || tracked_events_per_month < 1000) return { ok: false, error: "TRACKED_EVENTS_PER_MONTH_INVALID (INTEGER >= 1000)" };
    const rawPrice = q?.price_per_10k_events_usd;
    if (rawPrice === undefined || rawPrice === null || String(rawPrice).trim() === "") return { ok: false, error: "PRICE_PER_10K_EVENTS_USD_REQUIRED" };
    const price_per_10k_events_usd = Number(rawPrice);
    if (!Number.isFinite(price_per_10k_events_usd) || price_per_10k_events_usd <= 0) return { ok: false, error: "PRICE_PER_10K_EVENTS_USD_INVALID (POSITIVE NUMBER)" };
    const rawDup = q?.duplicate_pct;
    const duplicate_pct = rawDup === undefined || rawDup === null || rawDup === "" ? 8 : Number(rawDup);
    if (!Number.isFinite(duplicate_pct) || duplicate_pct < 0 || duplicate_pct > 60) return { ok: false, error: "DUPLICATE_PCT_INVALID (NUMBER 0-60)" };
    const rawUnused = q?.unused_events_pct;
    const unused_events_pct = rawUnused === undefined || rawUnused === null || rawUnused === "" ? 20 : Number(rawUnused);
    if (!Number.isFinite(unused_events_pct) || unused_events_pct < 0 || unused_events_pct > 60) return { ok: false, error: "UNUSED_EVENTS_PCT_INVALID (NUMBER 0-60)" };
    const rawDest = q?.dest_count;
    const dest_count = rawDest === undefined || rawDest === null || rawDest === "" ? 3 : Number(rawDest);
    if (!Number.isInteger(dest_count) || dest_count < 1) return { ok: false, error: "DEST_COUNT_INVALID (INTEGER >= 1)" };
    const rawOverhead = q?.per_dest_overhead_usd;
    const per_dest_overhead_usd = rawOverhead === undefined || rawOverhead === null || rawOverhead === "" ? 25 : Number(rawOverhead);
    if (!Number.isFinite(per_dest_overhead_usd) || per_dest_overhead_usd < 0) return { ok: false, error: "PER_DEST_OVERHEAD_USD_INVALID (NUMBER >= 0)" };
    return { ok: true, value: { tracked_events_per_month, price_per_10k_events_usd, duplicate_pct, unused_events_pct, dest_count, per_dest_overhead_usd } };
  },
  async run(v) {
    return cdpEventCost(v);
  },
};

export default cdpEventCostTool;
