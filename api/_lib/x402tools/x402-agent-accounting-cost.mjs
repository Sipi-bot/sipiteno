// x402-agent-accounting-cost: QuickBooks/Xero-bill-shock analog for agentic
// economy - what does bookkeeping cost the agent operation? Seats plus
// reconciliation labor on unmatched transactions, returning raise_automatch /
// consolidate_seats / accounting_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function accountingCost(v) {
  const seat_cost_usd = round2(v.seats * v.seat_cost_usd);
  const unmatched_transactions = Math.round(v.transactions_per_month * (1 - v.auto_match_pct / 100));
  const recon_cost_usd = round2(v.recon_hours * v.hourly_rate_usd);
  const total_monthly_usd = round2(seat_cost_usd + recon_cost_usd);
  const per_transaction_usd = round2(total_monthly_usd / v.transactions_per_month);
  let verdict;
  if (recon_cost_usd > 360) verdict = "raise_automatch";
  else if (per_transaction_usd > 1) verdict = "consolidate_seats";
  else verdict = "accounting_healthy";
  const copy = {
    raise_automatch: {
      money_note: "accounting: reconciliation hours cost more than the seats - humans are matching transactions software could auto-match",
      action: "raise the auto-match threshold with an agent-side categorizer and keep humans only on exceptions",
    },
    consolidate_seats: {
      money_note: "accounting: cost per transaction passed a dollar at this volume - too many seats for the transaction flow",
      action: "consolidate seats to active bookkeepers and run the rest read-only before paying for another month",
    },
    accounting_healthy: {
      money_note: "accounting: cost per transaction is healthy at this volume and match rate",
      action: "no action needed; re-check when transactions or seats double",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month across ${v.transactions_per_month} transactions (${per_transaction_usd.toFixed(2)} USD/transaction, ${unmatched_transactions} unmatched)`;
  return {
    seat_cost_usd,
    unmatched_transactions,
    recon_cost_usd,
    total_monthly_usd,
    per_transaction_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const accountingCostTool = {
  slug: "x402-agent-accounting-cost",
  path: "/api/x402/x402-agent-accounting-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Accounting Cost",
  tags: ["agent-tools", "finance", "cost"],
  description:
    "x402-agent-accounting-cost: what does bookkeeping cost the agent operation? Seats x price plus reconciliation labor x rate on unmatched transactions, returning per-transaction USD and raise_automatch / consolidate_seats / accounting_healthy. Params: seats=, transactions_per_month= (required), seat_cost_usd=, recon_hours=, hourly_rate_usd=, auto_match_pct=. Deterministic math, no account, $0.002 on Base.",
  params: {
    seats: { description: "bookkeeper seats, required" },
    transactions_per_month: { description: "transactions posted per month, required" },
    seat_cost_usd: { description: "per-seat monthly price, default 35" },
    recon_hours: { description: "manual reconciliation hours per month, default 8" },
    hourly_rate_usd: { description: "bookkeeper hourly rate, default 45" },
    auto_match_pct: { description: "percent transactions auto-matched 0-100, default 60" },
  },
  required: ["seats", "transactions_per_month"],
  exampleQuery: {
    seats: "6",
    transactions_per_month: "2400",
    seat_cost_usd: "35",
    recon_hours: "9",
    hourly_rate_usd: "45",
    auto_match_pct: "60",
  },
  outputSchema: { type: "object", properties: { seat_cost_usd: { type: "number" }, unmatched_transactions: { type: "number" }, recon_cost_usd: { type: "number" }, total_monthly_usd: { type: "number" }, per_transaction_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd", "per_transaction_usd"] },
  outputExample: {
    seat_cost_usd: 210,
    unmatched_transactions: 960,
    recon_cost_usd: 405,
    total_monthly_usd: 615,
    per_transaction_usd: 0.26,
    verdict: "raise_automatch",
    money_note: "accounting: reconciliation hours cost more than the seats - humans are matching transactions software could auto-match",
    headline: "raise_automatch: 615.00 USD/month across 2400 transactions (0.26 USD/transaction, 960 unmatched)",
    action: "raise the auto-match threshold with an agent-side categorizer and keep humans only on exceptions",
  },
  validate(q) {
    const seats = Number(q?.seats);
    if (!Number.isInteger(seats) || seats < 1) return { ok: false, error: "SEATS_INVALID (integer >= 1)" };
    const transactions_per_month = Number(q.transactions_per_month);
    if (!Number.isInteger(transactions_per_month) || transactions_per_month < 1) return { ok: false, error: "TRANSACTIONS_PER_MONTH_INVALID (integer >= 1)" };
    const seat_cost_usd = q.seat_cost_usd !== undefined && q.seat_cost_usd !== "" ? Number(q.seat_cost_usd) : 35;
    if (!Number.isFinite(seat_cost_usd) || seat_cost_usd <= 0) return { ok: false, error: "SEAT_COST_USD_INVALID (positive number)" };
    const recon_hours = q.recon_hours !== undefined && q.recon_hours !== "" ? Number(q.recon_hours) : 8;
    if (!Number.isFinite(recon_hours) || recon_hours < 0) return { ok: false, error: "RECON_HOURS_INVALID (number >= 0)" };
    const hourly_rate_usd = q.hourly_rate_usd !== undefined && q.hourly_rate_usd !== "" ? Number(q.hourly_rate_usd) : 45;
    if (!Number.isFinite(hourly_rate_usd) || hourly_rate_usd <= 0) return { ok: false, error: "HOURLY_RATE_USD_INVALID (positive number)" };
    const auto_match_pct = q.auto_match_pct !== undefined && q.auto_match_pct !== "" ? Number(q.auto_match_pct) : 60;
    if (!Number.isFinite(auto_match_pct) || auto_match_pct < 0 || auto_match_pct > 100) return { ok: false, error: "AUTO_MATCH_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { seats, transactions_per_month, seat_cost_usd, recon_hours, hourly_rate_usd, auto_match_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return accountingCost(w.value);
  },
};

export default accountingCostTool;
