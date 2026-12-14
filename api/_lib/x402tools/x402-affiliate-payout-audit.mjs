// x402-affiliate-payout-audit: before an agent blesses the next PartnerStack /
// Refersion style payout run, audit the month's affiliate commissions for
// overpayment. Refunded orders still got paid commission, cookie-overlap
// double attribution pads the total, and auditing the ledger costs operator
// hours. One call answers "is reclaiming worth the labor": audit_now /
// sample_audit / clean_books. Pure math, no network. $0.002 USDC on Base.
// Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;

export function affiliateVerdict(net_reclaim, audit_labor, payout_threshold_usd) {
  if (net_reclaim <= 0) return "clean_books";
  if (net_reclaim > audit_labor * 2 && net_reclaim >= payout_threshold_usd) return "audit_now";
  return "sample_audit";
}

export function affiliatePayoutAudit({ affiliate_sales_month, commission_pct, refund_rate_pct, cookie_overlap_pct, payout_threshold_usd, audit_cost_hours, ops_hourly_usd } = {}) {
  const sales = Number(affiliate_sales_month);
  const pct = Number(commission_pct);
  const refundPct = Number(refund_rate_pct) || 0;
  const overlapPct = Number(cookie_overlap_pct) || 0;
  const threshold = Number(payout_threshold_usd) || 0;
  const hours = Number(audit_cost_hours) || 2;
  const hourly = Number(ops_hourly_usd) || 35;

  const gross_commission_usd = r2(sales * (pct / 100));
  const refund_clawback_usd = r2(gross_commission_usd * (refundPct / 100));
  const overlap_suspect_usd = r2(gross_commission_usd * (overlapPct / 100));
  const reclaimable_estimate = r2(refund_clawback_usd + overlap_suspect_usd);
  const audit_labor = r2(hours * hourly);
  const net_reclaim = r2(reclaimable_estimate - audit_labor);
  const verdict = affiliateVerdict(net_reclaim, audit_labor, threshold);

  const copy = {
    audit_now: {
      money_note: "affiliate payout audit: refund clawbacks plus cookie-overlap suspects dwarf the labor of pulling the ledger - netting well past twice the audit hours, so pause the next payout run and reclaim before the money leaves",
      headline: `audit_now: ${sales.toFixed(2)} USD affiliate revenue at ${pct}% commission pays ${gross_commission_usd.toFixed(2)} USD gross - reclaimable ${reclaimable_estimate.toFixed(2)} USD (refunds ${refund_clawback_usd.toFixed(2)} + overlap ${overlap_suspect_usd.toFixed(2)}) costs ${audit_labor.toFixed(2)} USD to audit, net ${net_reclaim.toFixed(2)} USD`,
      action: "hold the payout run, pull the refunded and cookie-overlapping orders from the ledger and claw back the commission - re-run with the confirmed refund and overlap rates after the first reclaim wave",
    },
    sample_audit: {
      money_note: "affiliate payout audit: the reclaim estimate is real but thin against the audit labor - pull a sample of refunded and overlapping sales first and only scale the audit if the sample confirms the rates",
      action: "sample 20-30 flagged orders to confirm the refund and overlap rates, then re-run with the confirmed figures - scale to a full audit only if the sample pushes net_reclaim past twice the labor",
    },
    clean_books: {
      money_note: "affiliate payout audit: refunds and overlap do not cover the labor of auditing at this volume - the books look clean, let the payout run and re-check next month",
      headline: `clean_books: ${sales.toFixed(2)} USD affiliate revenue at ${pct}% commission pays ${gross_commission_usd.toFixed(2)} USD gross - reclaimable ${reclaimable_estimate.toFixed(2)} USD does not beat ${audit_labor.toFixed(2)} USD of audit labor, net ${net_reclaim.toFixed(2)} USD`,
      action: "release the payout run as-is; re-run next month or whenever refund_rate_pct or cookie_overlap_pct jump above the levels audited here",
    },
  };

  return {
    gross_commission_usd,
    refund_clawback_usd,
    overlap_suspect_usd,
    reclaimable_estimate,
    audit_labor,
    net_reclaim,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const affiliatePayoutAuditTool = {
  slug: "x402-affiliate-payout-audit",
  path: "/api/x402/x402-affiliate-payout-audit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Affiliate Payout Audit",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-affiliate-payout-audit audits a month of affiliate commissions for overpayment: refund clawbacks owed back, cookie-overlap double attribution, reclaim vs audit labor. PartnerStack / Refersion analog. Returns reclaimable_estimate, audit_labor, net_reclaim, audit_now / sample_audit / clean_books. Pure math, $0.002 on Base. Params: affiliate_sales_month=, commission_pct= (both required), refund_rate_pct=, cookie_overlap_pct=, payout_threshold_usd=, audit_cost_hours=, ops_hourly_usd=.",
  params: {
    affiliate_sales_month: { description: "affiliate-attributed sales revenue for the month in USD, required, > 0" },
    commission_pct: { description: "affiliate commission rate in percent, required, 0-100" },
    refund_rate_pct: { description: "share of affiliate sales later refunded, percent, default 5" },
    cookie_overlap_pct: { description: "share of conversions with suspicious cookie overlap, percent, default 2" },
    payout_threshold_usd: { description: "minimum payout worth holding for an audit, USD, default 50" },
    audit_cost_hours: { description: "operator hours to audit the month's ledger, default 2" },
    ops_hourly_usd: { description: "operator hourly rate in USD, default 35" },
  },
  required: ["affiliate_sales_month", "commission_pct"],
  exampleQuery: {
    affiliate_sales_month: "27000",
    commission_pct: "20",
    refund_rate_pct: "5",
    cookie_overlap_pct: "2",
    payout_threshold_usd: "50",
    audit_cost_hours: "2",
    ops_hourly_usd: "35",
  },
  outputSchema: {
    type: "object",
    properties: {
      gross_commission_usd: { type: "number" },
      refund_clawback_usd: { type: "number" },
      overlap_suspect_usd: { type: "number" },
      reclaimable_estimate: { type: "number" },
      audit_labor: { type: "number" },
      net_reclaim: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["gross_commission_usd", "refund_clawback_usd", "overlap_suspect_usd", "reclaimable_estimate", "audit_labor", "net_reclaim", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "gross_commission_usd": 5400,
      "refund_clawback_usd": 270,
      "overlap_suspect_usd": 108,
      "reclaimable_estimate": 378,
      "audit_labor": 70,
      "net_reclaim": 308,
      "verdict": "audit_now",
      "money_note": "affiliate payout audit: refund clawbacks plus cookie-overlap suspects dwarf the labor of pulling the ledger - netting well past twice the audit hours, so pause the next payout run and reclaim before the money leaves",
      "headline": "audit_now: 27000.00 USD affiliate revenue at 20% commission pays 5400.00 USD gross - reclaimable 378.00 USD (refunds 270.00 + overlap 108.00) costs 70.00 USD to audit, net 308.00 USD",
      "action": "hold the payout run, pull the refunded and cookie-overlapping orders from the ledger and claw back the commission - re-run with the confirmed refund and overlap rates after the first reclaim wave"
    },
  validate(q) {
    if (q?.affiliate_sales_month === undefined || String(q.affiliate_sales_month).trim() === "") return { ok: false, error: "AFFILIATE_SALES_MONTH_REQUIRED" };
    const sales = Number(q.affiliate_sales_month);
    if (!Number.isFinite(sales) || sales <= 0) return { ok: false, error: "AFFILIATE_SALES_MONTH_INVALID (POSITIVE NUMBER)" };
    if (q?.commission_pct === undefined || String(q.commission_pct).trim() === "") return { ok: false, error: "COMMISSION_PCT_REQUIRED" };
    const pct = Number(q.commission_pct);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) return { ok: false, error: "COMMISSION_PCT_INVALID (0-100)" };
    const pctBound = (raw, name) => {
      if (raw === undefined || String(raw).trim() === "") return null;
      const v = Number(raw);
      if (!Number.isFinite(v) || v < 0 || v > 100) return { ok: false, error: `${name}_INVALID (0-100)` };
      return null;
    };
    const refundErr = pctBound(q.refund_rate_pct, "REFUND_RATE_PCT");
    if (refundErr) return refundErr;
    const overlapErr = pctBound(q.cookie_overlap_pct, "COOKIE_OVERLAP_PCT");
    if (overlapErr) return overlapErr;
    const thresholdRaw = q.payout_threshold_usd;
    if (thresholdRaw !== undefined && String(thresholdRaw).trim() !== "") {
      const threshold = Number(thresholdRaw);
      if (!Number.isFinite(threshold) || threshold < 0) return { ok: false, error: "PAYOUT_THRESHOLD_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const hoursRaw = q.audit_cost_hours;
    if (hoursRaw !== undefined && String(hoursRaw).trim() !== "") {
      const hours = Number(hoursRaw);
      if (!Number.isFinite(hours) || hours <= 0) return { ok: false, error: "AUDIT_COST_HOURS_INVALID (POSITIVE NUMBER)" };
    }
    const hourlyRaw = q.ops_hourly_usd;
    if (hourlyRaw !== undefined && String(hourlyRaw).trim() !== "") {
      const hourly = Number(hourlyRaw);
      if (!Number.isFinite(hourly) || hourly <= 0) return { ok: false, error: "OPS_HOURLY_USD_INVALID (POSITIVE NUMBER)" };
    }
    return { ok: true, value: {
      affiliate_sales_month: sales,
      commission_pct: pct,
      refund_rate_pct: q.refund_rate_pct === undefined || String(q.refund_rate_pct).trim() === "" ? 5 : Number(q.refund_rate_pct),
      cookie_overlap_pct: q.cookie_overlap_pct === undefined || String(q.cookie_overlap_pct).trim() === "" ? 2 : Number(q.cookie_overlap_pct),
      payout_threshold_usd: thresholdRaw === undefined || String(thresholdRaw).trim() === "" ? 50 : Number(thresholdRaw),
      audit_cost_hours: hoursRaw === undefined || String(hoursRaw).trim() === "" ? 2 : Number(hoursRaw),
      ops_hourly_usd: hourlyRaw === undefined || String(hourlyRaw).trim() === "" ? 35 : Number(hourlyRaw),
    } };
  },
  async run(v) {
    return affiliatePayoutAudit(v);
  },
};

export default affiliatePayoutAuditTool;
