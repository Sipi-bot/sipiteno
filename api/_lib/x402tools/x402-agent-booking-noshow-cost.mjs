// x402-agent-booking-noshow-cost: Calendly analog for agentic economy - what
// do no-show appointments actually cost? Appointments x avg value x no-show
// rate, returning require_deposit / add_reminders / booking_healthy.

const round2 = (n) => Math.round(n * 100) / 100;

function bookingNoShow(v) {
  const revenue_potential_usd = round2(v.appointments_monthly * v.avg_value_usd);
  const noshow_waste_usd = round2(revenue_potential_usd * (v.no_show_pct / 100));
  let verdict;
  if (v.no_show_pct > 15) verdict = "require_deposit";
  else if (v.no_show_pct > 8) verdict = "add_reminders";
  else verdict = "booking_healthy";
  const copy = {
    require_deposit: {
      money_note: "bookings: past 15 percent no-show the calendar is a donation line - deposits recover the slot value",
      action: "switch high-value slots to card-on-file with a small no-show fee and measure the rate for two weeks",
    },
    add_reminders: {
      money_note: "bookings: the no-show band where reminders pay for themselves within the first week",
      action: "add a 24h and 1h reminder with a one-tap confirm link before spending money on deposits",
    },
    booking_healthy: {
      money_note: "bookings: no-show rate is in a sane band for the model",
      action: "no action needed; re-check when volume doubles",
    },
  };
  const headline = `${verdict}: ${noshow_waste_usd.toFixed(2)} USD/month lost to no-shows (${v.appointments_monthly.toLocaleString("en-US")} appointments at ${v.avg_value_usd.toFixed(2)} USD, ${v.no_show_pct} percent no-show)`;
  return {
    revenue_potential_usd,
    noshow_waste_usd,
    waste_pct: v.no_show_pct,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const bookingNoShowTool = {
  slug: "x402-agent-booking-noshow-cost",
  path: "/api/x402/x402-agent-booking-noshow-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Booking NoShow Cost",
  tags: ["agent-tools", "infra", "cost"],
  description:
    "x402-agent-booking-noshow-cost: what do no-show appointments actually cost? Appointments x avg value x no-show rate, returning require_deposit / add_reminders / booking_healthy. Params: appointments_monthly=, avg_value_usd= (required), no_show_pct=. Deterministic math, no account, $0.002 on Base.",
  params: {
    appointments_monthly: { description: "booked appointments per month, required" },
    avg_value_usd: { description: "average value of one appointment in USD, required" },
    no_show_pct: { description: "percent of appointments that no-show, default 12" },
  },
  required: ["appointments_monthly", "avg_value_usd"],
  exampleQuery: {
    appointments_monthly: "200",
    avg_value_usd: "80",
    no_show_pct: "12",
  },
  outputSchema: { type: "object", properties: { revenue_potential_usd: { type: "number" }, noshow_waste_usd: { type: "number" }, waste_pct: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "noshow_waste_usd"] },
  outputExample: {
    revenue_potential_usd: 16000,
    noshow_waste_usd: 1920,
    waste_pct: 12,
    verdict: "add_reminders",
    money_note: "bookings: the no-show band where reminders pay for themselves within the first week",
    headline: "add_reminders: 1920.00 USD/month lost to no-shows (200 appointments at 80.00 USD, 12 percent no-show)",
    action: "add a 24h and 1h reminder with a one-tap confirm link before spending money on deposits",
  },
  validate(q) {
    const appointments_monthly = Number(q?.appointments_monthly);
    if (!Number.isFinite(appointments_monthly) || appointments_monthly < 1) return { ok: false, error: "APPOINTMENTS_MONTHLY_INVALID (number >= 1)" };
    const avg_value_usd = Number(q?.avg_value_usd);
    if (!Number.isFinite(avg_value_usd) || avg_value_usd <= 0) return { ok: false, error: "AVG_VALUE_USD_INVALID (positive number)" };
    const no_show_pct = q.no_show_pct !== undefined && q.no_show_pct !== "" ? Number(q.no_show_pct) : 12;
    if (!Number.isFinite(no_show_pct) || no_show_pct < 0 || no_show_pct > 100) return { ok: false, error: "NO_SHOW_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { appointments_monthly, avg_value_usd, no_show_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return bookingNoShow(w.value);
  },
};

export default bookingNoShowTool;
