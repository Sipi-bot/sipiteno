// x402-split-payout-fit: December 2026 gave Solana x402 merchants atomic
// multi-payee splits. The @x402/svm 2.33.0 release (2 Dec 2026, Solana
// Compass) lets one x402 payment settle to a merchant plus up to eight
// other recipients at once, in one atomic transaction, for fees,
// commissions, and revenue shares. Before this, marketplaces and
// resellers paid each recipient by hand: payouts one by one, each with its
// own labor, gas, and transfer fees. This tool prices the switch: what
// manual payouts cost you per month, what an atomic split costs, and
// whether the split pays for itself. News -> product lane from the
// December 2026 agentic-economy sweep. Deterministic math, no account,
// $0.002 on Base.

const round2 = (n) => Math.round(n * 100) / 100;

function splitPayoutFit(v) {
  const manual_total_usd_month = round2(v.monthly_split_payments * v.manual_payout_usd_each);
  const split_total_usd_month = round2(v.monthly_split_payments * v.split_overhead_usd_per_payment);
  const savings_usd_month = round2(manual_total_usd_month - split_total_usd_month);
  let verdict;
  if (v.payees_count > 9) verdict = "split_cap_exceeded";
  else if (savings_usd_month > 0) verdict = "adopt_atomic_splits";
  else verdict = "keep_manual";
  const copy = {
    adopt_atomic_splits: {
      money_note:
        "atomic splits: @x402/svm 2.33.0 settles one payment to you and up to eight other recipients in a single atomic transaction, so your manual payout cost converts into one small per-payment overhead and the difference is your savings",
      action: "move fee, commission, and revenue-share payees onto atomic splits and re-run this tool when your payee count or volume changes",
    },
    keep_manual: {
      money_note:
        "atomic splits: at your volume the per-payment split overhead does not beat your current manual payout cost, so the switch would pay for complexity without paying for itself",
      action: "stay on manual payouts and re-run this tool after volume grows or the split overhead drops",
    },
    split_cap_exceeded: {
      money_note:
        "atomic splits: the current @x402/svm split supports a merchant plus up to eight recipients, so your payee count needs batching into grouped splits before atomic settlement can replace manual payouts",
      action: "group payees into batches of nine or fewer and re-run this tool per batch",
    },
  };
  const headline = `atomic splits: ${v.payees_count} payees across ${v.monthly_split_payments} split payments per month - manual payouts cost $${manual_total_usd_month}/mo vs $${split_total_usd_month}/mo atomic, saving $${savings_usd_month}/mo - verdict ${verdict}`;
  return {
    manual_total_usd_month,
    split_total_usd_month,
    savings_usd_month,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "manual_total_usd_month = monthly_split_payments * manual_payout_usd_each; split_total_usd_month = monthly_split_payments * split_overhead_usd_per_payment; savings_usd_month = manual_total_usd_month - split_total_usd_month; verdict split_cap_exceeded if payees_count > 9 (one x402 payment settles to a merchant plus up to eight recipients per @x402/svm 2.33.0), else adopt_atomic_splits if savings > 0, else keep_manual.",
  };
}

export const splitPayoutFitTool = {
  slug: "x402-split-payout-fit",
  path: "/api/x402/x402-split-payout-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Split Payout Fit",
  tags: ["x402", "payments", "apis"],
  description:
    "x402-split-payout-fit: @x402/svm 2.33.0 (2 Dec 2026) settles one x402 payment to a merchant plus up to eight recipients atomically on Solana - fees, commissions, revenue shares without manual payouts. Send payees_count=2..9+, monthly_split_payments=, manual_payout_usd_each=, split_overhead_usd_per_payment= to price manual vs atomic payout cost per month and get an adopt/keep verdict. Deterministic math, no account, $0.002 on Base.",
  params: {
    payees_count: { description: "recipients per split payment including you, integer 1-50, required" },
    monthly_split_payments: { description: "split payments per month, integer, required" },
    manual_payout_usd_each: { description: "all-in cost of one manual payout (labor, fees, gas), USD, required" },
    split_overhead_usd_per_payment: { description: "per-payment cost of the atomic split, USD, required" },
  },
  required: ["payees_count", "monthly_split_payments", "manual_payout_usd_each", "split_overhead_usd_per_payment"],
  exampleQuery: {
    payees_count: "4",
    monthly_split_payments: "600",
    manual_payout_usd_each: "0.85",
    split_overhead_usd_per_payment: "0.02",
  },
  outputSchema: {
    type: "object",
    properties: {
      manual_total_usd_month: { type: "number" },
      split_total_usd_month: { type: "number" },
      savings_usd_month: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["manual_total_usd_month", "split_total_usd_month", "savings_usd_month", "verdict", "money_note", "headline", "action", "formula_note"],
  },
  outputExample: {
    manual_total_usd_month: 510,
    split_total_usd_month: 12,
    savings_usd_month: 498,
    verdict: "adopt_atomic_splits",
    money_note:
      "atomic splits: @x402/svm 2.33.0 settles one payment to you and up to eight other recipients in a single atomic transaction, so your manual payout cost converts into one small per-payment overhead and the difference is your savings",
    headline:
      "atomic splits: 4 payees across 600 split payments per month - manual payouts cost $510/mo vs $12/mo atomic, saving $498/mo - verdict adopt_atomic_splits",
    action: "move fee, commission, and revenue-share payees onto atomic splits and re-run this tool when your payee count or volume changes",
    formula_note:
      "manual_total_usd_month = monthly_split_payments * manual_payout_usd_each; split_total_usd_month = monthly_split_payments * split_overhead_usd_per_payment; savings_usd_month = manual_total_usd_month - split_total_usd_month; verdict split_cap_exceeded if payees_count > 9 (one x402 payment settles to a merchant plus up to eight recipients per @x402/svm 2.33.0), else adopt_atomic_splits if savings > 0, else keep_manual.",
  },
  validate(q) {
    const num = (k, opts = {}) => {
      const r = q?.[k];
      const n = Number(r);
      if (r === undefined || r === "" || !Number.isFinite(n)) return { ok: false, error: `missing_${k}`, hint: `send ${k}= as a number` };
      if (opts.int && !Number.isInteger(n)) return { ok: false, error: `bad_${k}`, hint: `${k} must be an integer` };
      if (opts.min !== undefined && n < opts.min) return { ok: false, error: `bad_${k}`, hint: `${k} must be >= ${opts.min}` };
      if (opts.max !== undefined && n > opts.max) return { ok: false, error: `bad_${k}`, hint: `${k} must be <= ${opts.max}` };
      return { ok: true, n };
    };
    const payees = num("payees_count", { int: true, min: 1, max: 50 });
    if (!payees.ok) return payees;
    const payments = num("monthly_split_payments", { int: true, min: 1, max: 10000000 });
    if (!payments.ok) return payments;
    const manual = num("manual_payout_usd_each", { min: 0, max: 100000 });
    if (!manual.ok) return manual;
    const overhead = num("split_overhead_usd_per_payment", { min: 0, max: 100000 });
    if (!overhead.ok) return overhead;
    return {
      ok: true,
      value: {
        payees_count: payees.n,
        monthly_split_payments: payments.n,
        manual_payout_usd_each: manual.n,
        split_overhead_usd_per_payment: overhead.n,
      },
    };
  },
  run(v) {
    return splitPayoutFit(v);
  },
};
