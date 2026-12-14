// x402-email-segment-roi-fit: before an agent advising on lifecycle marketing
// signs off on a segmentation project, price it like the labor trade it is -
// blast revenue is sends times revenue per email; segmented revenue monetizes
// the open-rate uplift (segmentation lifts opens by segment_lift_pct, capped
// at 100%) at the blast revenue per OPENED email, plus the same lift on
// per-send revenue, less the monthly segmentation labor (hours times wage).
// One call answers "should we segment the whole list, only the top list, or
// just keep blasting": segment_blasts / segment_top_list_only / blast_fine.
// Pure math, no network. $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export function segmentVerdict(extra_revenue, labor_cost) {
  if (labor_cost <= 0) return extra_revenue > 0 ? "segment_blasts" : "blast_fine";
  if (extra_revenue >= labor_cost * 3) return "segment_blasts";
  if (extra_revenue >= labor_cost) return "segment_top_list_only";
  return "blast_fine";
}

export function emailSegmentRoi({
  subscribers,
  emails_per_month,
  open_rate_pct,
  blast_revenue_per_email_usd,
  segment_lift_pct,
  segmentation_hours_monthly,
  hourly_wage_usd,
} = {}) {
  const subs = Number(subscribers);
  const sends = Number(emails_per_month);
  const openRate = Number(open_rate_pct) || 25;
  const revPerEmail = Number(blast_revenue_per_email_usd);
  const lift = Number.isFinite(Number(segment_lift_pct)) ? Number(segment_lift_pct) : 30;
  const hours = Number.isFinite(Number(segmentation_hours_monthly)) ? Number(segmentation_hours_monthly) : 8;
  const wage = Number(hourly_wage_usd) || 25;

  const blast_sends = subs * sends;
  const blast_revenue = r2(blast_sends * revPerEmail);
  const segmented_open_rate_pct = Math.min(100, openRate * (1 + lift / 100));
  const revenue_per_opened_email = revPerEmail / (openRate / 100);
  const segmented_revenue_per_email = (segmented_open_rate_pct / 100) * revenue_per_opened_email * (1 + lift / 100);
  const segmented_revenue = r2(blast_sends * segmented_revenue_per_email);
  const extra_revenue = r2(segmented_revenue - blast_revenue);
  const segmentation_labor_cost = r2(hours * wage);
  const net_gain = r2(extra_revenue - segmentation_labor_cost);
  const roi_multiple = segmentation_labor_cost > 0 ? r4(extra_revenue / segmentation_labor_cost) : extra_revenue > 0 ? 9999 : 0;
  const verdict = segmentVerdict(extra_revenue, segmentation_labor_cost);

  const copy = {
    segment_blasts: {
      money_note: "email segment roi: segmentation earns at least 3x its own labor cost per month - the open-rate and per-send lift on your list volume dwarf the hours spent building segments, so segment the whole list",
      headline: `segment_blasts: ${blast_sends.toLocaleString("en-US")} sends/month earn ${blast_revenue.toFixed(2)} USD blasted vs ${segmented_revenue.toFixed(2)} USD segmented (+${extra_revenue.toFixed(2)} USD) against ${segmentation_labor_cost.toFixed(2)} USD labor (${hours}h @ ${wage.toFixed(2)} USD/h) - ${roi_multiple}x payback, net ${net_gain.toFixed(2)} USD/month`,
      action: "segment the full list now; re-run quarterly with your measured open-rate lift and actual hours logged, since teams usually overestimate hours after the segments are built",
    },
    segment_top_list_only: {
      money_note: "email segment roi: segmentation pays back its labor but under 3x - too thin to justify segmenting every campaign, so spend the hours only on the top list and keep blasting the long tail",
      headline: `segment_top_list_only: ${blast_sends.toLocaleString("en-US")} sends/month earn ${blast_revenue.toFixed(2)} USD blasted vs ${segmented_revenue.toFixed(2)} USD segmented (+${extra_revenue.toFixed(2)} USD) against ${segmentation_labor_cost.toFixed(2)} USD labor (${hours}h @ ${wage.toFixed(2)} USD/h) - ${roi_multiple}x payback, net ${net_gain.toFixed(2)} USD/month`,
      action: "segment only the top list (buyers and high-openers) and keep the rest on blast; re-run after a month of measured lift to see if the tail has graduated to full segmentation",
    },
    blast_fine: {
      money_note: segmentation_labor_cost <= 0
        ? "email segment roi: with zero segmentation labor there is nothing to pay back, but zero measured lift also means segmenting adds no revenue - keep blasting until a lift is measured"
        : "email segment roi: the open-rate and per-send lift cannot cover the segmentation labor at this list size and revenue per email - blasting everyone is the cheaper policy",
      headline: segmentation_labor_cost <= 0
        ? `blast_fine: ${blast_sends.toLocaleString("en-US")} sends/month earn ${blast_revenue.toFixed(2)} USD either way at 0% lift - segmenting adds 0.00 USD against ${segmentation_labor_cost.toFixed(2)} USD labor`
        : `blast_fine: ${blast_sends.toLocaleString("en-US")} sends/month earn ${blast_revenue.toFixed(2)} USD blasted vs ${segmented_revenue.toFixed(2)} USD segmented (+${extra_revenue.toFixed(2)} USD) against ${segmentation_labor_cost.toFixed(2)} USD labor (${hours}h @ ${wage.toFixed(2)} USD/h) - ${roi_multiple}x payback, net ${net_gain.toFixed(2)} USD/month`,
      action: "keep blasting; revisit only if the list grows, revenue per email rises, or a measured segment lift beats the assumed one enough to clear 1x labor cost",
    },
  };
  const chosen = copy[verdict];

  return {
    blast_sends,
    blast_revenue,
    segmented_open_rate_pct: r4(segmented_open_rate_pct),
    segmented_revenue,
    extra_revenue,
    segmentation_labor_cost,
    net_gain,
    roi_multiple,
    verdict,
    money_note: chosen.money_note,
    headline: chosen.headline,
    action: chosen.action,
  };
}

// --- tool object ---

export const emailSegmentRoiFitTool = {
  slug: "x402-email-segment-roi-fit",
  path: "/api/x402/x402-email-segment-roi-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Email Segment ROI Fit",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-email-segment-roi-fit prices email segmentation before you commit the labor: blast revenue vs segmented revenue from open-rate uplift and per-send revenue lift, minus monthly segmentation hours at your wage. Verdict segment_blasts / segment_top_list_only / blast_fine. Pure math, no network. $0.002 on Base. Params: subscribers= (required), emails_per_month= (required), blast_revenue_per_email_usd= (required), open_rate_pct=, segment_lift_pct=, segmentation_hours_monthly=, hourly_wage_usd=.",
  params: {
    subscribers: { description: "list size, required, integer >= 1" },
    emails_per_month: { description: "campaigns sent per month, required, integer >= 1" },
    blast_revenue_per_email_usd: { description: "revenue per email sent when blasting everyone in USD, required, > 0" },
    open_rate_pct: { description: "current blast open rate in %, default 25" },
    segment_lift_pct: { description: "relative lift segmentation adds to open rate and per-send revenue in %, default 30" },
    segmentation_hours_monthly: { description: "hours per month spent building and maintaining segments, default 8" },
    hourly_wage_usd: { description: "fully loaded hourly cost of the person segmenting in USD, default 25" },
  },
  required: ["subscribers", "emails_per_month", "blast_revenue_per_email_usd"],
  exampleQuery: {
    subscribers: "20000",
    emails_per_month: "4",
    open_rate_pct: "25",
    blast_revenue_per_email_usd: "0.05",
    segment_lift_pct: "30",
    segmentation_hours_monthly: "10",
    hourly_wage_usd: "25",
  },
  outputSchema: {
    type: "object",
    properties: {
      blast_sends: { type: "number" },
      blast_revenue: { type: "number" },
      segmented_open_rate_pct: { type: "number" },
      segmented_revenue: { type: "number" },
      extra_revenue: { type: "number" },
      segmentation_labor_cost: { type: "number" },
      net_gain: { type: "number" },
      roi_multiple: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["blast_sends", "blast_revenue", "segmented_open_rate_pct", "segmented_revenue", "extra_revenue", "segmentation_labor_cost", "net_gain", "roi_multiple", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "blast_sends": 80000,
      "blast_revenue": 4000,
      "segmented_open_rate_pct": 32.5,
      "segmented_revenue": 6760,
      "extra_revenue": 2760,
      "segmentation_labor_cost": 250,
      "net_gain": 2510,
      "roi_multiple": 11.04,
      "verdict": "segment_blasts",
      "money_note": "email segment roi: segmentation earns at least 3x its own labor cost per month - the open-rate and per-send lift on your list volume dwarf the hours spent building segments, so segment the whole list",
      "headline": "segment_blasts: 80,000 sends/month earn 4000.00 USD blasted vs 6760.00 USD segmented (+2760.00 USD) against 250.00 USD labor (10h @ 25.00 USD/h) - 11.04x payback, net 2510.00 USD/month",
      "action": "segment the full list now; re-run quarterly with your measured open-rate lift and actual hours logged, since teams usually overestimate hours after the segments are built"
    },
  validate(q) {
    if (q?.subscribers === undefined || String(q.subscribers).trim() === "") return { ok: false, error: "SUBSCRIBERS_REQUIRED" };
    const subscribers = Number(q.subscribers);
    if (!Number.isInteger(subscribers) || subscribers < 1) return { ok: false, error: "SUBSCRIBERS_INVALID (INTEGER >= 1)" };
    if (q?.emails_per_month === undefined || String(q.emails_per_month).trim() === "") return { ok: false, error: "EMAILS_PER_MONTH_REQUIRED" };
    const emailsPerMonth = Number(q.emails_per_month);
    if (!Number.isInteger(emailsPerMonth) || emailsPerMonth < 1) return { ok: false, error: "EMAILS_PER_MONTH_INVALID (INTEGER >= 1)" };
    if (q?.blast_revenue_per_email_usd === undefined || String(q.blast_revenue_per_email_usd).trim() === "") return { ok: false, error: "BLAST_REVENUE_PER_EMAIL_USD_REQUIRED" };
    const revPerEmail = Number(q.blast_revenue_per_email_usd);
    if (!Number.isFinite(revPerEmail) || revPerEmail <= 0) return { ok: false, error: "BLAST_REVENUE_PER_EMAIL_USD_INVALID (POSITIVE NUMBER)" };
    const openRaw = q.open_rate_pct;
    if (openRaw !== undefined && String(openRaw).trim() !== "") {
      const openRate = Number(openRaw);
      if (!Number.isFinite(openRate) || openRate <= 0 || openRate > 100) return { ok: false, error: "OPEN_RATE_PCT_INVALID (NUMBER 0 < X <= 100)" };
    }
    const liftRaw = q.segment_lift_pct;
    if (liftRaw !== undefined && String(liftRaw).trim() !== "") {
      const lift = Number(liftRaw);
      if (!Number.isFinite(lift) || lift < 0 || lift > 100) return { ok: false, error: "SEGMENT_LIFT_PCT_INVALID (NUMBER 0..100)" };
    }
    const hoursRaw = q.segmentation_hours_monthly;
    if (hoursRaw !== undefined && String(hoursRaw).trim() !== "") {
      const hours = Number(hoursRaw);
      if (!Number.isFinite(hours) || hours < 0) return { ok: false, error: "SEGMENTATION_HOURS_MONTHLY_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const wageRaw = q.hourly_wage_usd;
    if (wageRaw !== undefined && String(wageRaw).trim() !== "") {
      const wage = Number(wageRaw);
      if (!Number.isFinite(wage) || wage <= 0) return { ok: false, error: "HOURLY_WAGE_USD_INVALID (POSITIVE NUMBER)" };
    }
    return { ok: true, value: {
      subscribers,
      emails_per_month: emailsPerMonth,
      blast_revenue_per_email_usd: revPerEmail,
      open_rate_pct: openRaw === undefined || String(openRaw).trim() === "" ? 25 : Number(openRaw),
      segment_lift_pct: liftRaw === undefined || String(liftRaw).trim() === "" ? 30 : Number(liftRaw),
      segmentation_hours_monthly: hoursRaw === undefined || String(hoursRaw).trim() === "" ? 8 : Number(hoursRaw),
      hourly_wage_usd: wageRaw === undefined || String(wageRaw).trim() === "" ? 25 : Number(wageRaw),
    } };
  },
  async run(v) {
    return emailSegmentRoi(v);
  },
};

export default emailSegmentRoiFitTool;
