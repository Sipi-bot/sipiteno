// x402-agent-status-page-cost: Statuspage/Instatus-bill-shock analog for
// agentic economy - what does incident communication cost? Platform fee plus
// notification labor per incident against affected customers, with
// template_updates / right_size_plan / status_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function statusPageCost(v) {
  const comms_hours = round2(v.incidents_per_month * (v.notify_minutes / 60));
  const comms_cost_usd = round2(comms_hours * v.hourly_rate_usd);
  const total_monthly_usd = round2(v.platform_monthly_usd + comms_cost_usd);
  const per_incident_usd = v.incidents_per_month > 0 ? round2(total_monthly_usd / v.incidents_per_month) : null;
  let verdict;
  if (comms_cost_usd > 300) verdict = "template_updates";
  else if (v.platform_monthly_usd > 499) verdict = "right_size_plan";
  else verdict = "status_healthy";
  const copy = {
    template_updates: {
      money_note: "status page: human minutes on incident updates cost more than the tool - each incident is re-writing the same message",
      action: "pre-write update templates per incident severity and post them with one command",
    },
    right_size_plan: {
      money_note: "status page: the plan fee passed five hundred - you are paying subscriber-tier prices for an audience this size",
      action: "downgrade to the tier that fits current subscribers and re-score after the next incident",
    },
    status_healthy: {
      money_note: "status page: incident communication is pocket change at this volume",
      action: "no action needed; re-check when incidents or subscribers grow",
    },
  };
  const headline = per_incident_usd === null
    ? `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month`
    : `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month, ${per_incident_usd.toFixed(2)} USD/incident`;
  return {
    comms_hours,
    comms_cost_usd,
    total_monthly_usd,
    per_incident_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const statusPageCostTool = {
  slug: "x402-agent-status-page-cost",
  path: "/api/x402/x402-agent-status-page-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Status Page Cost",
  tags: ["agent-tools", "ops", "cost"],
  description:
    "x402-agent-status-page-cost: what does incident communication cost? Status platform fee plus notification minutes per incident x rate, returning per-incident USD and template_updates / right_size_plan / status_healthy. Params: incidents_per_month=, subscribers= (required), platform_monthly_usd=, notify_minutes=, hourly_rate_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    incidents_per_month: { description: "incidents posted per month, required" },
    subscribers: { description: "status page subscribers, required" },
    platform_monthly_usd: { description: "status page monthly fee, default 99" },
    notify_minutes: { description: "human minutes per incident update, default 8" },
    hourly_rate_usd: { description: "communicator hourly rate, default 60" },
  },
  required: ["incidents_per_month", "subscribers"],
  exampleQuery: {
    incidents_per_month: "12",
    subscribers: "1200",
    platform_monthly_usd: "99",
    notify_minutes: "8",
    hourly_rate_usd: "60",
  },
  outputSchema: { type: "object", properties: { comms_hours: { type: "number" }, comms_cost_usd: { type: "number" }, total_monthly_usd: { type: "number" }, per_incident_usd: { type: ["number", "null"] }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd"] },
  outputExample: {
    comms_hours: 1.6,
    comms_cost_usd: 96,
    total_monthly_usd: 195,
    per_incident_usd: 16.25,
    verdict: "status_healthy",
    money_note: "status page: incident communication is pocket change at this volume",
    headline: "status_healthy: 195.00 USD/month, 16.25 USD/incident",
    action: "no action needed; re-check when incidents or subscribers grow",
  },
  validate(q) {
    const incidents_per_month = Number(q?.incidents_per_month);
    if (!Number.isInteger(incidents_per_month) || incidents_per_month < 0) return { ok: false, error: "INCIDENTS_PER_MONTH_INVALID (integer >= 0)" };
    const subscribers = Number(q.subscribers);
    if (!Number.isInteger(subscribers) || subscribers < 0) return { ok: false, error: "SUBSCRIBERS_INVALID (integer >= 0)" };
    const platform_monthly_usd = q.platform_monthly_usd !== undefined && q.platform_monthly_usd !== "" ? Number(q.platform_monthly_usd) : 99;
    if (!Number.isFinite(platform_monthly_usd) || platform_monthly_usd < 0) return { ok: false, error: "PLATFORM_MONTHLY_USD_INVALID (number >= 0)" };
    const notify_minutes = q.notify_minutes !== undefined && q.notify_minutes !== "" ? Number(q.notify_minutes) : 8;
    if (!Number.isFinite(notify_minutes) || notify_minutes < 0) return { ok: false, error: "NOTIFY_MINUTES_INVALID (number >= 0)" };
    const hourly_rate_usd = q.hourly_rate_usd !== undefined && q.hourly_rate_usd !== "" ? Number(q.hourly_rate_usd) : 60;
    if (!Number.isFinite(hourly_rate_usd) || hourly_rate_usd <= 0) return { ok: false, error: "HOURLY_RATE_USD_INVALID (positive number)" };
    return { ok: true, value: { incidents_per_month, subscribers, platform_monthly_usd, notify_minutes, hourly_rate_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return statusPageCost(w.value);
  },
};

export default statusPageCostTool;
