// x402-dunning-recovery-roi: before an agent's billing stack writes failed
// payments off as churn, price what a Baremetrics-Recover-style dunning
// sequence would actually recover. Failed revenue times a realistic recovery
// rate, minus per-attempt dunning fees and the manual chase labor it replaces.
// One call answers "is a dunning machine worth running this month":
// run_dunning / tune_sequence / skip_dunning. Pure math, no network. $0.002
// USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;
// explicit-default picker so legitimate zero inputs (0% rate, 0 chase hours,
// 0 fee) are honored instead of being swapped for the default
const numOr = (v, d) => {
  if (v === undefined || v === null || String(v).trim() === "") return d;
  const x = Number(v);
  return Number.isNaN(x) ? d : x;
};

export function dunningVerdict(net_monthly, rate_pct) {
  if (net_monthly > 0 && rate_pct >= 25) return "run_dunning";
  if (net_monthly > 0) return "tune_sequence";
  return "skip_dunning";
}

export function dunningRecoveryRoi({
  failed_payments_count,
  avg_failed_payment_usd,
  dunning_recovery_rate_pct,
  dunning_fee_per_attempt_usd,
  attempts_per_failed_payment,
  manual_chase_hours_monthly,
  ops_hourly_usd,
} = {}) {
  const count = Number(failed_payments_count);
  const avg = Number(avg_failed_payment_usd);
  const rate = numOr(dunning_recovery_rate_pct, 30);
  const fee = numOr(dunning_fee_per_attempt_usd, 0.05);
  const attempts = numOr(attempts_per_failed_payment, 3);
  const hours = numOr(manual_chase_hours_monthly, 2);
  const hourly = numOr(ops_hourly_usd, 35);

  const gross_recoverable = r2(count * avg);
  const recovered_usd = r2((gross_recoverable * rate) / 100);
  const dunning_fee_cost = r2(count * attempts * fee);
  const labor_cost = r2(hours * hourly);
  const net_monthly = r2(recovered_usd - dunning_fee_cost - labor_cost);
  const net_per_failed_dollar = gross_recoverable > 0 ? r4(net_monthly / gross_recoverable) : 0;
  const verdict = dunningVerdict(net_monthly, rate);

  const copy = {
    run_dunning: {
      money_note: "dunning recovery cost: automated retries keep a solid share of failed revenue and the per-attempt fees plus chase labor are rounding errors next to the recovery - run the dunning sequence this month",
      headline: `run_dunning: ${count} failed payments recover ${recovered_usd.toFixed(2)} USD, costing ${(dunning_fee_cost + labor_cost).toFixed(2)} USD in fees plus labor - net ${net_monthly.toFixed(2)} USD monthly (${net_per_failed_dollar.toFixed(4)} USD per failed dollar)`,
      action: "route failed payments into the dunning sequence; re-run if the recovery rate slips under 25 pct or the per-attempt fee rises",
    },
    tune_sequence: {
      money_note: "dunning recovery cost: retries still clear their fees and labor but the recovery rate is under 25 pct - the money is there, the sequence timing and copy are not",
      headline: `tune_sequence: ${count} failed payments recover ${recovered_usd.toFixed(2)} USD, costing ${(dunning_fee_cost + labor_cost).toFixed(2)} USD in fees plus labor - net ${net_monthly.toFixed(2)} USD monthly (${net_per_failed_dollar.toFixed(4)} USD per failed dollar)`,
      action: "keep dunning on but rework retry timing, card-updater links and dunning copy; re-run once the recovery rate clears 25 pct",
    },
    skip_dunning: {
      money_note: "dunning recovery cost: fees plus chase labor eat the whole recovery at this volume and rate - writing the failed payments off is the cheaper contract this month",
      headline: `skip_dunning: ${count} failed payments recover ${recovered_usd.toFixed(2)} USD but fees plus labor cost ${(dunning_fee_cost + labor_cost).toFixed(2)} USD - the dunning machine loses ${Math.abs(net_monthly).toFixed(2)} USD monthly`,
      action: "skip automated dunning and keep manual chase only; re-run if the per-attempt fee drops or the average failed payment grows",
    },
  };

  return {
    gross_recoverable,
    recovered_usd,
    dunning_fee_cost,
    labor_cost,
    net_monthly,
    net_per_failed_dollar,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const dunningRecoveryRoiTool = {
  slug: "x402-dunning-recovery-roi",
  path: "/api/x402/x402-dunning-recovery-roi",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Dunning Recovery ROI",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-dunning-recovery-roi prices failed-payment recovery: gross recoverable, dunning fees per attempt, chase labor, net monthly, net per failed dollar, run_dunning / tune_sequence / skip_dunning. Pure math, no network. $0.002 on Base. Params: failed_payments_count= (required), avg_failed_payment_usd= (required), dunning_recovery_rate_pct= (default 30), dunning_fee_per_attempt_usd= (default 0.05), attempts_per_failed_payment=, manual_chase_hours_monthly=, ops_hourly_usd=.",
  params: {
    failed_payments_count: { description: "failed payments per month, required, integer >= 1" },
    avg_failed_payment_usd: { description: "average failed payment value in USD, required, > 0" },
    dunning_recovery_rate_pct: { description: "share of failed revenue the dunning sequence recovers, pct, default 30" },
    dunning_fee_per_attempt_usd: { description: "provider fee per dunning attempt in USD, default 0.05" },
    attempts_per_failed_payment: { description: "dunning attempts per failed payment, integer >= 1, default 3" },
    manual_chase_hours_monthly: { description: "operator hours per month spent chasing failed payments by hand, default 2" },
    ops_hourly_usd: { description: "operator hourly rate in USD, default 35" },
  },
  required: ["failed_payments_count", "avg_failed_payment_usd"],
  exampleQuery: {
    failed_payments_count: "60",
    avg_failed_payment_usd: "85",
    dunning_recovery_rate_pct: "35",
    dunning_fee_per_attempt_usd: "0.05",
    attempts_per_failed_payment: "3",
    manual_chase_hours_monthly: "2",
    ops_hourly_usd: "35",
  },
  outputSchema: {
    type: "object",
    properties: {
      gross_recoverable: { type: "number" },
      recovered_usd: { type: "number" },
      dunning_fee_cost: { type: "number" },
      labor_cost: { type: "number" },
      net_monthly: { type: "number" },
      net_per_failed_dollar: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["gross_recoverable", "recovered_usd", "dunning_fee_cost", "labor_cost", "net_monthly", "net_per_failed_dollar", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "gross_recoverable": 5100,
      "recovered_usd": 1785,
      "dunning_fee_cost": 9,
      "labor_cost": 70,
      "net_monthly": 1706,
      "net_per_failed_dollar": 0.3345,
      "verdict": "run_dunning",
      "money_note": "dunning recovery cost: automated retries keep a solid share of failed revenue and the per-attempt fees plus chase labor are rounding errors next to the recovery - run the dunning sequence this month",
      "headline": "run_dunning: 60 failed payments recover 1785.00 USD, costing 79.00 USD in fees plus labor - net 1706.00 USD monthly (0.3345 USD per failed dollar)",
      "action": "route failed payments into the dunning sequence; re-run if the recovery rate slips under 25 pct or the per-attempt fee rises"
    },
  validate(q) {
    if (q?.failed_payments_count === undefined || String(q.failed_payments_count).trim() === "") return { ok: false, error: "FAILED_PAYMENTS_COUNT_REQUIRED" };
    const count = Number(q.failed_payments_count);
    if (!Number.isInteger(count) || count < 1) return { ok: false, error: "FAILED_PAYMENTS_COUNT_INVALID (INTEGER >= 1)" };
    if (q?.avg_failed_payment_usd === undefined || String(q.avg_failed_payment_usd).trim() === "") return { ok: false, error: "AVG_FAILED_PAYMENT_USD_REQUIRED" };
    const avg = Number(q.avg_failed_payment_usd);
    if (!Number.isFinite(avg) || avg <= 0) return { ok: false, error: "AVG_FAILED_PAYMENT_USD_INVALID (POSITIVE NUMBER)" };
    const rateRaw = q.dunning_recovery_rate_pct;
    if (rateRaw !== undefined && String(rateRaw).trim() !== "") {
      const rate = Number(rateRaw);
      if (!Number.isFinite(rate) || rate < 0 || rate > 100) return { ok: false, error: "DUNNING_RECOVERY_RATE_PCT_INVALID (0-100 NUMBER)" };
    }
    const feeRaw = q.dunning_fee_per_attempt_usd;
    if (feeRaw !== undefined && String(feeRaw).trim() !== "") {
      const fee = Number(feeRaw);
      if (!Number.isFinite(fee) || fee < 0) return { ok: false, error: "DUNNING_FEE_PER_ATTEMPT_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const attemptsRaw = q.attempts_per_failed_payment;
    if (attemptsRaw !== undefined && String(attemptsRaw).trim() !== "") {
      const attempts = Number(attemptsRaw);
      if (!Number.isInteger(attempts) || attempts < 1) return { ok: false, error: "ATTEMPTS_PER_FAILED_PAYMENT_INVALID (INTEGER >= 1)" };
    }
    const hoursRaw = q.manual_chase_hours_monthly;
    if (hoursRaw !== undefined && String(hoursRaw).trim() !== "") {
      const hours = Number(hoursRaw);
      if (!Number.isFinite(hours) || hours < 0) return { ok: false, error: "MANUAL_CHASE_HOURS_MONTHLY_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const hourlyRaw = q.ops_hourly_usd;
    if (hourlyRaw !== undefined && String(hourlyRaw).trim() !== "") {
      const hourly = Number(hourlyRaw);
      if (!Number.isFinite(hourly) || hourly <= 0) return { ok: false, error: "OPS_HOURLY_USD_INVALID (POSITIVE NUMBER)" };
    }
    return { ok: true, value: {
      failed_payments_count: count,
      avg_failed_payment_usd: avg,
      dunning_recovery_rate_pct: rateRaw === undefined || String(rateRaw).trim() === "" ? 30 : Number(rateRaw),
      dunning_fee_per_attempt_usd: feeRaw === undefined || String(feeRaw).trim() === "" ? 0.05 : Number(feeRaw),
      attempts_per_failed_payment: attemptsRaw === undefined || String(attemptsRaw).trim() === "" ? 3 : Number(attemptsRaw),
      manual_chase_hours_monthly: hoursRaw === undefined || String(hoursRaw).trim() === "" ? 2 : Number(hoursRaw),
      ops_hourly_usd: hourlyRaw === undefined || String(hourlyRaw).trim() === "" ? 35 : Number(hourlyRaw),
    } };
  },
  async run(v) {
    return dunningRecoveryRoi(v);
  },
};

export default dunningRecoveryRoiTool;
