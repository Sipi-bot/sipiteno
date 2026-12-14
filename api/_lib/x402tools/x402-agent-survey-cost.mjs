// x402-agent-survey-cost: SurveyMonkey-response-bill-shock analog for agentic
// economy - what does one completed survey response cost? Responses x price
// plus seats with partial-response waste, returning shorten_survey /
// drop_premium_tier / survey_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function surveyCost(v) {
  const response_cost_usd = round2(v.responses_per_month * v.price_per_response_usd);
  const partial_waste_usd = round2(response_cost_usd * (v.partial_pct / 100));
  const seat_total_usd = round2(v.seats * v.seat_cost_usd);
  const total_monthly_usd = round2(response_cost_usd + seat_total_usd);
  const complete_responses = Math.max(1, Math.round(v.responses_per_month * (1 - v.partial_pct / 100)));
  const per_complete_response_usd = round2(total_monthly_usd / complete_responses);
  let verdict;
  if (v.partial_pct >= 40) verdict = "shorten_survey";
  else if (total_monthly_usd > 500) verdict = "drop_premium_tier";
  else verdict = "survey_healthy";
  const copy = {
    shorten_survey: {
      money_note: "survey: two in five responses are partial - full price is paid for answers nobody can use",
      action: "cut the survey to one screen and pay only on completed responses where the plan allows",
    },
    drop_premium_tier: {
      money_note: "survey: response fees dwarf seat pricing - premium per-response tiers are the whole bill",
      action: "cap collection on the free tier and route overflow months to per-project plans",
    },
    survey_healthy: {
      money_note: "survey: cost per completed response is healthy at this volume",
      action: "no action needed; re-check when volume or pricing changes",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month, ${per_complete_response_usd.toFixed(2)} per completed response (${partial_waste_usd.toFixed(2)} wasted on partials)`;
  return {
    response_cost_usd,
    partial_waste_usd,
    seat_total_usd,
    complete_responses,
    total_monthly_usd,
    per_complete_response_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const surveyCostTool = {
  slug: "x402-agent-survey-cost",
  path: "/api/x402/x402-agent-survey-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Survey Cost",
  tags: ["agent-tools", "research", "cost"],
  description:
    "x402-agent-survey-cost: what does one completed survey response cost? Responses x per-response price plus seats with partial-response waste, returning cost per completed response and shorten_survey / drop_premium_tier / survey_healthy. Params: responses_per_month= (required), price_per_response_usd=, seats=, seat_cost_usd=, partial_pct=. Deterministic math, no account, $0.002 on Base.",
  params: {
    responses_per_month: { description: "responses collected per month, required" },
    price_per_response_usd: { description: "price per response, default 0.5" },
    seats: { description: "survey platform seats, default 3" },
    seat_cost_usd: { description: "per-seat monthly price, default 30" },
    partial_pct: { description: "percent partial responses 0-100, default 25" },
  },
  required: ["responses_per_month"],
  exampleQuery: {
    responses_per_month: "8000",
    price_per_response_usd: "0.5",
    seats: "3",
    seat_cost_usd: "30",
    partial_pct: "25",
  },
  outputSchema: { type: "object", properties: { response_cost_usd: { type: "number" }, partial_waste_usd: { type: "number" }, seat_total_usd: { type: "number" }, complete_responses: { type: "number" }, total_monthly_usd: { type: "number" }, per_complete_response_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd", "per_complete_response_usd"] },
  outputExample: {
    response_cost_usd: 4000,
    partial_waste_usd: 1000,
    seat_total_usd: 90,
    complete_responses: 6000,
    total_monthly_usd: 4090,
    per_complete_response_usd: 0.68,
    verdict: "drop_premium_tier",
    money_note: "survey: response fees dwarf seat pricing - premium per-response tiers are the whole bill",
    headline: "drop_premium_tier: 4090.00 USD/month, 0.68 per completed response (1000.00 wasted on partials)",
    action: "cap collection on the free tier and route overflow months to per-project plans",
  },
  validate(q) {
    const responses_per_month = Number(q?.responses_per_month);
    if (!Number.isInteger(responses_per_month) || responses_per_month < 1) return { ok: false, error: "RESPONSES_PER_MONTH_INVALID (integer >= 1)" };
    const price_per_response_usd = q.price_per_response_usd !== undefined && q.price_per_response_usd !== "" ? Number(q.price_per_response_usd) : 0.5;
    if (!Number.isFinite(price_per_response_usd) || price_per_response_usd <= 0) return { ok: false, error: "PRICE_PER_RESPONSE_USD_INVALID (positive number)" };
    const seats = q.seats !== undefined && q.seats !== "" ? Number(q.seats) : 3;
    if (!Number.isInteger(seats) || seats < 1) return { ok: false, error: "SEATS_INVALID (integer >= 1)" };
    const seat_cost_usd = q.seat_cost_usd !== undefined && q.seat_cost_usd !== "" ? Number(q.seat_cost_usd) : 30;
    if (!Number.isFinite(seat_cost_usd) || seat_cost_usd <= 0) return { ok: false, error: "SEAT_COST_USD_INVALID (positive number)" };
    const partial_pct = q.partial_pct !== undefined && q.partial_pct !== "" ? Number(q.partial_pct) : 25;
    if (!Number.isFinite(partial_pct) || partial_pct < 0 || partial_pct > 100) return { ok: false, error: "PARTIAL_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { responses_per_month, price_per_response_usd, seats, seat_cost_usd, partial_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return surveyCost(w.value);
  },
};

export default surveyCostTool;
