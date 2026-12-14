// x402-webhook-health-check: agents wire webhooks for payments
// and alerts and learn an endpoint is dead only after events are
// silently lost. Price the blind spot before it bites: expected
// lost events per day, revenue at risk per month, and whether
// your retry budget actually covers it. Offline arithmetic.
// Send events_per_day=, value_per_event=, missed_pct= (0..100,
// endpoint failure rate), retries= (default 3, each retry
// recovers the same share the endpoint normally succeeds).
// $0.002 USDC on Base.
// Preview at /api/x402/x402-webhook-health-check-preview.

export const webhookHealthCheckTool = {
  slug: "x402-webhook-health-check",
  path: "/api/x402/x402-webhook-health-check",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Webhook Health Check",
  tags: ["agents", "payments", "webhooks"],
  description:
    "Price a dead webhook before it happens: expected lost events per day, revenue at risk per month, and whether your retry budget covers it. Offline arithmetic. Send events_per_day=, value_per_event=, missed_pct=, retries=. $0.002 USDC on Base. Preview at /api/x402/x402-webhook-health-check-preview.",
  params: {
    events_per_day: { description: "webhook events per day" },
    value_per_event: { description: "value of one event, default 1" },
    missed_pct: { description: "endpoint failure rate, 0..100, default 1" },
    retries: { description: "retry attempts, default 3" },
  },
  required: ["events_per_day"],
  exampleQuery: { events_per_day: "500", value_per_event: "5", missed_pct: "1", retries: "3" },
  outputSchema: { type: "object", properties: { lost_per_month: { type: "number" }, "events_per_day": { "type": "number" }, "missed_pct": { "type": "number" }, "retries": { "type": "number" }, "final_missed_pct": { "type": "number" }, "lost_per_day": { "type": "number" }, "risk_per_month_usd": { "type": "number" }, "money_note": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "events_per_day": 500,
      "missed_pct": 1,
      "retries": 3,
      "final_missed_pct": 0,
      "lost_per_day": 0.000005,
      "lost_per_month": 0.00015,
      "risk_per_month_usd": 0,
      "money_note": "500/day at 1% failure with 3 retries: 0.00015 events lost per month, $0 at risk",
      "action": "retry budget covers this failure rate, but log every final miss: 100% silent loss is how incidents stay invisible"
    },
  validate(q) {
    if (q?.events_per_day === undefined) return { ok: false, error: "events_per_day_required" };
    const events = Number(q.events_per_day);
    if (!Number.isFinite(events) || events < 0) return { ok: false, error: "events_per_day_invalid" };
    const missed = q?.missed_pct === undefined ? 1 : Number(q.missed_pct);
    if (!Number.isFinite(missed) || missed < 0 || missed > 100) return { ok: false, error: "missed_pct_invalid" };
    return { ok: true, value: {
      events,
      value_per_event: Math.max(0, Number(q?.value_per_event) || 1),
      missed_pct: missed,
      retries: Math.min(10, Math.max(0, Math.round(Number(q?.retries) || 3))),
    } };
  },
  async run(v) {
    const events = Number(v.events ?? v.events_per_day);
    const value_per_event = v.value_per_event !== undefined && v.value_per_event !== "" ? Math.max(0, Number(v.value_per_event)) : 1;
    const missed_pct = v.missed_pct !== undefined && v.missed_pct !== "" ? Number(v.missed_pct) : 1;
    const retries = Math.min(10, Math.max(0, Math.round(v.retries !== undefined && v.retries !== "" ? Number(v.retries) : 3)));
    const r = Math.pow(missed_pct / 100, retries + 1);
    const lost_per_day = events * r;
    const lost_per_month = Math.round(lost_per_day * 30 * 1000000) / 1000000;
    const risk_per_month = Math.round(lost_per_month * value_per_event * 100) / 100;
    const uncovered = risk_per_month > 0 && lost_per_month > 0;
    return { ok: true, result: {
      events_per_day: events,
      missed_pct,
      retries,
      final_missed_pct: Math.round(r * 1000000) / 1000000,
      lost_per_day: Math.round(lost_per_day * 1000000) / 1000000,
      lost_per_month,
      risk_per_month_usd: risk_per_month,
      money_note: `${events}/day at ${missed_pct}% failure with ${retries} retries: ${lost_per_month} events lost per month, $${risk_per_month} at risk`,
      action: uncovered
        ? `add a dead-man switch: poll the endpoint or check last-delivery every hour, each silent month costs $${risk_per_month}`
        : "retry budget covers this failure rate, but log every final miss: 100% silent loss is how incidents stay invisible",
    } };
  },
};
