// Churn sanity check: grade a SaaS seller's claimed churn against the raw
// customer numbers. Buyer-side diligence: agents feed the seller's claimed
// churn plus headcounts, get a verdict, the discrepancies, and the questions
// to put back to the seller. Pure math, no external calls.
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const pct = (x) => Math.round(x * 1000) / 10;

function num(v) {
  let s = String(v ?? "").replace(/[\s%]/g, "");
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, ""); // thousands
  else s = s.replace(/,/g, "."); // decimal comma
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

// Implied monthly churn from raw headcounts. With new logos, exact geometric
// solve; without, straight-line approximation on the average base.
export function impliedChurn(input) {
  const { customers_start, customers_end, new_customers, churned_customers, months } = input;
  const m = months > 0 ? months : 12;
  if (new_customers != null) {
    const base = customers_start + new_customers;
    if (base <= 0) return null;
    const ratio = customers_end / base;
    if (ratio <= 0) return 1;
    return 1 - Math.pow(ratio, 1 / m);
  }
  if (churned_customers != null) {
    const base = (customers_start + customers_end) / 2;
    if (base <= 0) return null;
    return churned_customers / (base * m);
  }
  return null;
}

export function sanityCheck(input) {
  const flags = [];
  const discrepancies = [];
  const claimed = input.churn_claimed_pct / 100;

  // 1. Cohort impossibility: end cannot exceed start + new logos
  if (input.new_customers != null && input.customers_end > input.customers_start + input.new_customers) {
    flags.push("impossible_cohort");
    discrepancies.push(
      `End headcount ${input.customers_end} exceeds start ${input.customers_start} + new logos ${input.new_customers}; the numbers cannot all be true.`
    );
  }

  // 2. Reported churned count vs claimed percentage
  if (input.churned_customers != null) {
    const avgBase = (input.customers_start + input.customers_end) / 2;
    const reportedPct = input.churned_customers / (avgBase * (input.months || 12));
    const drift = reportedPct / claimed;
    if (drift >= 1.5) {
      flags.push("churned_count_contradicts_claim");
      discrepancies.push(
        `Reported churned ${input.churned_customers} over ${input.months} months implies ${pct(reportedPct)}% monthly, but seller claims ${input.churn_claimed_pct}%. Claim is ${(drift).toFixed(1)}x lower than the raw count supports.`
      );
    }
  }

  // 3. Implied churn from net headcounts vs claim
  const implied = impliedChurn(input);
  if (implied != null) {
    const drift = implied / claimed;
    if (drift >= 2) {
      flags.push("implied_churn_much_higher");
      discrepancies.push(
        `Net headcount movement implies ${pct(implied)}% monthly churn vs claimed ${input.churn_claimed_pct}%. A ${Math.round(drift)}x gap usually means the claim excludes a churn spike or a one-off purge.`
      );
    } else if (drift >= 1.3) {
      flags.push("implied_churn_higher");
      discrepancies.push(
        `Net headcount movement implies ${pct(implied)}% monthly churn vs claimed ${input.churn_claimed_pct}% - mild tension, ask which period the claim covers.`
      );
    }
  }

  // 4. Revenue churn below logo churn with no pricing story
  if (input.revenue_churn_claimed_pct != null && input.revenue_churn_claimed_pct < input.churn_claimed_pct) {
    flags.push("revenue_churn_below_logo_churn");
    discrepancies.push(
      `Revenue churn ${input.revenue_churn_claimed_pct}% is below logo churn ${input.churn_claimed_pct}%: that implies net expansion from remaining customers. Ask for cohort-level net revenue retention to back it.`
    );
  }

  // 5. Claim implausibly low for the segment
  if (input.churn_claimed_pct < 0.5) {
    flags.push("claim_implausibly_low");
    discrepancies.push(
      `Claimed monthly churn ${input.churn_claimed_pct}% is under 0.5% - annual logo retention above 94%. Rare outside annual-contract enterprise; ask for the contract structure that makes it possible.`
    );
  }

  let verdict = "plausible";
  if (flags.includes("impossible_cohort") || flags.includes("churned_count_contradicts_claim")) verdict = "red_flag";
  else if (flags.length >= 2 || flags.includes("implied_churn_much_higher")) verdict = "stretched";
  else if (flags.length === 1) verdict = "stretched";

  // Dollars at risk
  let mrr_at_risk_usd = null;
  if (input.mrr_usd != null) {
    mrr_at_risk_usd = Math.round(input.mrr_usd * claimed * 12);
  }

  const walkAway =
    verdict === "red_flag"
      ? "Do not sign at the claimed churn. Get raw cohort exports or re-price the deal assuming the implied churn."
      : verdict === "stretched"
        ? "Treat the claim as optimistic. Model the deal at the implied churn and keep the walk-away number there."
        : "Numbers hang together. Still ask for a raw cohort export before signing - claims survive sanity checks more often than exports do.";

  return {
    verdict,
    flags,
    discrepancies,
    implied_monthly_churn_pct: implied != null ? pct(implied) : null,
    claimed_monthly_churn_pct: input.churn_claimed_pct,
    mrr_at_risk_usd_12mo: mrr_at_risk_usd,
    walk_away_note: walkAway,
    seller_questions: sellerQuestions(input, flags),
  };
}

function sellerQuestions(input, flags) {
  const q = [
    "Send the raw cohort export: customers at period start, gross new logos, gross churned logos, per month - not a summary slide.",
    "How is the claimed churn counted - logo churn or revenue churn, and what exactly is in the numerator?",
    "Which time window does the claimed churn cover, and does it include any recent quarter fully?",
    "How many of the customers at period start have already been with you 12+ months, and what is churn for that cohort alone?",
  ];
  if (flags.includes("impossible_cohort"))
    q.push("Your end headcount exceeds start plus new logos. Which of the three numbers is wrong?");
  if (flags.includes("churned_count_contradicts_claim") || flags.includes("implied_churn_much_higher"))
    q.push("Walk me through the quarter with the highest churn in the period - what happened and is it included in your claim?");
  if (flags.includes("revenue_churn_below_logo_churn"))
    q.push("Show net revenue retention by cohort that explains revenue churn below logo churn.");
  if (flags.includes("claim_implausibly_low"))
    q.push("What share of your customers are on annual contracts, and what happens at renewal season?");
  q.push(
    "What is gross revenue churn excluding expansion, per quarter, for the last four quarters?",
    "Have you had any customer purge, product sunset, or repricing event in the last 24 months?",
    "Of the churned customers, how many moved to a competitor you can name?"
  );
  return q.slice(0, 10);
}

export const churnSanityCheckTool = {
  slug: "x402-churn-sanity-check",
  path: "/api/x402/x402-churn-sanity-check",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno Churn Sanity Check",
  tags: ["saas", "churn", "diligence", "m-a", "due-diligence", "valuation"],
  description:
    "Churn sanity check for SaaS diligence (x402-churn-sanity-check): grade a seller's claimed churn against raw customer numbers. Implied churn from headcounts, cohort impossibility, churned-count drift, revenue-below-logo flag, MRR at risk, verdict plausible/stretched/red_flag plus 10 seller questions. $0.005 USDC on Base. Params: churn_claimed_pct=, customers_start=, customers_end= required; churned_customers=, new_customers=, months=, mrr_usd=, revenue_churn_claimed_pct= optional.",
  params: {
    churn_claimed_pct: { description: "Seller's claimed monthly churn, percent" },
    customers_start: { description: "Customers at period start" },
    customers_end: { description: "Customers at period end" },
    churned_customers: { description: "Churned customers reported over the period" },
    new_customers: { description: "New customers won over the period" },
    months: { description: "Period length in months (default 12)" },
    mrr_usd: { description: "Current MRR in USD, for dollars-at-risk" },
    revenue_churn_claimed_pct: { description: "Seller's claimed monthly revenue churn, percent" },
  },
  required: ["churn_claimed_pct", "customers_start", "customers_end"],
  exampleQuery: {
    churn_claimed_pct: "1.5",
    customers_start: "400",
    customers_end: "520",
    churned_customers: "96",
    new_customers: "216",
    months: "12",
    mrr_usd: "85000",
  },
  outputSchema: {
    type: "object",
    properties: {
      verdict: { type: "string", enum: ["plausible", "stretched", "red_flag"] },
      flags: { type: "array", items: { type: "string" } },
      discrepancies: { type: "array", items: { type: "string" } },
      implied_monthly_churn_pct: { type: ["number", "null"] },
      claimed_monthly_churn_pct: { type: "number" },
      mrr_at_risk_usd_12mo: { type: ["number", "null"] },
      walk_away_note: { type: "string" },
      seller_questions: { type: "array", items: { type: "string" }, maxItems: 10 },
    },
    required: ["verdict", "flags", "discrepancies", "walk_away_note", "seller_questions"],
  },
  outputExample: {
    verdict: "plausible",
    flags: [],
    discrepancies: [],
    implied_monthly_churn_pct: 1.4,
    claimed_monthly_churn_pct: 1.5,
    mrr_at_risk_usd_12mo: 15300,
    walk_away_note:
      "Numbers hang together. Still ask for a raw cohort export before signing - claims survive sanity checks more often than exports do.",
    seller_questions: [
      "Send the raw cohort export: customers at period start, gross new logos, gross churned logos, per month - not a summary slide.",
      "How is the claimed churn counted - logo churn or revenue churn, and what exactly is in the numerator?",
      "Which time window does the claimed churn cover, and does it include any recent quarter fully?",
      "How many of the customers at period start have already been with you 12+ months, and what is churn for that cohort alone?",
      "What is gross revenue churn excluding expansion, per quarter, for the last four quarters?",
      "Have you had any customer purge, product sunset, or repricing event in the last 24 months?",
      "Of the churned customers, how many moved to a competitor you can name?",
    ],
  },
  validate(q) {
    const out = {};
    for (const k of ["churn_claimed_pct", "customers_start", "customers_end", "churned_customers", "new_customers", "months", "mrr_usd", "revenue_churn_claimed_pct"]) {
      if (q[k] == null || String(q[k]).trim() === "") continue;
      const n = num(q[k]);
      if (n == null || n < 0) return { ok: false, error: "invalid_" + k, hint: "must be a non-negative number" };
      out[k] = n;
    }
    for (const k of this.required) {
      if (out[k] == null) return { ok: false, error: "missing_" + k, hint: `required: ${this.required.join(", ")}` };
    }
    if (out.churn_claimed_pct > 100) return { ok: false, error: "invalid_churn_claimed_pct", hint: "percent, 0-100" };
    if (out.months != null && (out.months < 1 || out.months > 120)) return { ok: false, error: "invalid_months", hint: "1-120" };
    return { ok: true, value: out };
  },
  async run(v) {
    const input = {
      churn_claimed_pct: v.churn_claimed_pct,
      customers_start: v.customers_start,
      customers_end: v.customers_end,
      churned_customers: v.churned_customers ?? null,
      new_customers: v.new_customers ?? null,
      months: v.months ?? 12,
      mrr_usd: v.mrr_usd ?? null,
      revenue_churn_claimed_pct: v.revenue_churn_claimed_pct ?? null,
    };
    return { ok: true, result: sanityCheck(input) };
  },
};
