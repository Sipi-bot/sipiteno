// x402-agent-kb-cost: Notion/Confluence-bill-shock analog for agentic economy
// - what does the agent knowledge base cost? Seats plus monthly refresh labor
// against stale share, with automate_refresh / prune_stale / kb_healthy
// verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function knowledgeBaseCost(v) {
  const seat_cost_usd = round2(v.seats * v.seat_cost_usd);
  const refresh_cost_usd = round2(v.refresh_hours * v.hourly_rate_usd);
  const total_monthly_usd = round2(seat_cost_usd + refresh_cost_usd);
  const stale_pages = Math.round(v.pages * (v.stale_pct / 100));
  let verdict;
  if (refresh_cost_usd > 300) verdict = "automate_refresh";
  else if (v.stale_pct >= 40) verdict = "prune_stale";
  else verdict = "kb_healthy";
  const copy = {
    automate_refresh: {
      money_note: "knowledge base: human refresh hours cost more than the seats - people are re-typing what agents could re-check",
      action: "automate freshness checks and stale-flagging so humans only rewrite flagged pages",
    },
    prune_stale: {
      money_note: "knowledge base: four in ten pages are stale and every agent answer inherits the rot",
      action: "archive or merge the stale tail before adding new pages; a smaller live base answers better",
    },
    kb_healthy: {
      money_note: "knowledge base: cost is pocket change at this size and the content is fresh enough",
      action: "no action needed; re-check when pages or seats double",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month (${seat_cost_usd.toFixed(2)} seats + ${refresh_cost_usd.toFixed(2)} refresh, ${stale_pages} stale pages)`;
  return {
    seat_cost_usd,
    refresh_cost_usd,
    total_monthly_usd,
    stale_pages,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const knowledgeBaseCostTool = {
  slug: "x402-agent-kb-cost",
  path: "/api/x402/x402-agent-kb-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Knowledge Base Cost",
  tags: ["agent-tools", "ops", "cost"],
  description:
    "x402-agent-kb-cost: what does the agent knowledge base cost? Seats x price plus monthly refresh labor x rate against the stale-page share, returning automate_refresh / prune_stale / kb_healthy. Params: pages=, seats= (required), seat_cost_usd=, stale_pct=, refresh_hours=, hourly_rate_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    pages: { description: "live pages in the knowledge base, required" },
    seats: { description: "editor seats, required" },
    seat_cost_usd: { description: "per-seat monthly price, default 10" },
    stale_pct: { description: "percent of pages stale 0-100, default 40" },
    refresh_hours: { description: "human refresh hours per month, default 6" },
    hourly_rate_usd: { description: "editor hourly rate, default 50" },
  },
  required: ["pages", "seats"],
  exampleQuery: {
    pages: "1200",
    seats: "14",
    seat_cost_usd: "10",
    stale_pct: "40",
    refresh_hours: "6",
    hourly_rate_usd: "50",
  },
  outputSchema: { type: "object", properties: { seat_cost_usd: { type: "number" }, refresh_cost_usd: { type: "number" }, total_monthly_usd: { type: "number" }, stale_pages: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd", "stale_pages"] },
  outputExample: {
    seat_cost_usd: 140,
    refresh_cost_usd: 300,
    total_monthly_usd: 440,
    stale_pages: 480,
    verdict: "prune_stale",
    money_note: "knowledge base: four in ten pages are stale and every agent answer inherits the rot",
    headline: "prune_stale: 440.00 USD/month (140.00 seats + 300.00 refresh, 480 stale pages)",
    action: "archive or merge the stale tail before adding new pages; a smaller live base answers better",
  },
  validate(q) {
    const pages = Number(q?.pages);
    if (!Number.isInteger(pages) || pages < 1) return { ok: false, error: "PAGES_INVALID (integer >= 1)" };
    const seats = Number(q.seats);
    if (!Number.isInteger(seats) || seats < 1) return { ok: false, error: "SEATS_INVALID (integer >= 1)" };
    const seat_cost_usd = q.seat_cost_usd !== undefined && q.seat_cost_usd !== "" ? Number(q.seat_cost_usd) : 10;
    if (!Number.isFinite(seat_cost_usd) || seat_cost_usd <= 0) return { ok: false, error: "SEAT_COST_USD_INVALID (positive number)" };
    const stale_pct = q.stale_pct !== undefined && q.stale_pct !== "" ? Number(q.stale_pct) : 40;
    if (!Number.isFinite(stale_pct) || stale_pct < 0 || stale_pct > 100) return { ok: false, error: "STALE_PCT_INVALID (number 0-100)" };
    const refresh_hours = q.refresh_hours !== undefined && q.refresh_hours !== "" ? Number(q.refresh_hours) : 6;
    if (!Number.isFinite(refresh_hours) || refresh_hours < 0) return { ok: false, error: "REFRESH_HOURS_INVALID (number >= 0)" };
    const hourly_rate_usd = q.hourly_rate_usd !== undefined && q.hourly_rate_usd !== "" ? Number(q.hourly_rate_usd) : 50;
    if (!Number.isFinite(hourly_rate_usd) || hourly_rate_usd <= 0) return { ok: false, error: "HOURLY_RATE_USD_INVALID (positive number)" };
    return { ok: true, value: { pages, seats, seat_cost_usd, stale_pct, refresh_hours, hourly_rate_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return knowledgeBaseCost(w.value);
  },
};

export default knowledgeBaseCostTool;
