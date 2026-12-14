// x402-agent-standup-cost: Geekbot-async-standup analog for agentic economy -
// what does the daily live standup cost in developer hours vs async check-ins?
// Devs x minutes x rate x days against an async tool subscription, returning
// switch_async / keep_live / standup_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function standupCost(v) {
  const live_standup_cost_usd = round2(v.devs * (v.standup_minutes / 60) * v.hourly_rate_usd * v.days);
  const async_labor_usd = round2(v.devs * (v.async_minutes / 60) * v.hourly_rate_usd * v.days);
  const async_total_usd = round2(async_labor_usd + v.tool_monthly_usd);
  const saved_usd = round2(live_standup_cost_usd - async_total_usd);
  const per_dev_month_usd = round2(live_standup_cost_usd / v.devs);
  let verdict;
  if (v.devs <= 4) verdict = "keep_live";
  else if (saved_usd >= 1000) verdict = "switch_async";
  else verdict = "standup_healthy";
  const copy = {
    switch_async: {
      money_note: "standup: the team burns thousands in live standup hours while async answers cost a fraction",
      action: "move the daily update to async written check-ins and keep one live session weekly for blockers",
    },
    keep_live: {
      money_note: "standup: the team is small enough that live sync is cheaper than another subscription",
      action: "keep the live standup and skip the async tool until the team passes five engineers",
    },
    standup_healthy: {
      money_note: "standup: async conversion already captured the available savings",
      action: "no action needed; re-check when the team grows",
    },
  };
  const headline = `${verdict}: live standups cost ${live_standup_cost_usd.toFixed(2)} USD/month, async would be ${async_total_usd.toFixed(2)} - saving ${saved_usd.toFixed(2)} across ${v.devs} devs`;
  return {
    live_standup_cost_usd,
    async_total_usd,
    saved_usd,
    per_dev_month_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const standupCostTool = {
  slug: "x402-agent-standup-cost",
  path: "/api/x402/x402-agent-standup-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Standup Cost",
  tags: ["agent-tools", "people", "cost"],
  description:
    "x402-agent-standup-cost: what does the daily live standup cost in developer hours vs async written check-ins? Devs x minutes x rate x days against an async subscription, returning monthly waste and switch_async / keep_live / standup_healthy. Params: devs= (required), standup_minutes=, hourly_rate_usd=, days=, async_minutes=, tool_monthly_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    devs: { description: "developers attending standups, required" },
    standup_minutes: { description: "minutes per live standup, default 15" },
    hourly_rate_usd: { description: "developer hourly rate, default 50" },
    days: { description: "standup days per month, default 20" },
    async_minutes: { description: "minutes per async check-in, default 3" },
    tool_monthly_usd: { description: "async standup tool price, default 49" },
  },
  required: ["devs"],
  exampleQuery: { devs: "15", standup_minutes: "15", hourly_rate_usd: "50", days: "20", async_minutes: "3", tool_monthly_usd: "49" },
  outputSchema: { type: "object", properties: { live_standup_cost_usd: { type: "number" }, async_total_usd: { type: "number" }, saved_usd: { type: "number" }, per_dev_month_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "live_standup_cost_usd", "saved_usd"] },
  outputExample: {
    live_standup_cost_usd: 3750,
    async_total_usd: 799,
    saved_usd: 2951,
    per_dev_month_usd: 250,
    verdict: "switch_async",
    money_note: "standup: the team burns thousands in live standup hours while async answers cost a fraction",
    headline: "switch_async: live standups cost 3750.00 USD/month, async would be 799.00 - saving 2951.00 across 15 devs",
    action: "move the daily update to async written check-ins and keep one live session weekly for blockers",
  },
  validate(q) {
    const devs = Number(q?.devs);
    if (!Number.isInteger(devs) || devs < 1) return { ok: false, error: "DEVS_INVALID (integer >= 1)" };
    const standup_minutes = q.standup_minutes !== undefined && q.standup_minutes !== "" ? Number(q.standup_minutes) : 15;
    if (!Number.isFinite(standup_minutes) || standup_minutes <= 0) return { ok: false, error: "STANDUP_MINUTES_INVALID (positive number)" };
    const hourly_rate_usd = q.hourly_rate_usd !== undefined && q.hourly_rate_usd !== "" ? Number(q.hourly_rate_usd) : 50;
    if (!Number.isFinite(hourly_rate_usd) || hourly_rate_usd <= 0) return { ok: false, error: "HOURLY_RATE_USD_INVALID (positive number)" };
    const days = q.days !== undefined && q.days !== "" ? Number(q.days) : 20;
    if (!Number.isInteger(days) || days < 1 || days > 31) return { ok: false, error: "DAYS_INVALID (integer 1-31)" };
    const async_minutes = q.async_minutes !== undefined && q.async_minutes !== "" ? Number(q.async_minutes) : 3;
    if (!Number.isFinite(async_minutes) || async_minutes <= 0) return { ok: false, error: "ASYNC_MINUTES_INVALID (positive number)" };
    const tool_monthly_usd = q.tool_monthly_usd !== undefined && q.tool_monthly_usd !== "" ? Number(q.tool_monthly_usd) : 49;
    if (!Number.isFinite(tool_monthly_usd) || tool_monthly_usd < 0) return { ok: false, error: "TOOL_MONTHLY_USD_INVALID (number >= 0)" };
    return { ok: true, value: { devs, standup_minutes, hourly_rate_usd, days, async_minutes, tool_monthly_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return standupCost(w.value);
  },
};

export default standupCostTool;
