// x402-sales-call-no-show-cost: before an AE blames the calendar, price what
// demo-call no-shows actually cost per month - booked demos times no-show rate,
// minus the share who rebook on their own, times ACV times close rate. Then
// check whether a paid reminder/reschedule stack recovers more revenue than it
// charges: recovered revenue divided by stack cost. One call answers "buy the
// stack, try cheap fixes first, or eat the loss": buy_stack / cheap_fixes_first
// / eat_the_loss. Pure math, no network.
// $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export function noShowVerdict(payback_ratio) {
  if (payback_ratio >= 3) return "buy_stack";
  if (payback_ratio >= 1) return "cheap_fixes_first";
  return "eat_the_loss";
}

export function salesCallNoShowCost({
  booked_demos_per_month,
  close_rate_pct,
  acv_usd,
  no_show_rate_pct,
  reminder_stack_cost_usd,
  reminder_recovery_pct,
  reschedule_rate_pct,
} = {}) {
  const demos = Number(booked_demos_per_month);
  const close = Number(close_rate_pct);
  const acv = Number(acv_usd);
  const noShow = Number(no_show_rate_pct) || 0;
  const stackCost = Number(reminder_stack_cost_usd) || 99;
  const recovery = Number(reminder_recovery_pct) || 0;
  const resched = Number(reschedule_rate_pct) || 0;

  const no_shows = r4((demos * noShow) / 100);
  const self_rescheduled = r4((no_shows * resched) / 100);
  const residual_no_shows = r4(no_shows - self_rescheduled);
  const stack_recovered = r4((residual_no_shows * recovery) / 100);
  const revenue_per_demo_usd = r2((acv * close) / 100);
  const monthly_no_show_loss_usd = r2(residual_no_shows * revenue_per_demo_usd);
  const recovered_revenue_usd = r2(stack_recovered * revenue_per_demo_usd);
  const net_gain_usd = r2(recovered_revenue_usd - stackCost);
  const payback_ratio = r2(recovered_revenue_usd / stackCost);
  const verdict = noShowVerdict(payback_ratio);

  const copy = {
    buy_stack: {
      money_note: "sales call no-show cost: the stack recovers at least 3x its own price in closed-deal revenue every month - each dollar of reminders and reschedule links hands you three or more back, so this is the rare SaaS line item that pays rent",
      headline: `buy_stack: ${no_shows} no-shows on ${demos} demos eat ${monthly_no_show_loss_usd.toFixed(2)} USD/month after self-reschedules; the stack recovers ${recovered_revenue_usd.toFixed(2)} USD/month for ${stackCost.toFixed(2)} USD - net ${net_gain_usd.toFixed(2)} USD, payback ratio ${payback_ratio.toFixed(2)}x`,
      action: "buy the stack and re-run monthly with your real recovery numbers; if payback dips under 3x, renegotiate the seat count before anyone notices",
    },
    cheap_fixes_first: {
      money_note: "sales call no-show cost: the stack pays for itself but returns less than 3x its price - confirmation emails, a calendar link with SMS nudges, and a one-click reschedule button cost almost nothing and usually close most of that gap before you sign anything",
      headline: `cheap_fixes_first: ${no_shows} no-shows on ${demos} demos eat ${monthly_no_show_loss_usd.toFixed(2)} USD/month after self-reschedules; the stack recovers ${recovered_revenue_usd.toFixed(2)} USD/month for ${stackCost.toFixed(2)} USD - net ${net_gain_usd.toFixed(2)} USD, payback ratio only ${payback_ratio.toFixed(2)}x`,
      action: "run free reminders and a self-serve reschedule link for a month, then re-run; buy the stack only if measured no-shows stay high enough to push the payback ratio over 3x",
    },
    eat_the_loss: {
      money_note: "sales call no-show cost: recovered revenue does not even cover the stack's subscription - you would be paying monthly to chase revenue smaller than the invoice, so the cheapest stack here is the one you do not buy",
      headline: `eat_the_loss: ${no_shows} no-shows on ${demos} demos eat ${monthly_no_show_loss_usd.toFixed(2)} USD/month after self-reschedules, but the stack recovers only ${recovered_revenue_usd.toFixed(2)} USD/month against ${stackCost.toFixed(2)} USD - net ${net_gain_usd.toFixed(2)} USD, payback ratio ${payback_ratio.toFixed(2)}x`,
      action: "skip the paid stack; if the loss still stings, fix the funnel inputs - more qualified bookings or a higher close rate move this math far more than recovery percentages do",
    },
  };

  return {
    no_shows,
    self_rescheduled,
    residual_no_shows,
    stack_recovered,
    revenue_per_demo_usd,
    monthly_no_show_loss_usd,
    recovered_revenue_usd,
    net_gain_usd,
    payback_ratio,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const salesCallNoShowCostTool = {
  slug: "x402-sales-call-no-show-cost",
  path: "/api/x402/x402-sales-call-no-show-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Sales Call No-Show Cost",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-sales-call-no-show-cost prices what demo-call no-shows cost per month: booked demos x no-show rate, minus self-reschedules, x ACV x close rate; then checks if a reminder/reschedule stack recovers more revenue than it charges. Verdict buy_stack / cheap_fixes_first / eat_the_loss. Pure math, no network. $0.002 on Base. Params: booked_demos_per_month=, close_rate_pct=, acv_usd= (required); no_show_rate_pct=, reminder_stack_cost_usd=, reminder_recovery_pct=, reschedule_rate_pct= optional.",
  params: {
    booked_demos_per_month: { description: "demos booked per month, required, integer >= 1" },
    close_rate_pct: { description: "demo-to-deal close rate in %, required, 0 < x <= 100" },
    acv_usd: { description: "average contract value in USD, required, > 0" },
    no_show_rate_pct: { description: "share of booked demos that no-show in %, default 12" },
    reminder_stack_cost_usd: { description: "monthly cost of the reminder/reschedule stack in USD, default 99" },
    reminder_recovery_pct: { description: "share of residual no-shows the stack recovers in %, default 40" },
    reschedule_rate_pct: { description: "share of no-shows who rebook on their own (no stack) in %, default 30" },
  },
  required: ["booked_demos_per_month", "close_rate_pct", "acv_usd"],
  exampleQuery: {
    booked_demos_per_month: "80",
    close_rate_pct: "25",
    acv_usd: "4800",
    no_show_rate_pct: "15",
    reminder_stack_cost_usd: "99",
    reminder_recovery_pct: "50",
    reschedule_rate_pct: "30",
  },
  outputSchema: {
    type: "object",
    properties: {
      no_shows: { type: "number" },
      self_rescheduled: { type: "number" },
      residual_no_shows: { type: "number" },
      stack_recovered: { type: "number" },
      revenue_per_demo_usd: { type: "number" },
      monthly_no_show_loss_usd: { type: "number" },
      recovered_revenue_usd: { type: "number" },
      net_gain_usd: { type: "number" },
      payback_ratio: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["no_shows", "self_rescheduled", "residual_no_shows", "stack_recovered", "revenue_per_demo_usd", "monthly_no_show_loss_usd", "recovered_revenue_usd", "net_gain_usd", "payback_ratio", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "no_shows": 12,
      "self_rescheduled": 3.6,
      "residual_no_shows": 8.4,
      "stack_recovered": 4.2,
      "revenue_per_demo_usd": 1200,
      "monthly_no_show_loss_usd": 10080,
      "recovered_revenue_usd": 5040,
      "net_gain_usd": 4941,
      "payback_ratio": 50.91,
      "verdict": "buy_stack",
      "money_note": "sales call no-show cost: the stack recovers at least 3x its own price in closed-deal revenue every month - each dollar of reminders and reschedule links hands you three or more back, so this is the rare SaaS line item that pays rent",
      "headline": "buy_stack: 12 no-shows on 80 demos eat 10080.00 USD/month after self-reschedules; the stack recovers 5040.00 USD/month for 99.00 USD - net 4941.00 USD, payback ratio 50.91x",
      "action": "buy the stack and re-run monthly with your real recovery numbers; if payback dips under 3x, renegotiate the seat count before anyone notices"
    },
  validate(q) {
    if (q?.booked_demos_per_month === undefined || String(q.booked_demos_per_month).trim() === "") return { ok: false, error: "BOOKED_DEMOS_PER_MONTH_REQUIRED" };
    const demos = Number(q.booked_demos_per_month);
    if (!Number.isInteger(demos) || demos < 1) return { ok: false, error: "BOOKED_DEMOS_PER_MONTH_INVALID (INTEGER >= 1)" };
    if (q?.close_rate_pct === undefined || String(q.close_rate_pct).trim() === "") return { ok: false, error: "CLOSE_RATE_PCT_REQUIRED" };
    const close = Number(q.close_rate_pct);
    if (!Number.isFinite(close) || close <= 0 || close > 100) return { ok: false, error: "CLOSE_RATE_PCT_INVALID (NUMBER > 0 AND <= 100)" };
    if (q?.acv_usd === undefined || String(q.acv_usd).trim() === "") return { ok: false, error: "ACV_USD_REQUIRED" };
    const acv = Number(q.acv_usd);
    if (!Number.isFinite(acv) || acv <= 0) return { ok: false, error: "ACV_USD_INVALID (POSITIVE NUMBER)" };
    const noShowRaw = q.no_show_rate_pct;
    if (noShowRaw !== undefined && String(noShowRaw).trim() !== "") {
      const noShow = Number(noShowRaw);
      if (!Number.isFinite(noShow) || noShow < 0 || noShow > 100) return { ok: false, error: "NO_SHOW_RATE_PCT_INVALID (NUMBER 0..100)" };
    }
    const stackRaw = q.reminder_stack_cost_usd;
    if (stackRaw !== undefined && String(stackRaw).trim() !== "") {
      const stack = Number(stackRaw);
      if (!Number.isFinite(stack) || stack <= 0) return { ok: false, error: "REMINDER_STACK_COST_USD_INVALID (POSITIVE NUMBER)" };
    }
    const recoveryRaw = q.reminder_recovery_pct;
    if (recoveryRaw !== undefined && String(recoveryRaw).trim() !== "") {
      const recovery = Number(recoveryRaw);
      if (!Number.isFinite(recovery) || recovery < 0 || recovery > 100) return { ok: false, error: "REMINDER_RECOVERY_PCT_INVALID (NUMBER 0..100)" };
    }
    const reschedRaw = q.reschedule_rate_pct;
    if (reschedRaw !== undefined && String(reschedRaw).trim() !== "") {
      const resched = Number(reschedRaw);
      if (!Number.isFinite(resched) || resched < 0 || resched > 100) return { ok: false, error: "RESCHEDULE_RATE_PCT_INVALID (NUMBER 0..100)" };
    }
    return { ok: true, value: {
      booked_demos_per_month: demos,
      close_rate_pct: close,
      acv_usd: acv,
      no_show_rate_pct: noShowRaw === undefined || String(noShowRaw).trim() === "" ? 12 : Number(noShowRaw),
      reminder_stack_cost_usd: stackRaw === undefined || String(stackRaw).trim() === "" ? 99 : Number(stackRaw),
      reminder_recovery_pct: recoveryRaw === undefined || String(recoveryRaw).trim() === "" ? 40 : Number(recoveryRaw),
      reschedule_rate_pct: reschedRaw === undefined || String(reschedRaw).trim() === "" ? 30 : Number(reschedRaw),
    } };
  },
  async run(v) {
    return salesCallNoShowCost(v);
  },
};

export default salesCallNoShowCostTool;
