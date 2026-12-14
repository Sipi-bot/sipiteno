// x402-email-deliverability-cost: before an agent budgeting email spend buys a
// dedicated IP or a warmup subscription, price what landing in spam actually
// costs - spam-folder emails at the current open rate x revenue per email, then
// the net of two fixes: cheap list cleaning (30% relative spam-rate cut, $3/1k
// cleaned) vs dedicated IP + warmup service (60% relative cut, flat monthly,
// both with the open-rate lift applied). One call answers "fix it, do cheap
// fixes first, or eat it": fix_deliverability / cheap_fixes_first /
// accept_current. Pure math, no network.
// $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;

// share of the spam rate each fix claws back (relative cut of spam_rate_pct)
export const CLEAN_RECOVERY = 0.3; // list cleaning
export const WARM_RECOVERY = 0.6; // dedicated IP + warmup service
// list-cleaning price assumption: $3 per 1000 emails cleaned per month
export const LIST_CLEANING_USD_PER_EMAIL = 0.003;

export function deliverabilityVerdict(cheap_net, warm_net) {
  if (warm_net > 0 && warm_net > cheap_net) return "fix_deliverability";
  if (cheap_net > 0) return "cheap_fixes_first";
  return "accept_current";
}

function scenarioRevenue(emails, spam_rate, open_rate, rev) {
  const spam = r2((emails * spam_rate) / 100);
  const inbox = r2(emails - spam);
  const opens = r2((inbox * open_rate) / 100);
  const revenue = r2(opens * rev);
  return { spam, inbox, opens, revenue };
}

export function emailDeliverabilityCost({
  emails_per_month,
  open_rate_pct,
  spam_rate_pct,
  revenue_per_email_usd,
  dedicated_ip_cost_usd,
  warmup_service_cost_usd,
  open_rate_lift_pct,
} = {}) {
  const emails = Number(emails_per_month);
  const openRate = Number(open_rate_pct);
  const spamRate = Number(spam_rate_pct);
  const rev = Number(revenue_per_email_usd) || 0;
  const ipCost = Number(dedicated_ip_cost_usd) || 0;
  const warmCost = Number(warmup_service_cost_usd) || 0;
  const lift = Number(open_rate_lift_pct) || 0;

  const cur = scenarioRevenue(emails, spamRate, openRate, rev);
  const monthly_lost_revenue = r2(((cur.spam * openRate) / 100) * rev);

  const openFixed = Math.min(100, openRate + lift);
  const clean = scenarioRevenue(emails, spamRate * (1 - CLEAN_RECOVERY), openFixed, rev);
  const warm = scenarioRevenue(emails, spamRate * (1 - WARM_RECOVERY), openFixed, rev);

  const list_cleaning_cost = r2(emails * LIST_CLEANING_USD_PER_EMAIL);
  const dedicated_warmup_cost = r2(ipCost + warmCost);

  const cheap_revenue_gain = r2(clean.revenue - cur.revenue);
  const warm_revenue_gain = r2(warm.revenue - cur.revenue);
  const cheap_net_gain = r2(cheap_revenue_gain - list_cleaning_cost);
  const warm_net_gain = r2(warm_revenue_gain - dedicated_warmup_cost);
  const best_net_gain = r2(Math.max(cheap_net_gain, warm_net_gain));

  const verdict = deliverabilityVerdict(cheap_net_gain, warm_net_gain);

  const moneyFmt = (x) => x.toFixed(2);
  const copy = {
    fix_deliverability: {
      money_note:
        "email deliverability cost: the spam folder burns more revenue per month than a dedicated IP plus warmup service costs, and it beats list cleaning on net - the flat-cost fix wins because cleaning gets pricier per email as volume grows",
      headline: `fix_deliverability: ${cur.spam.toLocaleString("en-US")} emails/month rot in spam costing ${moneyFmt(monthly_lost_revenue)} USD in unopened revenue; dedicated IP + warmup at ${moneyFmt(dedicated_warmup_cost)} USD/month nets +${moneyFmt(warm_net_gain)} USD vs list cleaning's +${moneyFmt(cheap_net_gain)} USD`,
      action: "buy the dedicated IP and pay for warmup; clean the list anyway before switching since a dirty list will poison the new IP, then re-run in 60 days with the real post-warmup spam rate",
    },
    cheap_fixes_first: {
      money_note:
        "email deliverability cost: list cleaning alone pays for itself while the IP-plus-warmup combo does not beat it on net - most 'deliverability problems' are just stale addresses and spam traps, so pay the cheap bill first",
      headline: `cheap_fixes_first: ${cur.spam.toLocaleString("en-US")} emails/month rot in spam costing ${moneyFmt(monthly_lost_revenue)} USD in unopened revenue; list cleaning at ${moneyFmt(list_cleaning_cost)} USD/month nets +${moneyFmt(cheap_net_gain)} USD, beating the ${moneyFmt(dedicated_warmup_cost)} USD/month IP+warmup combo's +${moneyFmt(warm_net_gain)} USD`,
      action: `scrub the list monthly and re-measure; only re-run the IP+warmup math if the spam rate stays above ${Math.max(1, Math.ceil(spamRate / 2))}% after two clean cycles`,
    },
    accept_current: {
      money_note:
        "email deliverability cost: even a perfect fix cannot recover enough revenue to cover its own bill - the spam folder is cheaper than fixing it, so bank the money and revisit only if volume or revenue-per-email grows",
      headline: `accept_current: ${cur.spam.toLocaleString("en-US")} emails/month rot in spam costing ${moneyFmt(monthly_lost_revenue)} USD in unopened revenue, but list cleaning nets ${moneyFmt(cheap_net_gain)} USD and IP+warmup nets ${moneyFmt(warm_net_gain)} USD - neither pays back`,
      action: "do nothing; re-run when email volume, revenue per email, or the spam rate moves enough that the lost-revenue line crosses the cheapest fix cost",
    },
  };

  return {
    spam_emails: cur.spam,
    inbox_emails: cur.inbox,
    current_opens: cur.opens,
    current_monthly_revenue: cur.revenue,
    monthly_lost_revenue,
    list_cleaning_cost,
    cheap_revenue_gain,
    cheap_net_gain,
    dedicated_warmup_cost,
    warm_revenue_gain,
    warm_net_gain,
    best_net_gain,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const emailDeliverabilityCostTool = {
  slug: "x402-email-deliverability-cost",
  path: "/api/x402/x402-email-deliverability-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Email Deliverability Cost",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-email-deliverability-cost prices what landing in spam costs per month: spam emails times open rate times revenue per email, then net economics of list cleaning vs dedicated IP plus warmup service. Verdict fix_deliverability / cheap_fixes_first / accept_current. Pure math, no network. $0.002 on Base. Params: emails_per_month=, open_rate_pct=, spam_rate_pct= (all required), revenue_per_email_usd=, dedicated_ip_cost_usd=, warmup_service_cost_usd=, open_rate_lift_pct=.",
  params: {
    emails_per_month: { description: "emails sent per month, required, integer >= 1" },
    open_rate_pct: { description: "current open rate in %, required, 0..100" },
    spam_rate_pct: { description: "share of mail landing in spam/junk in %, required, 0..100" },
    revenue_per_email_usd: { description: "revenue per opened email in USD, default 0.25" },
    dedicated_ip_cost_usd: { description: "dedicated IP monthly cost in USD, default 50" },
    warmup_service_cost_usd: { description: "warmup service monthly cost in USD, default 30" },
    open_rate_lift_pct: { description: "open-rate lift achievable from better inbox placement in %, default 10" },
  },
  required: ["emails_per_month", "open_rate_pct", "spam_rate_pct"],
  exampleQuery: {
    emails_per_month: "50000",
    open_rate_pct: "18",
    spam_rate_pct: "12",
    revenue_per_email_usd: "0.25",
    dedicated_ip_cost_usd: "50",
    warmup_service_cost_usd: "30",
    open_rate_lift_pct: "10",
  },
  outputSchema: {
    type: "object",
    properties: {
      spam_emails: { type: "number" },
      inbox_emails: { type: "number" },
      current_opens: { type: "number" },
      current_monthly_revenue: { type: "number" },
      monthly_lost_revenue: { type: "number" },
      list_cleaning_cost: { type: "number" },
      cheap_revenue_gain: { type: "number" },
      cheap_net_gain: { type: "number" },
      dedicated_warmup_cost: { type: "number" },
      warm_revenue_gain: { type: "number" },
      warm_net_gain: { type: "number" },
      best_net_gain: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: [
      "spam_emails", "inbox_emails", "current_opens", "current_monthly_revenue",
      "monthly_lost_revenue", "list_cleaning_cost", "cheap_revenue_gain", "cheap_net_gain",
      "dedicated_warmup_cost", "warm_revenue_gain", "warm_net_gain", "best_net_gain",
      "verdict", "money_note", "headline", "action",
    ],
  },
  outputExample: {
      "spam_emails": 6000,
      "inbox_emails": 44000,
      "current_opens": 7920,
      "current_monthly_revenue": 1980,
      "monthly_lost_revenue": 270,
      "list_cleaning_cost": 150,
      "cheap_revenue_gain": 1226,
      "cheap_net_gain": 1076,
      "dedicated_warmup_cost": 80,
      "warm_revenue_gain": 1352,
      "warm_net_gain": 1272,
      "best_net_gain": 1272,
      "verdict": "fix_deliverability",
      "money_note": "email deliverability cost: the spam folder burns more revenue per month than a dedicated IP plus warmup service costs, and it beats list cleaning on net - the flat-cost fix wins because cleaning gets pricier per email as volume grows",
      "headline": "fix_deliverability: 6,000 emails/month rot in spam costing 270.00 USD in unopened revenue; dedicated IP + warmup at 80.00 USD/month nets +1272.00 USD vs list cleaning's +1076.00 USD",
      "action": "buy the dedicated IP and pay for warmup; clean the list anyway before switching since a dirty list will poison the new IP, then re-run in 60 days with the real post-warmup spam rate"
    },
  validate(q) {
    if (q?.emails_per_month === undefined || String(q.emails_per_month).trim() === "") return { ok: false, error: "EMAILS_PER_MONTH_REQUIRED" };
    const emails = Number(q.emails_per_month);
    if (!Number.isInteger(emails) || emails < 1) return { ok: false, error: "EMAILS_PER_MONTH_INVALID (INTEGER >= 1)" };
    if (q?.open_rate_pct === undefined || String(q.open_rate_pct).trim() === "") return { ok: false, error: "OPEN_RATE_PCT_REQUIRED" };
    const openRate = Number(q.open_rate_pct);
    if (!Number.isFinite(openRate) || openRate < 0 || openRate > 100) return { ok: false, error: "OPEN_RATE_PCT_INVALID (NUMBER 0..100)" };
    if (q?.spam_rate_pct === undefined || String(q.spam_rate_pct).trim() === "") return { ok: false, error: "SPAM_RATE_PCT_REQUIRED" };
    const spamRate = Number(q.spam_rate_pct);
    if (!Number.isFinite(spamRate) || spamRate < 0 || spamRate > 100) return { ok: false, error: "SPAM_RATE_PCT_INVALID (NUMBER 0..100)" };
    const revRaw = q.revenue_per_email_usd;
    if (revRaw !== undefined && String(revRaw).trim() !== "") {
      const rev = Number(revRaw);
      if (!Number.isFinite(rev) || rev < 0) return { ok: false, error: "REVENUE_PER_EMAIL_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const ipRaw = q.dedicated_ip_cost_usd;
    if (ipRaw !== undefined && String(ipRaw).trim() !== "") {
      const ip = Number(ipRaw);
      if (!Number.isFinite(ip) || ip < 0) return { ok: false, error: "DEDICATED_IP_COST_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const warmRaw = q.warmup_service_cost_usd;
    if (warmRaw !== undefined && String(warmRaw).trim() !== "") {
      const warm = Number(warmRaw);
      if (!Number.isFinite(warm) || warm < 0) return { ok: false, error: "WARMUP_SERVICE_COST_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const liftRaw = q.open_rate_lift_pct;
    if (liftRaw !== undefined && String(liftRaw).trim() !== "") {
      const lift = Number(liftRaw);
      if (!Number.isFinite(lift) || lift < 0 || lift > 100) return { ok: false, error: "OPEN_RATE_LIFT_PCT_INVALID (NUMBER 0..100)" };
    }
    return { ok: true, value: {
      emails_per_month: emails,
      open_rate_pct: openRate,
      spam_rate_pct: spamRate,
      revenue_per_email_usd: revRaw === undefined || String(revRaw).trim() === "" ? 0.25 : Number(revRaw),
      dedicated_ip_cost_usd: ipRaw === undefined || String(ipRaw).trim() === "" ? 50 : Number(ipRaw),
      warmup_service_cost_usd: warmRaw === undefined || String(warmRaw).trim() === "" ? 30 : Number(warmRaw),
      open_rate_lift_pct: liftRaw === undefined || String(liftRaw).trim() === "" ? 10 : Number(liftRaw),
    } };
  },
  async run(v) {
    return emailDeliverabilityCost(v);
  },
};

export default emailDeliverabilityCostTool;
