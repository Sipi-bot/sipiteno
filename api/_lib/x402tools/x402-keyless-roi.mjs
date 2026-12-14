// x402-keyless-roi: tells an API-key business what dropping API keys for x402
// is worth in the first month. Tool friction today = a human provisions a key
// per customer and answers per-key support tickets; x402 removes both. Pure
// deterministic math at an ops rate of $50/h (ops_rate_usd). Verdicts:
// switch_now (first month nets positive) / breakeven (within $1) / keep_keys.
// $0.002 USDC on Base. Preview at the -preview URL.

const OPS_RATE_USD = 50;
const r2 = (x) => Math.round(x * 100) / 100;

// --- pure helpers (unit-tested) ---

export function roiStats({
  current_paid_customers,
  onboarding_minutes_per_customer,
  support_tickets_per_month,
  minutes_per_ticket = 20,
  churn_pct_from_onboarding = 0,
  arpu_usd,
  x402_setup_hours = 4,
} = {}) {
  const customers = Number(current_paid_customers);
  const onboarding = Number(onboarding_minutes_per_customer);
  const tickets = Number(support_tickets_per_month);
  const perTicket = Number(minutes_per_ticket);
  const churnPct = Number(churn_pct_from_onboarding);
  const arpu = Number(arpu_usd);
  const setupHours = Number(x402_setup_hours);

  const key_hours_per_month = (customers * onboarding) / 60;
  const ticket_hours_per_month = (tickets * perTicket) / 60;
  const hours_saved_per_month = key_hours_per_month + ticket_hours_per_month;
  const usd_value_of_hours = hours_saved_per_month * OPS_RATE_USD;
  const churn_recovered_usd = ((customers * churnPct) / 100) * arpu;
  const setup_cost_usd = setupHours * OPS_RATE_USD;
  const first_month_net = usd_value_of_hours + churn_recovered_usd - setup_cost_usd;

  let verdict;
  if (first_month_net > 0) verdict = "switch_now";
  else if (Math.abs(first_month_net) <= 1) verdict = "breakeven";
  else verdict = "keep_keys";

  return {
    verdict,
    key_hours_per_month: r2(key_hours_per_month),
    ticket_hours_per_month: r2(ticket_hours_per_month),
    hours_saved_per_month: r2(hours_saved_per_month),
    usd_value_of_hours: r2(usd_value_of_hours),
    churn_recovered_usd: r2(churn_recovered_usd),
    setup_cost_usd: r2(setup_cost_usd),
    first_month_net: r2(first_month_net),
    ops_rate_usd: OPS_RATE_USD,
  };
}

export function roiCopy(s) {
  const copy = {
    switch_now: {
      money_note:
        "keyless roi: provisioning keys and working tickets costs you more every month than the one-time x402 setup - the first month alone nets positive",
      headline: `switch_now: drop the keys - x402 saves ${s.hours_saved_per_month} ops-hours a month worth ${s.usd_value_of_hours} USD at ${s.ops_rate_usd}/h, first month nets ${s.first_month_net} USD`,
      action:
        "wire the x402 payment flow this week, point existing customers at it, and stop provisioning keys for new signups",
    },
    breakeven: {
      money_note:
        "keyless roi: the hour savings and the setup cost cancel out in month one, but every month after is pure saved time",
      headline: `breakeven: x402 pays for its own setup in month one (${s.first_month_net} USD net) and every month after is ${s.usd_value_of_hours} USD of freed ops time`,
      action:
        "run the x402 setup alongside the key flow for one billing cycle and compare real provisioning hours before cutting keys off",
    },
    keep_keys: {
      money_note:
        "keyless roi: at your scale the saved ops hours do not cover the setup cost yet - keys are still the cheaper tool for the volume you have",
      action:
        "stay on API keys and rerun this when paid customers or ticket volume roughly doubles",
      headline: `keep_keys: first month nets ${s.first_month_net} USD - your ops burden is too small for x402 to pay back the setup yet`,
    },
  };
  return copy[s.verdict];
}

export function buildKeylessRoi(v) {
  const s = roiStats(v);
  const copy = roiCopy(s);
  const breakdown_lines = [
    `- key provisioning saved: ${v.current_paid_customers} customers x ${v.onboarding_minutes_per_customer} min = ${s.key_hours_per_month} h`,
    `- support ticket time saved: ${v.support_tickets_per_month} tickets x ${Number(v.minutes_per_ticket)} min = ${s.ticket_hours_per_month} h`,
    `- hours saved per month: ${s.hours_saved_per_month} h x ${s.ops_rate_usd} USD/h = ${s.usd_value_of_hours} USD`,
    `- churn recovered from easier onboarding: ${s.churn_recovered_usd} USD`,
    `- one-time x402 setup: ${Number(v.x402_setup_hours)} h = -${s.setup_cost_usd} USD`,
    `- first month net: ${s.first_month_net} USD -> ${s.verdict}`,
  ];
  return {
    verdict: s.verdict,
    hours_saved_per_month: s.hours_saved_per_month,
    usd_value_of_hours: s.usd_value_of_hours,
    churn_recovered_usd: s.churn_recovered_usd,
    setup_cost_usd: s.setup_cost_usd,
    first_month_net: s.first_month_net,
    ops_rate_usd: s.ops_rate_usd,
    money_note: copy.money_note,
    headline: copy.headline,
    action: copy.action,
    breakdown_lines,
  };
}

// --- tool object ---

export const keylessRoiTool = {
  slug: "x402-keyless-roi",
  path: "/api/x402/x402-keyless-roi",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Keyless ROI Desk",
  tags: ["agent-tools", "x402", "roi", "api-keys"],
  description:
    "x402 keyless roi calculator: You run a paid API: a human provisions a key per customer and answers key tickets. x402-keyless-roi prices dropping keys for x402: ops-hours saved/month at 50 USD/h, churn recovered from easier onboarding, minus one-time setup. Verdict: switch_now / breakeven / keep_keys. $0.002 on Base. Params: current_paid_customers=, onboarding_minutes_per_customer=, support_tickets_per_month=, arpu_usd= (required), minutes_per_ticket=.",
  params: {
    current_paid_customers: { description: "paid customers on API keys today, required, integer >= 1" },
    onboarding_minutes_per_customer: { description: "human minutes to provision and hand off one API key, required, > 0" },
    support_tickets_per_month: { description: "key/support tickets per month, required, integer >= 0" },
    minutes_per_ticket: { description: "average minutes per ticket, default 20" },
    churn_pct_from_onboarding: { description: "share of signups lost to onboarding friction, %, default 0" },
    arpu_usd: { description: "average monthly revenue per paid customer, required, > 0" },
    x402_setup_hours: { description: "one-time hours to wire x402 payments, default 4" },
  },
  required: ["current_paid_customers", "onboarding_minutes_per_customer", "support_tickets_per_month", "arpu_usd"],
  exampleQuery: {
    current_paid_customers: "120",
    onboarding_minutes_per_customer: "15",
    support_tickets_per_month: "40",
    minutes_per_ticket: "20",
    churn_pct_from_onboarding: "2",
    arpu_usd: "29",
    x402_setup_hours: "4",
  },
  outputSchema: {
    type: "object",
    properties: {
      verdict: { type: "string" },
      hours_saved_per_month: { type: "number" },
      usd_value_of_hours: { type: "number" },
      churn_recovered_usd: { type: "number" },
      setup_cost_usd: { type: "number" },
      first_month_net: { type: "number" },
      ops_rate_usd: { type: "number" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      breakdown_lines: { type: "array", items: { type: "string" } },
    },
    required: ["verdict", "first_month_net", "headline", "breakdown_lines"],
  },
  outputExample: {
      "verdict": "switch_now",
      "hours_saved_per_month": 43.33,
      "usd_value_of_hours": 2166.67,
      "churn_recovered_usd": 69.6,
      "setup_cost_usd": 200,
      "first_month_net": 2036.27,
      "ops_rate_usd": 50,
      "money_note": "keyless roi: provisioning keys and working tickets costs you more every month than the one-time x402 setup - the first month alone nets positive",
      "headline": "switch_now: drop the keys - x402 saves 43.33 ops-hours a month worth 2166.67 USD at 50/h, first month nets 2036.27 USD",
      "action": "wire the x402 payment flow this week, point existing customers at it, and stop provisioning keys for new signups",
      "breakdown_lines": [
        "- key provisioning saved: 120 customers x 15 min = 30 h",
        "- support ticket time saved: 40 tickets x 20 min = 13.33 h",
        "- hours saved per month: 43.33 h x 50 USD/h = 2166.67 USD",
        "- churn recovered from easier onboarding: 69.6 USD",
        "- one-time x402 setup: 4 h = -200 USD",
        "- first month net: 2036.27 USD -> switch_now"
      ]
    },
  validate(q) {
    if (q?.current_paid_customers === undefined || String(q.current_paid_customers).trim() === "")
      return { ok: false, error: "CURRENT_PAID_CUSTOMERS_REQUIRED" };
    const customers = Number(q.current_paid_customers);
    if (!Number.isFinite(customers) || !Number.isInteger(customers) || customers < 1)
      return { ok: false, error: "CURRENT_PAID_CUSTOMERS_INVALID (integer >= 1)" };
    if (q?.onboarding_minutes_per_customer === undefined || String(q.onboarding_minutes_per_customer).trim() === "")
      return { ok: false, error: "ONBOARDING_MINUTES_REQUIRED" };
    const onboarding = Number(q.onboarding_minutes_per_customer);
    if (!Number.isFinite(onboarding) || onboarding <= 0)
      return { ok: false, error: "ONBOARDING_MINUTES_INVALID (positive number)" };
    if (q?.support_tickets_per_month === undefined || String(q.support_tickets_per_month).trim() === "")
      return { ok: false, error: "SUPPORT_TICKETS_REQUIRED" };
    const tickets = Number(q.support_tickets_per_month);
    if (!Number.isFinite(tickets) || !Number.isInteger(tickets) || tickets < 0)
      return { ok: false, error: "SUPPORT_TICKETS_INVALID (integer >= 0)" };
    const perTicket =
      q.minutes_per_ticket !== undefined && q.minutes_per_ticket !== "" ? Number(q.minutes_per_ticket) : 20;
    if (!Number.isFinite(perTicket) || perTicket <= 0)
      return { ok: false, error: "MINUTES_PER_TICKET_INVALID (positive number)" };
    const churnPct =
      q.churn_pct_from_onboarding !== undefined && q.churn_pct_from_onboarding !== ""
        ? Number(q.churn_pct_from_onboarding)
        : 0;
    if (!Number.isFinite(churnPct) || churnPct < 0)
      return { ok: false, error: "CHURN_PCT_INVALID (non-negative number)" };
    if (q?.arpu_usd === undefined || String(q.arpu_usd).trim() === "")
      return { ok: false, error: "ARPU_REQUIRED" };
    const arpu = Number(q.arpu_usd);
    if (!Number.isFinite(arpu) || arpu <= 0)
      return { ok: false, error: "ARPU_INVALID (positive number)" };
    const setupHours =
      q.x402_setup_hours !== undefined && q.x402_setup_hours !== "" ? Number(q.x402_setup_hours) : 4;
    if (!Number.isFinite(setupHours) || setupHours < 0)
      return { ok: false, error: "SETUP_HOURS_INVALID (non-negative number)" };
    return {
      ok: true,
      value: {
        current_paid_customers: customers,
        onboarding_minutes_per_customer: onboarding,
        support_tickets_per_month: tickets,
        minutes_per_ticket: perTicket,
        churn_pct_from_onboarding: churnPct,
        arpu_usd: arpu,
        x402_setup_hours: setupHours,
      },
    };
  },
  async run(v) {
    return buildKeylessRoi(v);
  },
};

export default keylessRoiTool;
