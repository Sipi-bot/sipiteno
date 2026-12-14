// x402-agent-time-tracking-cost: Toggl/Harvest-billable-leakage analog for
// agentic economy - how much billable agency time never reaches an invoice?
// Tracked hours x billable share x unbilled share x hourly rate, returning
// bill_weekly / prune_nonbillable / time_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;
const round1 = (n) => Math.round(n * 10) / 10;

function timeTrackingCost(v) {
  const billable_hours = round1(v.tracked_hours * (v.billable_pct / 100));
  const leaked_hours = round1(billable_hours * (v.unbilled_pct / 100));
  const leaked_usd = round2(leaked_hours * v.hourly_rate_usd);
  let verdict;
  if (v.unbilled_pct > 20) verdict = "bill_weekly";
  else if (v.billable_pct < 50) verdict = "prune_nonbillable";
  else verdict = "time_healthy";
  const copy = {
    bill_weekly: {
      money_note: "time: more than a fifth of billable work never reaches an invoice - it evaporates between the timesheet and the bill",
      action: "invoice weekly and flag any tracked-but-unbilled hours older than 14 days before they age out",
    },
    prune_nonbillable: {
      money_note: "time: under half of tracked hours are billable - admin and internal meetings are eating the margin",
      action: "cap internal meetings and route admin work to fixed-fee retainers so tracked hours stay billable",
    },
    time_healthy: {
      money_note: "time: billable share is high and unbilled leakage is under control",
      action: "no action needed; re-check when the team or client mix changes",
    },
  };
  const headline = `${verdict}: ${leaked_hours} unbilled hours worth ${leaked_usd.toFixed(2)} USD leaked (${v.unbilled_pct} percent of ${billable_hours} billable hours at ${v.hourly_rate_usd.toFixed(2)} per hour)`;
  return {
    billable_hours,
    leaked_hours,
    leaked_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const timeTrackingCostTool = {
  slug: "x402-agent-time-tracking-cost",
  path: "/api/x402/x402-agent-time-tracking-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Time Tracking Cost",
  tags: ["agent-tools", "finance", "cost"],
  description:
    "x402-agent-time-tracking-cost: how much billable agency time never reaches an invoice? Tracked hours x billable share x unbilled share at hourly rate, returning leaked USD and bill_weekly / prune_nonbillable / time_healthy. Params: tracked_hours=, hourly_rate_usd= (required), billable_pct=, unbilled_pct=. Deterministic math, no account, $0.002 on Base.",
  params: {
    tracked_hours: { description: "tracked hours per month, required" },
    hourly_rate_usd: { description: "blended hourly rate, required" },
    billable_pct: { description: "percent of tracked hours billable 0-100, default 65" },
    unbilled_pct: { description: "percent of billable hours never invoiced 0-100, default 15" },
  },
  required: ["tracked_hours", "hourly_rate_usd"],
  exampleQuery: {
    tracked_hours: "600",
    hourly_rate_usd: "75",
    billable_pct: "65",
    unbilled_pct: "22",
  },
  outputSchema: { type: "object", properties: { billable_hours: { type: "number" }, leaked_hours: { type: "number" }, leaked_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "leaked_usd", "leaked_hours"] },
  outputExample: {
    billable_hours: 390,
    leaked_hours: 85.8,
    leaked_usd: 6435,
    verdict: "bill_weekly",
    money_note: "time: more than a fifth of billable work never reaches an invoice - it evaporates between the timesheet and the bill",
    headline: "bill_weekly: 85.8 unbilled hours worth 6435.00 USD leaked (22 percent of 390 billable hours at 75.00 per hour)",
    action: "invoice weekly and flag any tracked-but-unbilled hours older than 14 days before they age out",
  },
  validate(q) {
    const tracked_hours = Number(q?.tracked_hours);
    if (!Number.isInteger(tracked_hours) || tracked_hours < 1) return { ok: false, error: "TRACKED_HOURS_INVALID (integer >= 1)" };
    const hourly_rate_usd = Number(q.hourly_rate_usd);
    if (!Number.isFinite(hourly_rate_usd) || hourly_rate_usd <= 0) return { ok: false, error: "HOURLY_RATE_USD_INVALID (positive number)" };
    const billable_pct = q.billable_pct !== undefined && q.billable_pct !== "" ? Number(q.billable_pct) : 65;
    if (!Number.isFinite(billable_pct) || billable_pct < 0 || billable_pct > 100) return { ok: false, error: "BILLABLE_PCT_INVALID (number 0-100)" };
    const unbilled_pct = q.unbilled_pct !== undefined && q.unbilled_pct !== "" ? Number(q.unbilled_pct) : 15;
    if (!Number.isFinite(unbilled_pct) || unbilled_pct < 0 || unbilled_pct > 100) return { ok: false, error: "UNBILLED_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { tracked_hours, hourly_rate_usd, billable_pct, unbilled_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return timeTrackingCost(w.value);
  },
};

export default timeTrackingCostTool;
