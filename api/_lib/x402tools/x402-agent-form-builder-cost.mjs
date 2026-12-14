// x402-agent-form-builder-cost: Typeform/Jotform-bill-shock analog for
// agentic economy - what do form responses cost an agent funnel? Platform
// fee over completed responses with spam waste and completed-value ROI, with
// move_up / cap_responses / forms_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function formBuilderCost(v) {
  const completed_responses = Math.round(v.responses_per_month * (v.completion_pct / 100));
  const wasted_responses = Math.round(v.responses_per_month * (v.spam_pct / 100));
  const per_completed_usd = completed_responses > 0 ? round2(v.platform_monthly_usd / completed_responses) : null;
  const completed_value_usd = round2(completed_responses * v.value_per_completed_response_usd);
  const roi_multiple = v.value_per_completed_response_usd > 0 && completed_responses > 0 ? round2(completed_value_usd / v.platform_monthly_usd) : null;
  let verdict;
  if (per_completed_usd !== null && per_completed_usd > 1) verdict = "move_up";
  else if (v.spam_pct > 10) verdict = "cap_responses";
  else verdict = "forms_healthy";
  const copy = {
    move_up: {
      money_note: "forms: each completed response costs more than a dollar at this volume - the plan tier is fighting the funnel",
      action: "move to volume pricing or self-host the form layer; per-response cost should fall with scale, not rise",
    },
    cap_responses: {
      money_note: "forms: more than a tenth of responses are junk - spam is paying for your plan tier",
      action: "add bot filtering and a submit cap per source before paying for another tier of junk",
    },
    forms_healthy: {
      money_note: "forms: the platform cost per completed response is healthy at this volume",
      action: "no action needed; re-check when response volume doubles or the vendor reprices",
    },
  };
  const headline = roi_multiple === null
    ? `${verdict}: ${v.platform_monthly_usd.toFixed(2)} USD/month, ${per_completed_usd === null ? "?" : per_completed_usd.toFixed(2)} USD/completed response`
    : `${verdict}: ${v.platform_monthly_usd.toFixed(2)} USD/month, ${per_completed_usd.toFixed(2)} USD/completed response, ${roi_multiple.toFixed(2)}x value`;
  return {
    completed_responses,
    wasted_responses,
    per_completed_usd,
    completed_value_usd,
    roi_multiple,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const formBuilderCostTool = {
  slug: "x402-agent-form-builder-cost",
  path: "/api/x402/x402-agent-form-builder-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Form Builder Cost",
  tags: ["agent-tools", "growth", "cost"],
  description:
    "x402-agent-form-builder-cost: what do form responses cost an agent funnel? Platform fee spread over completed responses after completion and spam rates, with completed-value ROI and move_up / cap_responses / forms_healthy. Params: responses_per_month=, forms= (required), platform_monthly_usd=, completion_pct=, spam_pct=, value_per_completed_response_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    responses_per_month: { description: "form responses per month, required" },
    forms: { description: "active forms, required" },
    platform_monthly_usd: { description: "form platform monthly fee, default 25" },
    completion_pct: { description: "completion percent 0-100, default 65" },
    spam_pct: { description: "spam/junk percent 0-100, default 5" },
    value_per_completed_response_usd: { description: "revenue value of one completed response, default 0" },
  },
  required: ["responses_per_month", "forms"],
  exampleQuery: {
    responses_per_month: "5000",
    forms: "8",
    platform_monthly_usd: "89",
    completion_pct: "65",
    spam_pct: "5",
    value_per_completed_response_usd: "2",
  },
  outputSchema: { type: "object", properties: { completed_responses: { type: "number" }, wasted_responses: { type: "number" }, per_completed_usd: { type: ["number", "null"] }, completed_value_usd: { type: "number" }, roi_multiple: { type: ["number", "null"] }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "per_completed_usd"] },
  outputExample: {
    completed_responses: 3250,
    wasted_responses: 250,
    per_completed_usd: 0.03,
    completed_value_usd: 6500,
    roi_multiple: 73.03,
    verdict: "forms_healthy",
    money_note: "forms: the platform cost per completed response is healthy at this volume",
    headline: "forms_healthy: 89.00 USD/month, 0.03 USD/completed response, 73.03x value",
    action: "no action needed; re-check when response volume doubles or the vendor reprices",
  },
  validate(q) {
    const responses_per_month = Number(q?.responses_per_month);
    if (!Number.isFinite(responses_per_month) || responses_per_month < 1) return { ok: false, error: "RESPONSES_PER_MONTH_INVALID (number >= 1)" };
    const forms = Number(q.forms);
    if (!Number.isInteger(forms) || forms < 1) return { ok: false, error: "FORMS_INVALID (integer >= 1)" };
    const platform_monthly_usd = q.platform_monthly_usd !== undefined && q.platform_monthly_usd !== "" ? Number(q.platform_monthly_usd) : 25;
    if (!Number.isFinite(platform_monthly_usd) || platform_monthly_usd < 0) return { ok: false, error: "PLATFORM_MONTHLY_USD_INVALID (number >= 0)" };
    const completion_pct = q.completion_pct !== undefined && q.completion_pct !== "" ? Number(q.completion_pct) : 65;
    if (!Number.isFinite(completion_pct) || completion_pct < 0 || completion_pct > 100) return { ok: false, error: "COMPLETION_PCT_INVALID (number 0-100)" };
    const spam_pct = q.spam_pct !== undefined && q.spam_pct !== "" ? Number(q.spam_pct) : 5;
    if (!Number.isFinite(spam_pct) || spam_pct < 0 || spam_pct > 100) return { ok: false, error: "SPAM_PCT_INVALID (number 0-100)" };
    const value_per_completed_response_usd = q.value_per_completed_response_usd !== undefined && q.value_per_completed_response_usd !== "" ? Number(q.value_per_completed_response_usd) : 0;
    if (!Number.isFinite(value_per_completed_response_usd) || value_per_completed_response_usd < 0) return { ok: false, error: "VALUE_PER_COMPLETED_RESPONSE_USD_INVALID (number >= 0)" };
    return { ok: true, value: { responses_per_month, forms, platform_monthly_usd, completion_pct, spam_pct, value_per_completed_response_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return formBuilderCost(w.value);
  },
};

export default formBuilderCostTool;
