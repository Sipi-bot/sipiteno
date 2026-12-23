// x402-facilitator-outage-cost: x402-facilitator-check probes whether the
// facilitator answers today, but no tool prices what an outage costs - when
// the facilitator is down every paid call fails and the seller eats the
// revenue risk. This prices it: calls land uniformly across the month, so
// downtime share x paid calls x average price = gross at risk; the retry
// recovery share comes back, the rest is net lost. Then the redundancy call:
// a backup facilitator's monthly cost vs the net loss.
// Pure math, no network. $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;

export function outageVerdict(net_lost, redundant_cost) {
  if (net_lost >= redundant_cost * 3) return "add_backup_facilitator";
  if (net_lost >= redundant_cost) return "add_retry_queue_first";
  return "single_facilitator_fine";
}

export function outageCost({ calls_per_month, avg_price_usd, facilitator_uptime_pct, retry_success_pct, redundant_facilitator_cost_usd } = {}) {
  const calls = Number(calls_per_month);
  const price = Number(avg_price_usd);
  const uptime = Number(facilitator_uptime_pct);
  const retryPct = retry_success_pct === undefined ? 40 : Number(retry_success_pct);
  const backupCost = redundant_facilitator_cost_usd === undefined ? 30 : Number(redundant_facilitator_cost_usd);

  const downtime_share_pct = r2(100 - uptime);
  const downtime_hours = r2(((100 - uptime) / 100) * 730);
  const calls_at_risk = Math.round((calls * (100 - uptime)) / 100);
  const gross_at_risk = r2(calls_at_risk * price);
  const recovered_via_retry = r2((gross_at_risk * retryPct) / 100);
  const net_lost = r2(gross_at_risk - recovered_via_retry);
  const backup_payback_x = r2(net_lost / backupCost);
  const verdict = outageVerdict(net_lost, backupCost);

  const copy = {
    add_backup_facilitator: {
      money_note: "outage cost: the facilitator being down is not an alert, it is a revenue hole - at this call volume the net loss clears the backup facilitator bill several times over, so redundancy pays for itself every month it is needed",
      headline: `add_backup_facilitator: ${downtime_share_pct}% downtime (${downtime_hours}h/mo) puts ${calls_at_risk} paid calls / ${gross_at_risk.toFixed(2)} USD gross at risk - retry recovery ${retryPct}% leaves ${net_lost.toFixed(2)} USD/mo net lost, backup at ${backupCost.toFixed(2)} USD/mo pays for itself ${backup_payback_x}x`,
      action: "wire a second facilitator behind the 402 wall and drain the retry queue - re-run when call volume, price or the facilitator's uptime history shifts",
    },
    add_retry_queue_first: {
      money_note: "outage cost: the outage hurts but not enough to justify full redundancy - a retry queue that lifts the recovery share is the cheaper fix for this loss size",
      headline: `add_retry_queue_first: ${downtime_share_pct}% downtime (${downtime_hours}h/mo) puts ${calls_at_risk} paid calls / ${gross_at_risk.toFixed(2)} USD gross at risk - retry recovery ${retryPct}% leaves ${net_lost.toFixed(2)} USD/mo net lost, backup at ${backupCost.toFixed(2)} USD/mo pays for itself only ${backup_payback_x}x`,
      action: "build the retry queue first - every 10 points of extra recovery share saves money without a second facilitator; add redundancy only when call volume or price pushes net loss past 3x the backup bill",
    },
    single_facilitator_fine: {
      money_note: "outage cost: at this volume the facilitator outage is a rounding error, not a revenue hole - redundancy would bill more than the downtime loses",
      headline: `single_facilitator_fine: ${downtime_share_pct}% downtime (${downtime_hours}h/mo) puts ${calls_at_risk} paid calls / ${gross_at_risk.toFixed(2)} USD gross at risk - net ${net_lost.toFixed(2)} USD/mo lost, below the ${backupCost.toFixed(2)} USD/mo backup bill`,
      action: "stay on one facilitator and re-run after the call volume triples or the price per call rises - the math flips fast at scale",
    },
  };

  return {
    downtime_share_pct,
    downtime_hours,
    calls_at_risk,
    gross_at_risk,
    recovered_via_retry,
    net_lost,
    backup_payback_x,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const outageCostTool = {
  slug: "x402-facilitator-outage-cost",
  path: "/api/x402/x402-facilitator-outage-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Facilitator Outage Cost",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402 facilitator outage cost calculator: x402-facilitator-check probes whether the facilitator answers; x402-facilitator-outage-cost prices what an outage costs - downtime share x paid calls x avg price = gross at risk, retry recovery comes back, the rest is net lost vs a backup facilitator's monthly bill. Verdicts add_backup_facilitator / add_retry_queue_first / single_facilitator_fine. Pure math. $0.002 on Base",
  params: {
    calls_per_month: { description: "paid calls per month through the facilitator, required, integer >= 1" },
    avg_price_usd: { description: "average price per paid call in USD, required, number > 0" },
    facilitator_uptime_pct: { description: "facilitator uptime percentage, 0-100 exclusive, required, e.g. 99.9" },
    retry_success_pct: { description: "share of failed calls that succeed on retry after recovery, 0-100, default 40" },
    redundant_facilitator_cost_usd: { description: "monthly cost of running a backup facilitator, USD >= 0, default 30" },
  },
  required: ["calls_per_month", "avg_price_usd", "facilitator_uptime_pct"],
  exampleQuery: {
    calls_per_month: "500000",
    avg_price_usd: "0.15",
    facilitator_uptime_pct: "99.2",
    retry_success_pct: "40",
    redundant_facilitator_cost_usd: "30",
  },
  outputSchema: {
    type: "object",
    properties: {
      downtime_share_pct: { type: "number" },
      downtime_hours: { type: "number" },
      calls_at_risk: { type: "number" },
      gross_at_risk: { type: "number" },
      recovered_via_retry: { type: "number" },
      net_lost: { type: "number" },
      backup_payback_x: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["downtime_share_pct", "downtime_hours", "calls_at_risk", "gross_at_risk", "recovered_via_retry", "net_lost", "backup_payback_x", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
    downtime_share_pct: 0.8,
    downtime_hours: 5.84,
    calls_at_risk: 4000,
    gross_at_risk: 600,
    recovered_via_retry: 240,
    net_lost: 360,
    backup_payback_x: 12,
    verdict: "add_backup_facilitator",
    money_note: "outage cost: the facilitator being down is not an alert, it is a revenue hole - at this call volume the net loss clears the backup facilitator bill several times over, so redundancy pays for itself every month it is needed",
    headline: "add_backup_facilitator: 0.8% downtime (5.84h/mo) puts 4000 paid calls / 600.00 USD gross at risk - retry recovery 40% leaves 360.00 USD/mo net lost, backup at 30.00 USD/mo pays for itself 12x",
    action: "wire a second facilitator behind the 402 wall and drain the retry queue - re-run when call volume, price or the facilitator's uptime history shifts",
  },
  validate(q) {
    if (q?.calls_per_month === undefined || String(q.calls_per_month).trim() === "") return { ok: false, error: "CALLS_PER_MONTH_REQUIRED" };
    const calls = Number(q.calls_per_month);
    if (!Number.isInteger(calls) || calls < 1) return { ok: false, error: "CALLS_PER_MONTH_INVALID (INTEGER >= 1)" };
    if (q?.avg_price_usd === undefined || String(q.avg_price_usd).trim() === "") return { ok: false, error: "AVG_PRICE_USD_REQUIRED" };
    const price = Number(q.avg_price_usd);
    if (!Number.isFinite(price) || price <= 0) return { ok: false, error: "AVG_PRICE_USD_INVALID (POSITIVE NUMBER)" };
    if (q?.facilitator_uptime_pct === undefined || String(q.facilitator_uptime_pct).trim() === "") return { ok: false, error: "FACILITATOR_UPTIME_PCT_REQUIRED" };
    const uptime = Number(q.facilitator_uptime_pct);
    if (!Number.isFinite(uptime) || uptime <= 0 || uptime >= 100) return { ok: false, error: "FACILITATOR_UPTIME_PCT_INVALID (NUMBER 0 < X < 100)" };
    const retryRaw = q.retry_success_pct;
    if (retryRaw !== undefined && String(retryRaw).trim() !== "") {
      const retry = Number(retryRaw);
      if (!Number.isFinite(retry) || retry < 0 || retry > 100) return { ok: false, error: "RETRY_SUCCESS_PCT_INVALID (NUMBER 0-100)" };
    }
    const backupRaw = q.redundant_facilitator_cost_usd;
    if (backupRaw !== undefined && String(backupRaw).trim() !== "") {
      const backup = Number(backupRaw);
      if (!Number.isFinite(backup) || backup < 0) return { ok: false, error: "REDUNDANT_FACILITATOR_COST_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    return { ok: true, value: {
      calls_per_month: calls,
      avg_price_usd: price,
      facilitator_uptime_pct: uptime,
      retry_success_pct: retryRaw === undefined || String(retryRaw).trim() === "" ? 40 : Number(retryRaw),
      redundant_facilitator_cost_usd: backupRaw === undefined || String(backupRaw).trim() === "" ? 30 : Number(backupRaw),
    } };
  },
  async run(v) {
    return outageCost(v);
  },
};

export default outageCostTool;
