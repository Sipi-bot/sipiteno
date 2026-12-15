// x402-realtime-connections-cost: realtime infra spend analyzer (Pusher/Ably
// analog). Splits your monthly bill into connection overage + message blocks,
// shows what a polling fallback saves and gives a verdict, returning
// add_polling_fallback / upgrade_plan / healthy.
//
// Poll-fallback assumption (deterministic, documented): 30% of low-value
// channels (presence indicators, ephemeral UI ticks) can be switched to plain
// HTTP polling without product damage, so poll-fallback savings = 30% of the
// message cost. The 30% is a fixed modeling constant, not measured traffic.

const round2 = (n) => Math.round(n * 100) / 100;

function realtimeCost(v) {
  const conn_overage_usd = round2(Math.max(0, v.peak_concurrent_connections - v.included_connections) * v.connection_overage_per_unit_usd);
  const message_blocks = Math.ceil(v.messages_month / 1000);
  const message_cost_usd = round2(message_blocks * v.message_block_price_usd);
  const total_monthly_usd = round2(v.plan_price_usd + conn_overage_usd + message_cost_usd);
  const POLL_FALLBACK_SHARE = 0.3; // documented: 30% of low-value channels to polling
  const poll_fallback_savings_usd = round2(message_cost_usd * POLL_FALLBACK_SHARE);
  const savings_pct = total_monthly_usd > 0 ? round2((poll_fallback_savings_usd / total_monthly_usd) * 100) : 0;
  let verdict;
  if (conn_overage_usd > v.plan_price_usd) verdict = "upgrade_plan";
  else if (savings_pct >= 10) verdict = "add_polling_fallback";
  else verdict = "healthy";
  const copy = {
    add_polling_fallback: {
      money_note: "realtime: messages dominate the bill - moving the documented 30% of low-value channels to polling cuts spend without touching the product",
      action: "add a polling fallback for presence and ephemeral channels this sprint, then re-run with the same numbers to confirm the savings landed",
    },
    upgrade_plan: {
      money_note: "realtime: connection overage costs more than the plan itself - the current tier is mispriced for your peak concurrency",
      action: "price the next tier up against this overage and re-run the tool with the new included_connections to see which side is cheaper",
    },
    healthy: {
      money_note: "realtime: plan, connections and messages are in balance",
      action: "no action needed; re-run monthly or whenever peak concurrency shifts",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd} USD/month = plan ${v.plan_price_usd} + conn overage ${conn_overage_usd} + messages ${message_cost_usd}; polling fallback saves ${poll_fallback_savings_usd} USD (${savings_pct}%)`;
  return {
    conn_overage_usd,
    message_blocks,
    message_cost_usd,
    total_monthly_usd,
    poll_fallback_savings_usd,
    savings_pct,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const realtimeConnectionsCostTool = {
  slug: "x402-realtime-connections-cost",
  path: "/api/x402/x402-realtime-connections-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Realtime Connections Cost",
  tags: ["agent-tools", "infra", "cost"],
  description:
    "x402-realtime-connections-cost: realtime infra spend analyzer - splits your Pusher/Ably-style bill into connection overage and message blocks, shows what a documented 30% polling fallback saves, and returns a verdict: add_polling_fallback / upgrade_plan / healthy. Params: peak_concurrent_connections=, included_connections=, connection_overage_per_unit_usd=, messages_month=, message_block_price_usd=, plan_price_usd= (all required). Deterministic math, no account, $0.002 on Base.",
  params: {
    peak_concurrent_connections: { description: "peak concurrent connections this month, required" },
    included_connections: { description: "connections included in the plan, required" },
    connection_overage_per_unit_usd: { description: "USD per connection over the included count, required" },
    messages_month: { description: "messages published per month, required" },
    message_block_price_usd: { description: "USD per 1k messages block, required" },
    plan_price_usd: { description: "fixed monthly plan price USD, required" },
  },
  required: ["peak_concurrent_connections", "included_connections", "connection_overage_per_unit_usd", "messages_month", "message_block_price_usd", "plan_price_usd"],
  exampleQuery: {
    peak_concurrent_connections: "12000",
    included_connections: "10000",
    connection_overage_per_unit_usd: "0.01",
    messages_month: "2500000",
    message_block_price_usd: "0.25",
    plan_price_usd: "49",
  },
  outputSchema: { type: "object", properties: { conn_overage_usd: { type: "number" }, message_blocks: { type: "integer" }, message_cost_usd: { type: "number" }, total_monthly_usd: { type: "number" }, poll_fallback_savings_usd: { type: "number" }, savings_pct: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd"] },
  outputExample: null, // filled below from a real run
  validate(q) {
    const peak_concurrent_connections = Number(q?.peak_concurrent_connections);
    if (!Number.isFinite(peak_concurrent_connections) || peak_concurrent_connections < 1) return { ok: false, error: "PEAK_CONCURRENT_CONNECTIONS_INVALID (number >= 1)" };
    const included_connections = Number(q?.included_connections);
    if (!Number.isFinite(included_connections) || included_connections < 0) return { ok: false, error: "INCLUDED_CONNECTIONS_INVALID (number >= 0)" };
    const connection_overage_per_unit_usd = Number(q?.connection_overage_per_unit_usd);
    if (!Number.isFinite(connection_overage_per_unit_usd) || connection_overage_per_unit_usd < 0) return { ok: false, error: "CONNECTION_OVERAGE_PER_UNIT_USD_INVALID (number >= 0)" };
    const messages_month = Number(q?.messages_month);
    if (!Number.isFinite(messages_month) || messages_month < 0) return { ok: false, error: "MESSAGES_MONTH_INVALID (number >= 0)" };
    const message_block_price_usd = Number(q?.message_block_price_usd);
    if (!Number.isFinite(message_block_price_usd) || message_block_price_usd < 0) return { ok: false, error: "MESSAGE_BLOCK_PRICE_USD_INVALID (number >= 0)" };
    const plan_price_usd = Number(q?.plan_price_usd);
    if (!Number.isFinite(plan_price_usd) || plan_price_usd <= 0) return { ok: false, error: "PLAN_PRICE_USD_INVALID (positive number)" };
    return { ok: true, value: { peak_concurrent_connections, included_connections, connection_overage_per_unit_usd, messages_month, message_block_price_usd, plan_price_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return realtimeCost(w.value);
  },
};

// OutputExample is computed by actually running the module with the
// exampleQuery - never invented.
realtimeConnectionsCostTool.outputExample = realtimeConnectionsCostTool.run(realtimeConnectionsCostTool.exampleQuery);

export default realtimeConnectionsCostTool;
