// x402-agent-recruiting-cost: LinkedIn-Recruiter-seat-bill-shock analog for
// agentic economy - what does one hire cost through the recruiting stack?
// Seats x price plus sourcing hours with ignored-outreach waste, returning
// rewrite_outreach / drop_recruiter_seats / hiring_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function recruitingCost(v) {
  const seat_total_usd = round2(v.seats * v.seat_cost_usd);
  const sourcing_labor_usd = round2(v.hires_per_month * v.recruiter_hours_per_hire * v.hourly_rate_usd);
  const ignored_waste_usd = round2(sourcing_labor_usd * (v.ignored_pct / 100));
  const total_monthly_usd = round2(seat_total_usd + sourcing_labor_usd);
  const per_hire_usd = round2(total_monthly_usd / v.hires_per_month);
  let verdict;
  if (v.ignored_pct >= 70) verdict = "rewrite_outreach";
  else if (per_hire_usd > 3000) verdict = "drop_recruiter_seats";
  else verdict = "hiring_healthy";
  const copy = {
    rewrite_outreach: {
      money_note: "recruiting: seven in ten outreach messages get no reply - recruiter hours burn on templates nobody pre-tested",
      action: "A/B the outreach templates on small batches and keep only messages that clear a 25 percent reply rate",
    },
    drop_recruiter_seats: {
      money_note: "recruiting: cost per hire passed three thousand - seats plus sourcing hours rival an agency fee",
      action: "downgrade to a single shared seat and let the agent source and pre-screen before any human touch",
    },
    hiring_healthy: {
      money_note: "recruiting: cost per hire and outreach reply rate are in a sane band",
      action: "no action needed; re-check when the hiring plan changes",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month for ${v.hires_per_month} hires (${per_hire_usd.toFixed(2)} per hire, ${ignored_waste_usd.toFixed(2)} of sourcing time spent on ignored outreach)`;
  return {
    seat_total_usd,
    sourcing_labor_usd,
    ignored_waste_usd,
    total_monthly_usd,
    per_hire_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const recruitingCostTool = {
  slug: "x402-agent-recruiting-cost",
  path: "/api/x402/x402-agent-recruiting-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Recruiting Cost",
  tags: ["agent-tools", "hr", "cost"],
  description:
    "x402-agent-recruiting-cost: what does one hire cost through the recruiting stack? Recruiter seats x price plus sourcing hours with ignored-outreach waste, returning cost per hire and rewrite_outreach / drop_recruiter_seats / hiring_healthy. Params: seats=, hires_per_month= (required), seat_cost_usd=, ignored_pct=, recruiter_hours_per_hire=, hourly_rate_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    seats: { description: "recruiter seats, required" },
    hires_per_month: { description: "hires closed per month, required" },
    seat_cost_usd: { description: "per-seat monthly price, default 170" },
    ignored_pct: { description: "percent of outreach that gets no reply 0-100, default 70" },
    recruiter_hours_per_hire: { description: "sourcing hours per hire, default 20" },
    hourly_rate_usd: { description: "recruiter hourly rate, default 35" },
  },
  required: ["seats", "hires_per_month"],
  exampleQuery: {
    seats: "4",
    hires_per_month: "6",
    seat_cost_usd: "170",
    ignored_pct: "70",
    recruiter_hours_per_hire: "20",
    hourly_rate_usd: "35",
  },
  outputSchema: { type: "object", properties: { seat_total_usd: { type: "number" }, sourcing_labor_usd: { type: "number" }, ignored_waste_usd: { type: "number" }, total_monthly_usd: { type: "number" }, per_hire_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd", "per_hire_usd"] },
  outputExample: {
    seat_total_usd: 680,
    sourcing_labor_usd: 4200,
    ignored_waste_usd: 2940,
    total_monthly_usd: 4880,
    per_hire_usd: 813.33,
    verdict: "rewrite_outreach",
    money_note: "recruiting: seven in ten outreach messages get no reply - recruiter hours burn on templates nobody pre-tested",
    headline: "rewrite_outreach: 4880.00 USD/month for 6 hires (813.33 per hire, 2940.00 of sourcing time spent on ignored outreach)",
    action: "A/B the outreach templates on small batches and keep only messages that clear a 25 percent reply rate",
  },
  validate(q) {
    const seats = Number(q?.seats);
    if (!Number.isInteger(seats) || seats < 1) return { ok: false, error: "SEATS_INVALID (integer >= 1)" };
    const hires_per_month = Number(q.hires_per_month);
    if (!Number.isInteger(hires_per_month) || hires_per_month < 1) return { ok: false, error: "HIRES_PER_MONTH_INVALID (integer >= 1)" };
    const seat_cost_usd = q.seat_cost_usd !== undefined && q.seat_cost_usd !== "" ? Number(q.seat_cost_usd) : 170;
    if (!Number.isFinite(seat_cost_usd) || seat_cost_usd <= 0) return { ok: false, error: "SEAT_COST_USD_INVALID (positive number)" };
    const ignored_pct = q.ignored_pct !== undefined && q.ignored_pct !== "" ? Number(q.ignored_pct) : 70;
    if (!Number.isFinite(ignored_pct) || ignored_pct < 0 || ignored_pct > 100) return { ok: false, error: "IGNORED_PCT_INVALID (number 0-100)" };
    const recruiter_hours_per_hire = q.recruiter_hours_per_hire !== undefined && q.recruiter_hours_per_hire !== "" ? Number(q.recruiter_hours_per_hire) : 20;
    if (!Number.isFinite(recruiter_hours_per_hire) || recruiter_hours_per_hire <= 0) return { ok: false, error: "RECRUITER_HOURS_PER_HIRE_INVALID (positive number)" };
    const hourly_rate_usd = q.hourly_rate_usd !== undefined && q.hourly_rate_usd !== "" ? Number(q.hourly_rate_usd) : 35;
    if (!Number.isFinite(hourly_rate_usd) || hourly_rate_usd <= 0) return { ok: false, error: "HOURLY_RATE_USD_INVALID (positive number)" };
    return { ok: true, value: { seats, hires_per_month, seat_cost_usd, ignored_pct, recruiter_hours_per_hire, hourly_rate_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return recruitingCost(w.value);
  },
};

export default recruitingCostTool;
