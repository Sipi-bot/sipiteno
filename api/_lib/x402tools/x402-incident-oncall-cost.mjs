// x402-incident-oncall-cost: before an agent keeps humans on the pager,
// price the on-call burn the PagerDuty way - incidents per month times mean
// minutes to resolve times responders per incident, with an after-hours share
// that bills at 1.5x. One call answers "what does this pager cost monthly and
// what does automating 35% of it save": healthy / watch_burn / automate_now.
// Pure math, no network. $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;

export function oncallVerdict(cost_per_incident) {
  if (cost_per_incident >= 150) return "automate_now";
  if (cost_per_incident >= 40) return "watch_burn";
  return "healthy";
}

export function oncallCost({ incidents_per_month, mean_minutes_to_resolve, responder_hourly_usd, responders_per_incident, after_hours_pct } = {}) {
  const incidents = Number(incidents_per_month);
  const minutes = Number(mean_minutes_to_resolve);
  const hourly = Number(responder_hourly_usd);
  const responders = Number(responders_per_incident) || 2;
  const ah = Number(after_hours_pct);
  const afterHoursPct = Number.isFinite(ah) ? ah : 50;

  const baseHoursRaw = (incidents * minutes * responders) / 60;
  const after_hours_h = r2(baseHoursRaw * (afterHoursPct / 100));
  const total_cost = r2(baseHoursRaw * (1 - afterHoursPct / 100) * hourly + after_hours_h * hourly * 1.5);
  const cost_per_incident = r2(total_cost / incidents);
  const automation_win_usd = r2(total_cost * 0.35);
  const verdict = oncallVerdict(cost_per_incident);

  const copy = {
    healthy: {
      money_note: "on-call cost: the pager is priced like PagerDuty prices downtime - humans times minutes times hourly rate - and this burn stays small per incident, so keep the humans but log the number monthly",
      headline: `healthy: ${incidents} incidents cost ${total_cost.toFixed(2)} USD/month (${cost_per_incident.toFixed(2)} per incident) - the pager is cheap enough`,
      action: "keep the current rota; re-run quarterly and watch cost_per_incident - the moment it crosses 40 USD automate the noisiest runbook",
    },
    watch_burn: {
      money_note: "on-call cost: the pager is priced like PagerDuty prices downtime - humans times minutes times hourly rate - and this burn is a visible monthly line item an agent could shrink",
      headline: `watch_burn: ${incidents} incidents cost ${total_cost.toFixed(2)} USD/month (${cost_per_incident.toFixed(2)} per incident) - workable, not cheap`,
      action: "automate the top repeat incident class first - resolving 35% of these automatically returns roughly " + automation_win_usd.toFixed(2) + " USD/month",
    },
    automate_now: {
      money_note: "on-call cost: the pager is priced like PagerDuty prices downtime - humans times minutes times hourly rate - and here each incident burns more than a day of engineer time, so the automation pays for itself immediately",
      headline: `automate_now: ${incidents} incidents cost ${total_cost.toFixed(2)} USD/month (${cost_per_incident.toFixed(2)} per incident) - the pager outruns its value`,
      action: "ship an agent that auto-resolves the routine classes now - 35% automation saves roughly " + automation_win_usd.toFixed(2) + " USD/month at this burn rate",
    },
  };

  return {
    base_hours: r2(baseHoursRaw),
    after_hours_h,
    total_cost,
    cost_per_incident,
    automation_win_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const oncallCostTool = {
  slug: "x402-incident-oncall-cost",
  path: "/api/x402/x402-incident-oncall-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Incident On-Call Cost",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402 incident oncall cost calculator: Before an agent keeps humans on the pager, x402-incident-oncall-cost prices monthly on-call burn PagerDuty-style: incidents x mean minutes x responders x hourly, after-hours share billed at 1.5x. Returns total_cost, cost_per_incident, automation_win_usd, healthy / watch_burn / automate_now. Pure math, no network. $0.002 on Base. Params: incidents_per_month=, mean_minutes_to_resolve=, responder_hourly_usd= (required), responders_per_incident=, after_hours_pct=.",
  params: {
    incidents_per_month: { description: "incidents paged per month, required, integer >= 1" },
    mean_minutes_to_resolve: { description: "mean resolution time in minutes, required, number > 0" },
    responder_hourly_usd: { description: "responder hourly rate in USD, required, > 0" },
    responders_per_incident: { description: "people pulled into each incident, default 2, integer >= 1" },
    after_hours_pct: { description: "share of hours falling after hours, 0-100, default 50; billed at 1.5x" },
  },
  required: ["incidents_per_month", "mean_minutes_to_resolve", "responder_hourly_usd"],
  exampleQuery: {
    incidents_per_month: "12",
    mean_minutes_to_resolve: "45",
    responder_hourly_usd: "70",
    responders_per_incident: "2",
    after_hours_pct: "50",
  },
  outputSchema: {
    type: "object",
    properties: {
      base_hours: { type: "number" },
      after_hours_h: { type: "number" },
      total_cost: { type: "number" },
      cost_per_incident: { type: "number" },
      automation_win_usd: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["base_hours", "after_hours_h", "total_cost", "cost_per_incident", "automation_win_usd", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "base_hours": 18,
      "after_hours_h": 9,
      "total_cost": 1575,
      "cost_per_incident": 131.25,
      "automation_win_usd": 551.25,
      "verdict": "watch_burn",
      "money_note": "on-call cost: the pager is priced like PagerDuty prices downtime - humans times minutes times hourly rate - and this burn is a visible monthly line item an agent could shrink",
      "headline": "watch_burn: 12 incidents cost 1575.00 USD/month (131.25 per incident) - workable, not cheap",
      "action": "automate the top repeat incident class first - resolving 35% of these automatically returns roughly 551.25 USD/month"
    },
  validate(q) {
    if (q?.incidents_per_month === undefined || String(q.incidents_per_month).trim() === "") return { ok: false, error: "INCIDENTS_PER_MONTH_REQUIRED" };
    const incidents = Number(q.incidents_per_month);
    if (!Number.isInteger(incidents) || incidents < 1) return { ok: false, error: "INCIDENTS_PER_MONTH_INVALID (INTEGER >= 1)" };
    if (q.mean_minutes_to_resolve === undefined || String(q.mean_minutes_to_resolve).trim() === "") return { ok: false, error: "MEAN_MINUTES_TO_RESOLVE_REQUIRED" };
    const minutes = Number(q.mean_minutes_to_resolve);
    if (!Number.isFinite(minutes) || minutes <= 0) return { ok: false, error: "MEAN_MINUTES_TO_RESOLVE_INVALID (NUMBER > 0)" };
    if (q.responder_hourly_usd === undefined || String(q.responder_hourly_usd).trim() === "") return { ok: false, error: "RESPONDER_HOURLY_USD_REQUIRED" };
    const hourly = Number(q.responder_hourly_usd);
    if (!Number.isFinite(hourly) || hourly <= 0) return { ok: false, error: "RESPONDER_HOURLY_USD_INVALID (POSITIVE NUMBER)" };
    const respondersRaw = q.responders_per_incident;
    if (respondersRaw !== undefined && String(respondersRaw).trim() !== "") {
      const responders = Number(respondersRaw);
      if (!Number.isInteger(responders) || responders < 1) return { ok: false, error: "RESPONDERS_PER_INCIDENT_INVALID (INTEGER >= 1)" };
    }
    const ahRaw = q.after_hours_pct;
    if (ahRaw !== undefined && String(ahRaw).trim() !== "") {
      const ah = Number(ahRaw);
      if (!Number.isFinite(ah) || ah < 0 || ah > 100) return { ok: false, error: "AFTER_HOURS_PCT_INVALID (NUMBER 0-100)" };
    }
    return { ok: true, value: {
      incidents_per_month: incidents,
      mean_minutes_to_resolve: minutes,
      responder_hourly_usd: hourly,
      responders_per_incident: respondersRaw === undefined || String(respondersRaw).trim() === "" ? 2 : Number(respondersRaw),
      after_hours_pct: ahRaw === undefined || String(ahRaw).trim() === "" ? 50 : Number(ahRaw),
    } };
  },
  async run(v) {
    return oncallCost(v);
  },
};

export default oncallCostTool;
