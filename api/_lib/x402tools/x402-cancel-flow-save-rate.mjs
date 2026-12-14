// x402-cancel-flow-save-rate: before an agent or founder budgeting retention work
// builds a ProfitWell/Churnkey-style cancel-flow save offer, price it first.
// Baseline saves vs saves with a discount offer, where the discount (plus offer
// margin cost) only hits the NEW saves the offer creates - baseline savers stay
// free. One call answers build_flow / test_offer / skip_flow via payback months
// on the build cost. Pure math, no network. $0.002 USDC on Base. Preview at the
// -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;

export function cancelFlowVerdict(payback_months, monthly_cancel_attempts) {
  if (monthly_cancel_attempts < 10) return "skip_flow";
  if (payback_months === null || payback_months === undefined) return "skip_flow";
  if (payback_months < 4) return "build_flow";
  if (payback_months <= 9) return "test_offer";
  return "skip_flow";
}

export function cancelFlowSaveRate({
  monthly_cancel_attempts,
  avg_mrr_usd,
  current_save_rate_pct,
  offer_discount_pct,
  offer_save_lift_pct,
  offer_margin_cost_pct,
  flow_build_cost_usd,
} = {}) {
  const attempts = Number(monthly_cancel_attempts);
  const mrr = Number(avg_mrr_usd);
  const currentRate = Number(current_save_rate_pct) || 8;
  const discount = Number(offer_discount_pct) || 30;
  const lift = Number(offer_save_lift_pct) || 12;
  const margin = Number(offer_margin_cost_pct) || 40;
  const build = Number(flow_build_cost_usd) || 2000;

  const saved_now_mrr = r2(attempts * mrr * (currentRate / 100));
  const offer_save_rate_pct = currentRate + lift;
  const saved_with_offer_mrr = r2(attempts * mrr * (offer_save_rate_pct / 100));
  const new_saves_mrr = r2(attempts * (lift / 100) * mrr);
  // discount + fulfillment margin cost only hit the NEW saves the offer creates
  const offer_cost_mrr = r2(new_saves_mrr * ((discount + margin) / 100));
  const net_lift_mrr = r2(saved_with_offer_mrr - saved_now_mrr - offer_cost_mrr);
  const payback_months = net_lift_mrr > 0 ? r2(build / net_lift_mrr) : null;
  const verdict = cancelFlowVerdict(payback_months, attempts);

  const headlineTail = `net lift ${net_lift_mrr.toFixed(2)} USD/mo on a ${build.toFixed(2)} USD build - payback ${payback_months === null ? "never" : `${payback_months.toFixed(2)} months`}`;
  const copy = {
    build_flow: {
      money_note: "cancel flow save rate: the offer's net lift pays back the build in under 4 months - every cancel month after that is pure recovered MRR, so ship the flow",
      headline: `build_flow: ${attempts} cancel attempts at ${mrr.toFixed(2)} USD MRR save ${saved_now_mrr.toFixed(2)} USD/mo today vs ${saved_with_offer_mrr.toFixed(2)} USD/mo with the offer - ${headlineTail}`,
      action: "ship the cancel-flow save offer this sprint; re-run monthly as cancel volume or plan mix shifts",
    },
    test_offer: {
      money_note: "cancel flow save rate: payback lands in the 4-9 month band - worth having but too borderline to commit blind, so run the offer as a cheap test first",
      headline: `test_offer: ${attempts} cancel attempts at ${mrr.toFixed(2)} USD MRR save ${saved_now_mrr.toFixed(2)} USD/mo today vs ${saved_with_offer_mrr.toFixed(2)} USD/mo with the offer - ${headlineTail}`,
      action: "launch a discount-first lightweight version and measure the real save lift; re-run with measured lift before funding the full build",
    },
    skip_flow: attempts < 10 ? {
      money_note: "cancel flow save rate: under 10 cancel attempts a month gives the flow too little traffic to amortize anything - the build cost dwarfs the recoverable MRR",
      headline: `skip_flow: only ${attempts} cancel attempts at ${mrr.toFixed(2)} USD MRR save ${saved_now_mrr.toFixed(2)} USD/mo today vs ${saved_with_offer_mrr.toFixed(2)} USD/mo with the offer - ${headlineTail}`,
      action: "keep saving cancellers manually and re-run when monthly cancel attempts cross 10",
    } : {
      money_note: "cancel flow save rate: net lift is too thin for the build cost - payback stretches past 9 months, so the flow cannot earn its keep at this volume",
      headline: `skip_flow: ${attempts} cancel attempts at ${mrr.toFixed(2)} USD MRR save ${saved_now_mrr.toFixed(2)} USD/mo today vs ${saved_with_offer_mrr.toFixed(2)} USD/mo with the offer - ${headlineTail}`,
      action: "raise the save lift or cut the build cost with a no-code flow and re-run; otherwise skip the build",
    },
  };

  return {
    saved_now_mrr,
    offer_save_rate_pct,
    saved_with_offer_mrr,
    new_saves_mrr,
    offer_cost_mrr,
    net_lift_mrr,
    payback_months,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const cancelFlowSaveRateTool = {
  slug: "x402-cancel-flow-save-rate",
  path: "/api/x402/x402-cancel-flow-save-rate",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Cancel Flow Save Rate",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-cancel-flow-save-rate prices a cancel-flow save offer pre-build: baseline saves vs offer saves, offer cost on new saves only, net lift and payback on the build. Returns saved_now_mrr, saved_with_offer_mrr, net_lift_mrr, payback_months, build_flow / test_offer / skip_flow. Pure math, no network. $0.002 on Base. Params: monthly_cancel_attempts= (required), avg_mrr_usd= (required), current_save_rate_pct=, offer_discount_pct=, offer_save_lift_pct=, offer_margin_cost_pct=, flow_build_cost_usd=.",
  params: {
    monthly_cancel_attempts: { description: "cancel attempts per month, required, integer >= 1" },
    avg_mrr_usd: { description: "average monthly recurring revenue per cancelling subscriber in USD, required, > 0" },
    current_save_rate_pct: { description: "current percentage of cancels saved without an offer, default 8" },
    offer_discount_pct: { description: "discount offered to cancelling subscribers in percent, default 30" },
    offer_save_lift_pct: { description: "percentage-point lift in save rate from the offer, default 12" },
    offer_margin_cost_pct: { description: "fulfillment margin cost on offer saves in percent, default 40" },
    flow_build_cost_usd: { description: "one-off cost to build the cancel flow in USD, default 2000" },
  },
  required: ["monthly_cancel_attempts", "avg_mrr_usd"],
  exampleQuery: {
    monthly_cancel_attempts: "25",
    avg_mrr_usd: "58",
    current_save_rate_pct: "8",
    offer_discount_pct: "30",
    offer_save_lift_pct: "12",
    offer_margin_cost_pct: "40",
    flow_build_cost_usd: "2000",
  },
  outputSchema: {
    type: "object",
    properties: {
      saved_now_mrr: { type: "number" },
      offer_save_rate_pct: { type: "number" },
      saved_with_offer_mrr: { type: "number" },
      new_saves_mrr: { type: "number" },
      offer_cost_mrr: { type: "number" },
      net_lift_mrr: { type: "number" },
      payback_months: { type: ["number", "null"] },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["saved_now_mrr", "offer_save_rate_pct", "saved_with_offer_mrr", "new_saves_mrr", "offer_cost_mrr", "net_lift_mrr", "payback_months", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "saved_now_mrr": 116,
      "offer_save_rate_pct": 20,
      "saved_with_offer_mrr": 290,
      "new_saves_mrr": 174,
      "offer_cost_mrr": 121.8,
      "net_lift_mrr": 52.2,
      "payback_months": 38.31,
      "verdict": "skip_flow",
      "money_note": "cancel flow save rate: net lift is too thin for the build cost - payback stretches past 9 months, so the flow cannot earn its keep at this volume",
      "headline": "skip_flow: 25 cancel attempts at 58.00 USD MRR save 116.00 USD/mo today vs 290.00 USD/mo with the offer - net lift 52.20 USD/mo on a 2000.00 USD build - payback 38.31 months",
      "action": "raise the save lift or cut the build cost with a no-code flow and re-run; otherwise skip the build"
    },
  validate(q) {
    if (q?.monthly_cancel_attempts === undefined || String(q.monthly_cancel_attempts).trim() === "") return { ok: false, error: "MONTHLY_CANCEL_ATTEMPTS_REQUIRED" };
    const attempts = Number(q.monthly_cancel_attempts);
    if (!Number.isInteger(attempts) || attempts < 1) return { ok: false, error: "MONTHLY_CANCEL_ATTEMPTS_INVALID (INTEGER >= 1)" };
    if (q?.avg_mrr_usd === undefined || String(q.avg_mrr_usd).trim() === "") return { ok: false, error: "AVG_MRR_USD_REQUIRED" };
    const mrr = Number(q.avg_mrr_usd);
    if (!Number.isFinite(mrr) || mrr <= 0) return { ok: false, error: "AVG_MRR_USD_INVALID (POSITIVE NUMBER)" };
    const pctFields = [
      ["current_save_rate_pct", "CURRENT_SAVE_RATE_PCT_INVALID (NUMBER 0-100)"],
      ["offer_discount_pct", "OFFER_DISCOUNT_PCT_INVALID (NUMBER 0-100)"],
      ["offer_save_lift_pct", "OFFER_SAVE_LIFT_PCT_INVALID (NUMBER 0-100)"],
      ["offer_margin_cost_pct", "OFFER_MARGIN_COST_PCT_INVALID (NUMBER 0-100)"],
    ];
    const parsed = {};
    for (const [field, error] of pctFields) {
      const raw = q[field];
      if (raw === undefined || String(raw).trim() === "") { parsed[field] = null; continue; }
      const num = Number(raw);
      if (!Number.isFinite(num) || num < 0 || num > 100) return { ok: false, error };
      parsed[field] = num;
    }
    const buildRaw = q.flow_build_cost_usd;
    let build = 2000;
    if (buildRaw !== undefined && String(buildRaw).trim() !== "") {
      build = Number(buildRaw);
      if (!Number.isFinite(build) || build < 0) return { ok: false, error: "FLOW_BUILD_COST_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const discount = parsed.offer_discount_pct ?? 30;
    const margin = parsed.offer_margin_cost_pct ?? 40;
    if (discount + margin > 100) return { ok: false, error: "OFFER_COST_PCTS_INVALID (DISCOUNT + MARGIN MUST BE <= 100)" };
    return { ok: true, value: {
      monthly_cancel_attempts: attempts,
      avg_mrr_usd: mrr,
      current_save_rate_pct: parsed.current_save_rate_pct ?? 8,
      offer_discount_pct: discount,
      offer_save_lift_pct: parsed.offer_save_lift_pct ?? 12,
      offer_margin_cost_pct: margin,
      flow_build_cost_usd: build,
    } };
  },
  async run(v) {
    return cancelFlowSaveRate(v);
  },
};

export default cancelFlowSaveRateTool;
