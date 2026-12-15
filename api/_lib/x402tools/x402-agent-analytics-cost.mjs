// x402-agent-analytics-cost: Mixpanel/Amplitude analog for agentic economy -
// what does the analytics bill waste on MTU tiers and oversampled events?
// Returning sample_events / reset_mtu_tiers / analytics_healthy.

const round2 = (n) => Math.round(n * 100) / 100;

function analyticsCost(v) {
  const mtu_cost_usd = round2(v.mtus * v.per_mtu_usd);
  const event_cost_usd = round2((v.events_monthly / 1000000) * v.per_million_usd);
  const total_monthly_usd = round2(mtu_cost_usd + event_cost_usd);
  const sampled_savings_usd = round2(event_cost_usd * 0.5);
  const bot_waste_usd = round2(total_monthly_usd * (v.bot_pct / 100));
  let verdict;
  if (v.bot_pct > 25) verdict = "reset_mtu_tiers";
  else if (v.events_monthly > 20000000) verdict = "sample_events";
  else verdict = "analytics_healthy";
  const copy = {
    reset_mtu_tiers: {
      money_note: "analytics: a quarter or more of tracked users are bots and scrapers - every MTU tier you climb bills them forever",
      action: "filter known bot user agents before ingest and rebuild the MTU count, then renegotiate the tier",
    },
    sample_events: {
      money_note: "analytics: past 20M events per month the marginal event rarely changes a decision - half the volume samples cleanly",
      action: "sample high-volume low-value events at 50 percent and keep funnel-critical events at 100 percent",
    },
    analytics_healthy: {
      money_note: "analytics: MTU and event volume are inside a sane band",
      action: "no action needed; re-check when traffic doubles",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month on ${v.mtus.toLocaleString("en-US")} MTUs + ${(v.events_monthly / 1000000).toFixed(1)}M events (${bot_waste_usd.toFixed(2)} bot waste)`;
  return {
    mtu_cost_usd,
    event_cost_usd,
    total_monthly_usd,
    bot_waste_usd,
    sampled_savings_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const analyticsCostTool = {
  slug: "x402-agent-analytics-cost",
  path: "/api/x402/x402-agent-analytics-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Analytics Cost",
  tags: ["agent-tools", "infra", "cost"],
  description:
    "x402-agent-analytics-cost: what does the analytics bill waste on MTU tiers and oversampled events? MTUs x tier price plus event volume, returning sample_events / reset_mtu_tiers / analytics_healthy. Params: mtus=, events_monthly= (required), per_mtu_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    mtus: { description: "monthly tracked users, required" },
    events_monthly: { description: "events tracked per month, required" },
    per_mtu_usd: { description: "per-MTU cost USD, default 0.05" },
    per_million_usd: { description: "USD per 1M events, default 10" },
    bot_pct: { description: "estimated percent of tracked users that are bots, default 10" },
  },
  required: ["mtus", "events_monthly"],
  exampleQuery: {
    mtus: "120000",
    events_monthly: "30000000",
  },
  outputSchema: { type: "object", properties: { mtu_cost_usd: { type: "number" }, event_cost_usd: { type: "number" }, total_monthly_usd: { type: "number" }, bot_waste_usd: { type: "number" }, sampled_savings_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd"] },
  outputExample: {
    mtu_cost_usd: 6000,
    event_cost_usd: 300,
    total_monthly_usd: 6300,
    bot_waste_usd: 630,
    sampled_savings_usd: 150,
    verdict: "sample_events",
    money_note: "analytics: past 20M events per month the marginal event rarely changes a decision - half the volume samples cleanly",
    headline: "sample_events: 6300.00 USD/month on 120,000 MTUs + 30.0M events (630.00 bot waste)",
    action: "sample high-volume low-value events at 50 percent and keep funnel-critical events at 100 percent",
  },
  validate(q) {
    const mtus = Number(q?.mtus);
    if (!Number.isFinite(mtus) || mtus < 1) return { ok: false, error: "MTUS_INVALID (number >= 1)" };
    const events_monthly = Number(q?.events_monthly);
    if (!Number.isFinite(events_monthly) || events_monthly < 1) return { ok: false, error: "EVENTS_MONTHLY_INVALID (number >= 1)" };
    const per_mtu_usd = q.per_mtu_usd !== undefined && q.per_mtu_usd !== "" ? Number(q.per_mtu_usd) : 0.05;
    if (!Number.isFinite(per_mtu_usd) || per_mtu_usd <= 0) return { ok: false, error: "PER_MTU_USD_INVALID (positive number)" };
    const per_million_usd = q.per_million_usd !== undefined && q.per_million_usd !== "" ? Number(q.per_million_usd) : 10;
    if (!Number.isFinite(per_million_usd) || per_million_usd <= 0) return { ok: false, error: "PER_MILLION_USD_INVALID (positive number)" };
    const bot_pct = q.bot_pct !== undefined && q.bot_pct !== "" ? Number(q.bot_pct) : 10;
    if (!Number.isFinite(bot_pct) || bot_pct < 0 || bot_pct > 100) return { ok: false, error: "BOT_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { mtus, events_monthly, per_mtu_usd, per_million_usd, bot_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return analyticsCost(w.value);
  },
};

export default analyticsCostTool;
