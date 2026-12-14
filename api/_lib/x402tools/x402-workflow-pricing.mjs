// x402-workflow-pricing: Zapier analog - price one automation run before an
// agent sells it: floor price from minutes saved at human rates, platform fee,
// target margin, monthly net, and a price_it / under_priced / skip verdict.

const round4 = (n) => Math.round(n * 10000) / 10000;
const round2 = (n) => Math.round(n * 100) / 100;

export function workflowPrice(v = {}) {
  const saved_value_per_run = (v.manual_minutes_saved_per_run / 60) * v.human_hourly_usd;
  const price_floor = saved_value_per_run * (1 - v.target_margin_pct / 100);
  const platform_fee_per_run = price_floor * (v.platform_fee_pct / 100);
  const net_per_run = price_floor - platform_fee_per_run;
  const monthly_gross = price_floor * v.runs_per_month;
  const monthly_net = net_per_run * v.runs_per_month;
  let verdict;
  if (net_per_run < 0.002) verdict = "skip"; // cannot clear one x402 micro-call
  else if (monthly_net >= 100) verdict = "price_it";
  else verdict = "under_priced";
  const copy = {
    price_it: {
      money_note: "workflow pricing: the floor price keeps your target margin after the platform fee - charging below it is paying the customer to automate",
      headline: `price_it: floor ${round4(price_floor)} USD/run, ${round2(monthly_net)} USD net monthly at ${v.runs_per_month} runs`,
      action: "sell at or above the floor; raise price before discounting it",
    },
    under_priced: {
      money_note: "workflow pricing: the run is profitable per execution but the volume cannot clear a $100 monthly net - bundle it or raise runs before selling standalone",
      headline: `under_priced: only ${round2(monthly_net)} USD net monthly - too little volume for a standalone offer`,
      action: "bundle with a higher-value workflow or find more volume before launching",
    },
    skip: {
      money_note: "workflow pricing: after the platform fee a run cannot clear one $0.002 x402 micro-call - the savings are too thin to sell at any agent-visible price",
      headline: "skip: net per run below $0.002 - this workflow does not clear a micro-price",
      action: "increase minutes saved per run or cut platform steps before revisiting the price",
    },
  };
  return {
    verdict,
    price_floor_usd: round4(price_floor),
    net_per_run_usd: round4(net_per_run),
    monthly_net_usd: round2(monthly_net),
    saved_value_per_run_usd: round4(saved_value_per_run),
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

export const workflowPricingTool = {
  slug: "x402-workflow-pricing",
  path: "/api/x402/x402-workflow-pricing",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Workflow Pricing",
  tags: ["agent-tools", "saas-ops", "pricing"],
  description:
    "x402 workflow pricing calculator: Before an agent sells an automation, price the run. x402-workflow-pricing converts minutes saved per run into a floor price at your target margin, nets out the platform fee, multiplies by monthly volume and returns price_it / under_priced / skip. Deterministic math, no account, $0.002 on Base. Params: steps_count=, manual_minutes_saved_per_run= (required), runs_per_month=, human_hourly_usd=, platform_fee_pct=, target_margin_pct=.",
  params: {
    steps_count: { description: "workflow steps" },
    manual_minutes_saved_per_run: { description: "manual minutes one run saves, required" },
    runs_per_month: { description: "runs per month" },
    human_hourly_usd: { description: "human hourly rate for the manual work" },
    platform_fee_pct: { description: "platform fee percent, default 5" },
    target_margin_pct: { description: "target operator margin percent, default 60" },
  },
  required: ["steps_count", "manual_minutes_saved_per_run", "runs_per_month", "human_hourly_usd"],
  exampleQuery: {
    steps_count: "7",
    manual_minutes_saved_per_run: "12",
    runs_per_month: "900",
    human_hourly_usd: "45",
    platform_fee_pct: "5",
    target_margin_pct: "60",
  },
  outputSchema: { type: "object", properties: { verdict: { type: "string" }, price_floor_usd: { type: "number" }, monthly_net_usd: { type: "number" }, "net_per_run_usd": { "type": "number" }, "saved_value_per_run_usd": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } }, required: ["verdict", "price_floor_usd", "monthly_net_usd"] },
  outputExample: {
      "verdict": "price_it",
      "price_floor_usd": 3.6,
      "net_per_run_usd": 3.42,
      "monthly_net_usd": 3078,
      "saved_value_per_run_usd": 9,
      "money_note": "workflow pricing: the floor price keeps your target margin after the platform fee - charging below it is paying the customer to automate",
      "headline": "price_it: floor 3.6 USD/run, 3078 USD net monthly at 900 runs",
      "action": "sell at or above the floor; raise price before discounting it"
    },
  validate(q) {
    const steps_count = Number(q?.steps_count);
    if (!Number.isInteger(steps_count) || steps_count < 1) return { ok: false, error: "STEPS_COUNT_INVALID (integer >= 1)" };
    const manual_minutes_saved_per_run = Number(q.manual_minutes_saved_per_run);
    if (!Number.isFinite(manual_minutes_saved_per_run) || manual_minutes_saved_per_run <= 0) return { ok: false, error: "MINUTES_SAVED_INVALID (positive number)" };
    const runs_per_month = Number(q.runs_per_month);
    if (!Number.isInteger(runs_per_month) || runs_per_month < 1) return { ok: false, error: "RUNS_PER_MONTH_INVALID (integer >= 1)" };
    const human_hourly_usd = Number(q.human_hourly_usd);
    if (!Number.isFinite(human_hourly_usd) || human_hourly_usd <= 0) return { ok: false, error: "HUMAN_HOURLY_INVALID (positive number)" };
    const fee = q.platform_fee_pct !== undefined && q.platform_fee_pct !== "" ? Number(q.platform_fee_pct) : 5;
    if (!Number.isFinite(fee) || fee < 0 || fee > 30) return { ok: false, error: "PLATFORM_FEE_INVALID (number 0-30)" };
    const margin = q.target_margin_pct !== undefined && q.target_margin_pct !== "" ? Number(q.target_margin_pct) : 60;
    if (!Number.isFinite(margin) || margin < 10 || margin > 80) return { ok: false, error: "TARGET_MARGIN_INVALID (number 10-80)" };
    return { ok: true, value: { steps_count, manual_minutes_saved_per_run, runs_per_month, human_hourly_usd, platform_fee_pct: fee, target_margin_pct: margin } };
  },
  async run(v) {
    return workflowPrice(v);
  },
};

export default workflowPricingTool;
