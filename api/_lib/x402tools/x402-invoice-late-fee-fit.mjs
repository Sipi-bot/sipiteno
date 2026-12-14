// x402-invoice-late-fee-fit: before a finance lead buys a Chargebee-style
// dunning automation, price what late invoices actually cost - cash locked in
// overdue AR, the float cost of that cash at a 1.5%/month working-capital
// rate, the revenue a dunning sequence recovers via payment-success uplift,
// then late-fee income on what stays late versus the relationship risk those
// fees create. One call answers "should this be automated with fees, run as
// plain reminders, or left alone": automate_dunning / reminders_only /
// net_terms_ok. Pure math, no network.
// $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;

// cost of carrying receivables: 1.5% of locked cash per month (~18% APR line)
const MONTHLY_CAPITAL_COST_PCT = 1.5;
const days_to_months = (days) => days / 30;
const floatCost = (locked_usd, days_late) => r2(locked_usd * days_to_months(days_late) * (MONTHLY_CAPITAL_COST_PCT / 100));

export function lateFeeVerdict(late_rate_pct, fee_income_usd, relationship_risk_cost_usd) {
  if (late_rate_pct <= 10) return "net_terms_ok";
  if (fee_income_usd >= relationship_risk_cost_usd) return "automate_dunning";
  return "reminders_only";
}

export function invoiceLateFeeFit({ invoices_monthly, avg_invoice_usd, late_rate_pct, avg_days_late, dunning_emails_sent, payment_success_uplift_pct, fee_pct, relationship_risk_pct } = {}) {
  const invoices = Number(invoices_monthly);
  const invoiceUsd = Number(avg_invoice_usd);
  const lateRate = Number(late_rate_pct) || 0;
  const daysLate = Number(avg_days_late) || 0;
  const emails = Number(dunning_emails_sent) || 0;
  const uplift = Number(payment_success_uplift_pct) || 0;
  const fee = Number(fee_pct) || 0;
  const risk = Number(relationship_risk_pct) || 0;

  const late_invoices = r2((invoices * lateRate) / 100);
  const cash_locked_usd = r2(late_invoices * invoiceUsd);
  const float_cost_usd = floatCost(cash_locked_usd, daysLate);
  const recovered_invoices = r2((late_invoices * uplift) / 100);
  const revenue_recovered_usd = r2(recovered_invoices * invoiceUsd);
  const remaining_late = r2(late_invoices - recovered_invoices);
  const remaining_locked_usd = r2(remaining_late * invoiceUsd);
  const float_after_usd = floatCost(remaining_locked_usd, daysLate);
  const float_saved_usd = r2(float_cost_usd - float_after_usd);
  const fee_income_usd = r2((remaining_locked_usd * fee) / 100);
  const relationship_risk_cost_usd = r2((remaining_locked_usd * risk) / 100);
  const net_gain_usd = r2(revenue_recovered_usd + fee_income_usd + float_saved_usd - relationship_risk_cost_usd);
  const verdict = lateFeeVerdict(lateRate, fee_income_usd, relationship_risk_cost_usd);

  const copy = {
    automate_dunning: {
      money_note: "invoice late fee fit: dunning automation pulls cash back weeks early and the late fee collects more than the goodwill it risks - the stack pays for itself, switch it on and stop chasing invoices by hand",
      headline: `automate_dunning: ${lateRate}% of invoices run ${daysLate} days late, locking ${cash_locked_usd.toFixed(2)} USD of cash at a ${float_cost_usd.toFixed(2)} USD/month float cost - dunning recovers ${recovered_invoices} invoices worth ${revenue_recovered_usd.toFixed(2)} USD and late fees add ${fee_income_usd.toFixed(2)} USD against a ${relationship_risk_cost_usd.toFixed(2)} USD relationship risk cost, net gain ${net_gain_usd.toFixed(2)} USD/month`,
      action: "turn on dunning automation with the late fee attached; re-run with your real payment-success uplift from a pilot month before rolling it across the whole ledger",
    },
    reminders_only: {
      money_note: "invoice late fee fit: the reminder sequence is worth running but the fee is not - late-fee income collects less than the relationship risk it creates on the remaining late invoices, so dunning without fees is the answer",
      headline: `reminders_only: dunning recovers ${recovered_invoices} invoices worth ${revenue_recovered_usd.toFixed(2)} USD but late fees collect only ${fee_income_usd.toFixed(2)} USD against a ${relationship_risk_cost_usd.toFixed(2)} USD relationship risk cost - run the reminders, skip the fee`,
      action: "keep dunning to plain reminders and drop the late fee; re-run with a lower fee_pct or a smaller relationship_risk_pct only if you have evidence goodwill is cheaper than that",
    },
    net_terms_ok: {
      money_note: "invoice late fee fit: the late rate is low enough that net terms are already working - fees and automation add friction and cost to a cycle that resolves itself, leave it alone",
      headline: `net_terms_ok: only ${lateRate}% of invoices run late (${late_invoices} a month), locking ${cash_locked_usd.toFixed(2)} USD in cash for ${daysLate} days - net terms already work, don't add fees to a cycle that resolves itself`,
      action: "keep current net terms and skip both automation and fees; re-run if the late rate climbs above 10% of monthly invoices",
    },
  };

  const chosen = copy[verdict];

  return {
    late_invoices,
    cash_locked_usd,
    float_cost_usd,
    recovered_invoices,
    revenue_recovered_usd,
    float_saved_usd,
    fee_income_usd,
    relationship_risk_cost_usd,
    net_gain_usd,
    manual_emails: emails,
    verdict,
    money_note: chosen.money_note,
    headline: chosen.headline,
    action: chosen.action,
  };
}

// --- tool object ---

export const invoiceLateFeeFitTool = {
  slug: "x402-invoice-late-fee-fit",
  path: "/api/x402/x402-invoice-late-fee-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Invoice Late Fee Fit",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-invoice-late-fee-fit prices what late invoices cost: cash locked in overdue AR, float cost at 1.5%/month, revenue dunning recovers, late-fee income vs relationship risk. Verdict automate_dunning / reminders_only / net_terms_ok. Pure math, no network. $0.002 on Base. Params: invoices_monthly= (required), avg_invoice_usd= (required), late_rate_pct=, avg_days_late=, dunning_emails_sent=, payment_success_uplift_pct=, fee_pct=, relationship_risk_pct=.",
  params: {
    invoices_monthly: { description: "invoices issued per month, required, integer >= 1" },
    avg_invoice_usd: { description: "average invoice size in USD, required, > 0" },
    late_rate_pct: { description: "share of invoices that run late in %, default 25" },
    avg_days_late: { description: "average days past due, default 12" },
    dunning_emails_sent: { description: "dunning emails already sent manually per month, default 0" },
    payment_success_uplift_pct: { description: "share of late invoices the automation recovers in %, default 30" },
    fee_pct: { description: "late fee as % of invoice value, default 1.5" },
    relationship_risk_pct: { description: "share of fee'd invoices put at relationship risk in %, default 10" },
  },
  required: ["invoices_monthly", "avg_invoice_usd"],
  exampleQuery: {
    invoices_monthly: "200",
    avg_invoice_usd: "450",
    late_rate_pct: "30",
    avg_days_late: "14",
    dunning_emails_sent: "2",
    payment_success_uplift_pct: "35",
    fee_pct: "2",
    relationship_risk_pct: "1.5",
  },
  outputSchema: {
    type: "object",
    properties: {
      late_invoices: { type: "number" },
      cash_locked_usd: { type: "number" },
      float_cost_usd: { type: "number" },
      recovered_invoices: { type: "number" },
      revenue_recovered_usd: { type: "number" },
      float_saved_usd: { type: "number" },
      fee_income_usd: { type: "number" },
      relationship_risk_cost_usd: { type: "number" },
      net_gain_usd: { type: "number" },
      manual_emails: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["late_invoices", "cash_locked_usd", "float_cost_usd", "recovered_invoices", "revenue_recovered_usd", "float_saved_usd", "fee_income_usd", "relationship_risk_cost_usd", "net_gain_usd", "manual_emails", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "late_invoices": 60,
      "cash_locked_usd": 27000,
      "float_cost_usd": 189,
      "recovered_invoices": 21,
      "revenue_recovered_usd": 9450,
      "float_saved_usd": 66.15,
      "fee_income_usd": 351,
      "relationship_risk_cost_usd": 263.25,
      "net_gain_usd": 9603.9,
      "manual_emails": 2,
      "verdict": "automate_dunning",
      "money_note": "invoice late fee fit: dunning automation pulls cash back weeks early and the late fee collects more than the goodwill it risks - the stack pays for itself, switch it on and stop chasing invoices by hand",
      "headline": "automate_dunning: 30% of invoices run 14 days late, locking 27000.00 USD of cash at a 189.00 USD/month float cost - dunning recovers 21 invoices worth 9450.00 USD and late fees add 351.00 USD against a 263.25 USD relationship risk cost, net gain 9603.90 USD/month",
      "action": "turn on dunning automation with the late fee attached; re-run with your real payment-success uplift from a pilot month before rolling it across the whole ledger"
    },
  validate(q) {
    if (q?.invoices_monthly === undefined || String(q.invoices_monthly).trim() === "") return { ok: false, error: "INVOICES_MONTHLY_REQUIRED" };
    const invoices = Number(q.invoices_monthly);
    if (!Number.isInteger(invoices) || invoices < 1) return { ok: false, error: "INVOICES_MONTHLY_INVALID (INTEGER >= 1)" };
    if (q?.avg_invoice_usd === undefined || String(q.avg_invoice_usd).trim() === "") return { ok: false, error: "AVG_INVOICE_USD_REQUIRED" };
    const invoiceUsd = Number(q.avg_invoice_usd);
    if (!Number.isFinite(invoiceUsd) || invoiceUsd <= 0) return { ok: false, error: "AVG_INVOICE_USD_INVALID (POSITIVE NUMBER)" };
    const checks = [
      ["late_rate_pct", 0, 100, "LATE_RATE_PCT_INVALID (NUMBER 0..100)"],
      ["avg_days_late", 0, Infinity, "AVG_DAYS_LATE_INVALID (NON-NEGATIVE NUMBER)"],
      ["payment_success_uplift_pct", 0, 100, "PAYMENT_SUCCESS_UPLIFT_PCT_INVALID (NUMBER 0..100)"],
      ["fee_pct", 0, 100, "FEE_PCT_INVALID (NUMBER 0..100)"],
      ["relationship_risk_pct", 0, 100, "RELATIONSHIP_RISK_PCT_INVALID (NUMBER 0..100)"],
    ];
    const value = {
      invoices_monthly: invoices,
      avg_invoice_usd: invoiceUsd,
      late_rate_pct: 25,
      avg_days_late: 12,
      dunning_emails_sent: 0,
      payment_success_uplift_pct: 30,
      fee_pct: 1.5,
      relationship_risk_pct: 10,
    };
    for (const [key, min, max, err] of checks) {
      const raw = q[key];
      if (raw === undefined || String(raw).trim() === "") continue;
      const num = Number(raw);
      if (!Number.isFinite(num) || num < min || num > max) return { ok: false, error: err };
      value[key] = num;
    }
    const emailsRaw = q.dunning_emails_sent;
    if (emailsRaw !== undefined && String(emailsRaw).trim() !== "") {
      const emails = Number(emailsRaw);
      if (!Number.isInteger(emails) || emails < 0) return { ok: false, error: "DUNNING_EMAILS_SENT_INVALID (INTEGER >= 0)" };
      value.dunning_emails_sent = emails;
    }
    return { ok: true, value };
  },
  async run(v) {
    return invoiceLateFeeFit(v);
  },
};

export default invoiceLateFeeFitTool;
