// x402-agent-copyqa-cost: Grammarly Business-bill-shock analog for agentic
// economy - does a copy-QA tool subscription beat human proofreading? Human
// QA hours at current volume vs tool-reduced hours plus seat cost, with
// roll_out_tool / pilot_first / keep_human verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function copyQaCost(v) {
  const qa_hours = round2((v.words_per_month / 1000) * (v.minutes_per_1k_words / 60));
  const human_cost_usd = round2(qa_hours * v.hourly_rate_usd);
  const hours_after = round2(qa_hours * (1 - v.qa_reduction_pct / 100));
  const human_after_usd = round2(hours_after * v.hourly_rate_usd);
  const tool_cost_usd = round2(v.seats * v.seat_cost_usd);
  const net_saving_usd = round2(human_cost_usd - human_after_usd - tool_cost_usd);
  let verdict;
  if (net_saving_usd > 300) verdict = "roll_out_tool";
  else if (net_saving_usd > 0) verdict = "pilot_first";
  else verdict = "keep_human";
  const copy = {
    roll_out_tool: {
      money_note: "copy QA: the tool saves more than its seats cost at your volume - every month of delay is money left on the table",
      action: "roll seats out to everyone who ships customer-facing text and set the QA bar to tool-first",
    },
    pilot_first: {
      money_note: "copy QA: the math works but barely - prove it on one team before buying seats for all",
      action: "pilot with one content-heavy team for a month and re-score with their real numbers",
    },
    keep_human: {
      money_note: "copy QA: seats cost more than the human minutes they replace at your volume - keep people for now",
      action: "re-check when copy volume triples or seat prices drop; not worth it today",
    },
  };
  const headline = `${verdict}: net ${net_saving_usd.toFixed(2)} USD/month (${human_cost_usd.toFixed(2)} human now vs ${human_after_usd.toFixed(2)} + ${tool_cost_usd} seats)`;
  return {
    qa_hours,
    human_cost_usd,
    human_after_usd,
    tool_cost_usd,
    net_saving_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const copyQaCostTool = {
  slug: "x402-agent-copyqa-cost",
  path: "/api/x402/x402-agent-copyqa-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Copy QA Cost",
  tags: ["agent-tools", "ops", "cost"],
  description:
    "x402-agent-copyqa-cost: does a copy-QA tool beat human proofreading? Human QA minutes per 1k words x volume at your rate vs tool-reduced hours plus seat cost, returning net saving and roll_out_tool / pilot_first / keep_human. Params: words_per_month=, seats= (required), seat_cost_usd=, minutes_per_1k_words=, hourly_rate_usd=, qa_reduction_pct=. Deterministic math, no account, $0.002 on Base.",
  params: {
    words_per_month: { description: "customer-facing words shipped per month, required" },
    seats: { description: "tool seats needed, required" },
    seat_cost_usd: { description: "per-seat monthly price, default 15" },
    minutes_per_1k_words: { description: "human QA minutes per 1000 words, default 5" },
    hourly_rate_usd: { description: "reviewer hourly rate, default 45" },
    qa_reduction_pct: { description: "percent of QA hours the tool removes 0-100, default 60" },
  },
  required: ["words_per_month", "seats"],
  exampleQuery: {
    words_per_month: "80000",
    seats: "6",
    seat_cost_usd: "15",
    minutes_per_1k_words: "5",
    hourly_rate_usd: "45",
    qa_reduction_pct: "60",
  },
  outputSchema: { type: "object", properties: { qa_hours: { type: "number" }, human_cost_usd: { type: "number" }, human_after_usd: { type: "number" }, tool_cost_usd: { type: "number" }, net_saving_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "net_saving_usd", "human_cost_usd"] },
  outputExample: {
    qa_hours: 6.67,
    human_cost_usd: 300.15,
    human_after_usd: 120.15,
    tool_cost_usd: 90,
    net_saving_usd: 90,
    verdict: "pilot_first",
    money_note: "copy QA: the math works but barely - prove it on one team before buying seats for all",
    headline: "pilot_first: net 90.00 USD/month (300.15 human now vs 120.15 + 90 seats)",
    action: "pilot with one content-heavy team for a month and re-score with their real numbers",
  },
  validate(q) {
    const words_per_month = Number(q?.words_per_month);
    if (!Number.isFinite(words_per_month) || words_per_month < 1) return { ok: false, error: "WORDS_PER_MONTH_INVALID (number >= 1)" };
    const seats = Number(q.seats);
    if (!Number.isInteger(seats) || seats < 1) return { ok: false, error: "SEATS_INVALID (integer >= 1)" };
    const seat_cost_usd = q.seat_cost_usd !== undefined && q.seat_cost_usd !== "" ? Number(q.seat_cost_usd) : 15;
    if (!Number.isFinite(seat_cost_usd) || seat_cost_usd <= 0) return { ok: false, error: "SEAT_COST_USD_INVALID (positive number)" };
    const minutes_per_1k_words = q.minutes_per_1k_words !== undefined && q.minutes_per_1k_words !== "" ? Number(q.minutes_per_1k_words) : 5;
    if (!Number.isFinite(minutes_per_1k_words) || minutes_per_1k_words < 0) return { ok: false, error: "MINUTES_PER_1K_WORDS_INVALID (number >= 0)" };
    const hourly_rate_usd = q.hourly_rate_usd !== undefined && q.hourly_rate_usd !== "" ? Number(q.hourly_rate_usd) : 45;
    if (!Number.isFinite(hourly_rate_usd) || hourly_rate_usd <= 0) return { ok: false, error: "HOURLY_RATE_USD_INVALID (positive number)" };
    const qa_reduction_pct = q.qa_reduction_pct !== undefined && q.qa_reduction_pct !== "" ? Number(q.qa_reduction_pct) : 60;
    if (!Number.isFinite(qa_reduction_pct) || qa_reduction_pct < 0 || qa_reduction_pct > 100) return { ok: false, error: "QA_REDUCTION_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { words_per_month, seats, seat_cost_usd, minutes_per_1k_words, hourly_rate_usd, qa_reduction_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return copyQaCost(w.value);
  },
};

export default copyQaCostTool;
