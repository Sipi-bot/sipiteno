// x402-agent-webinar-cost: Zoom-Webinar-registration-bill-shock analog for
// agentic economy - what does one webinar attendee really cost? Registrants x
// price plus platform fee with no-show waste, returning fix_reminders /
// cap_registration / webinar_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function webinarCost(v) {
  const registration_cost_usd = round2(v.registrants * v.price_per_registrant_usd);
  const attendees = Math.round(v.registrants * (v.show_rate_pct / 100));
  const no_shows = v.registrants - attendees;
  const no_show_waste_usd = round2(no_shows * v.price_per_registrant_usd);
  const total_monthly_usd = round2(registration_cost_usd + v.platform_monthly_usd);
  const per_attendee_usd = round2(total_monthly_usd / Math.max(1, attendees));
  let verdict;
  if (v.show_rate_pct < 30) verdict = "fix_reminders";
  else if (no_show_waste_usd > 1000) verdict = "cap_registration";
  else verdict = "webinar_healthy";
  const copy = {
    fix_reminders: {
      money_note: "webinar: under a third of registrants show - the funnel leaks before the first slide",
      action: "add calendar holds and two reminders at 24 hours and 15 minutes before start",
    },
    cap_registration: {
      money_note: "webinar: over a thousand dollars of registration fees went to people who never showed up",
      action: "cap registrations to realistic capacity and spend the savings on reminder sequences that lift show rate",
    },
    webinar_healthy: {
      money_note: "webinar: show rate and cost per attendee are in a sane band",
      action: "no action needed; re-check for the next cohort",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month, ${per_attendee_usd.toFixed(2)} per attendee (${no_show_waste_usd.toFixed(2)} spent on ${no_shows} no-shows)`;
  return {
    registration_cost_usd,
    attendees,
    no_shows,
    no_show_waste_usd,
    total_monthly_usd,
    per_attendee_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const webinarCostTool = {
  slug: "x402-agent-webinar-cost",
  path: "/api/x402/x402-agent-webinar-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Webinar Cost",
  tags: ["agent-tools", "marketing", "cost"],
  description:
    "x402-agent-webinar-cost: what does one webinar attendee really cost? Registrants x price plus platform fee with no-show waste, returning cost per attendee and fix_reminders / cap_registration / webinar_healthy. Params: registrants= (required), price_per_registrant_usd=, show_rate_pct=, platform_monthly_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    registrants: { description: "registrants per webinar or month, required" },
    price_per_registrant_usd: { description: "price per registrant, default 0.35" },
    show_rate_pct: { description: "percent of registrants who attend 0-100, default 40" },
    platform_monthly_usd: { description: "webinar platform monthly fee, default 99" },
  },
  required: ["registrants"],
  exampleQuery: {
    registrants: "5000",
    price_per_registrant_usd: "0.35",
    show_rate_pct: "40",
    platform_monthly_usd: "99",
  },
  outputSchema: { type: "object", properties: { registration_cost_usd: { type: "number" }, attendees: { type: "number" }, no_shows: { type: "number" }, no_show_waste_usd: { type: "number" }, total_monthly_usd: { type: "number" }, per_attendee_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd", "per_attendee_usd"] },
  outputExample: {
    registration_cost_usd: 1750,
    attendees: 2000,
    no_shows: 3000,
    no_show_waste_usd: 1050,
    total_monthly_usd: 1849,
    per_attendee_usd: 0.92,
    verdict: "cap_registration",
    money_note: "webinar: over a thousand dollars of registration fees went to people who never showed up",
    headline: "cap_registration: 1849.00 USD/month, 0.92 per attendee (1050.00 spent on 3000 no-shows)",
    action: "cap registrations to realistic capacity and spend the savings on reminder sequences that lift show rate",
  },
  validate(q) {
    const registrants = Number(q?.registrants);
    if (!Number.isInteger(registrants) || registrants < 1) return { ok: false, error: "REGISTRANTS_INVALID (integer >= 1)" };
    const price_per_registrant_usd = q.price_per_registrant_usd !== undefined && q.price_per_registrant_usd !== "" ? Number(q.price_per_registrant_usd) : 0.35;
    if (!Number.isFinite(price_per_registrant_usd) || price_per_registrant_usd <= 0) return { ok: false, error: "PRICE_PER_REGISTRANT_USD_INVALID (positive number)" };
    const show_rate_pct = q.show_rate_pct !== undefined && q.show_rate_pct !== "" ? Number(q.show_rate_pct) : 40;
    if (!Number.isFinite(show_rate_pct) || show_rate_pct < 0 || show_rate_pct > 100) return { ok: false, error: "SHOW_RATE_PCT_INVALID (number 0-100)" };
    const platform_monthly_usd = q.platform_monthly_usd !== undefined && q.platform_monthly_usd !== "" ? Number(q.platform_monthly_usd) : 99;
    if (!Number.isFinite(platform_monthly_usd) || platform_monthly_usd < 0) return { ok: false, error: "PLATFORM_MONTHLY_USD_INVALID (number >= 0)" };
    return { ok: true, value: { registrants, price_per_registrant_usd, show_rate_pct, platform_monthly_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return webinarCost(w.value);
  },
};

export default webinarCostTool;
