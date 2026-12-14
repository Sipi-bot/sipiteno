// x402-subscription-pause-fit: before a subscription platform builds Recharge's
// "pause instead of cancel" flow, price it like the retention CFO math it is -
// of the customers who hit the cancel button each month, only the share who
// would truly have cancelled count as saves; they sit idle at $0 revenue while
// paused hosting still bills, then a share return as paying subscribers over a
// 12-month window. Net save = returned revenue - paused hosting - one-time
// pause-button build cost, with months-to-payback. One call answers "should
// this pause flow be shipped, downgraded to a cheaper offer, or refused":
// ship_pause / offer_downgrade / refuse_pause. Pure math, no network.
// $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export function pauseFitVerdict(net_save_usd, payback_months) {
  if (net_save_usd <= 0) return "refuse_pause";
  if (payback_months <= 3) return "ship_pause";
  return "offer_downgrade";
}

export function subscriptionPauseFit({ pause_requests_monthly, arpu_usd, would_have_cancelled_pct, avg_pause_months, hosting_cost_during_pause_usd, return_rate_pct, pause_button_build_usd } = {}) {
  const requests = Number(pause_requests_monthly);
  const arpu = Number(arpu_usd);
  const whcNum = Number(would_have_cancelled_pct);
  const whc = Number.isFinite(whcNum) ? whcNum : 70;
  const pauseMonths = Number(avg_pause_months) || 3;
  const hosting = Number(hosting_cost_during_pause_usd) || 0.5;
  const returnNum = Number(return_rate_pct);
  const returnRate = Number.isFinite(returnNum) ? returnNum : 55;
  const build = Number(pause_button_build_usd) || 2000;

  const paused_customers = r4((requests * whc) / 100);
  const revenue_saved_usd = r2((paused_customers * (returnRate / 100) * arpu * (12 - pauseMonths)));
  const hosting_cost_usd = r2(paused_customers * pauseMonths * hosting);
  const net_save_usd = r2(revenue_saved_usd - hosting_cost_usd - build);
  const monthly_net_usd = (revenue_saved_usd - hosting_cost_usd) / 12;
  const payback_months = monthly_net_usd > 0 ? r2(build / monthly_net_usd) : 12;
  const verdict = pauseFitVerdict(net_save_usd, payback_months);

  const copy = {
    ship_pause: {
      money_note: "subscription pause fit: the pause button saves accounts a hard cancel would have lost forever - even paying hosting for idle paused seats, returned revenue clears the one-time build cost inside a quarter, so ship it",
      headline: `ship_pause: ${requests.toLocaleString("en-US")} pause requests/month, ${paused_customers} would-have-cancelled accounts pause instead - ${revenue_saved_usd.toFixed(2)} USD revenue saved over 12 months vs ${hosting_cost_usd.toFixed(2)} USD paused hosting + ${build.toLocaleString("en-US")} USD build - net save ${net_save_usd.toFixed(2)} USD (payback ${payback_months} months)`,
      action: "ship the pause offer at the cancel button; keep paused-hosting cost per seat visible in the run book and re-run quarterly, since return_rate_pct is the number that decays first",
    },
    offer_downgrade: {
      money_note: "subscription pause fit: pause still nets positive but the build pays back too slowly against this ARPU and return rate - ship a cheaper plan-switch offer at the cancel button first and revisit full pause once return rate is proven",
      headline: `offer_downgrade: ${requests.toLocaleString("en-US")} pause requests/month, ${paused_customers} would-have-cancelled accounts pause instead - ${revenue_saved_usd.toFixed(2)} USD revenue saved over 12 months vs ${hosting_cost_usd.toFixed(2)} USD paused hosting + ${build.toLocaleString("en-US")} USD build - net save ${net_save_usd.toFixed(2)} USD (payback ${payback_months} months, over the 3-month bar)`,
      action: "offer a downgrade plan (pause-lite) at the cancel button and re-run with its lower build cost; ship the full pause only when measured return_rate_pct pushes payback under 3 months",
    },
    refuse_pause: {
      money_note: paused_customers <= 0
        ? "subscription pause fit: no cancel-button traffic would actually have cancelled without a pause option - the pause button saves nothing and the build is pure cost, so the math refuses"
        : "subscription pause fit: paused-hosting cost plus the one-time build eat more than the returned revenue at this ARPU and return rate - every pause granted is subsidized churn, so refuse until hosting drops or returns rise",
      headline: paused_customers <= 0
        ? `refuse_pause: ${requests.toLocaleString("en-US")} pause requests/month but 0 would-have-cancelled accounts at ${whc}% - nothing to save, ${build.toLocaleString("en-US")} USD build is pure cost`
        : `refuse_pause: ${requests.toLocaleString("en-US")} pause requests/month, ${paused_customers} would-have-cancelled accounts pause instead - ${revenue_saved_usd.toFixed(2)} USD revenue saved over 12 months vs ${hosting_cost_usd.toFixed(2)} USD paused hosting + ${build.toLocaleString("en-US")} USD build - hosting plus build eat the save, net ${net_save_usd.toFixed(2)} USD`,
      action: "do not build the pause flow on these numbers; re-run only after cutting paused-seat hosting cost or proving a higher return_rate_pct from a manual pilot cohort",
    },
  };

  const chosen = copy[verdict];

  return {
    paused_customers,
    revenue_saved_usd,
    hosting_cost_usd,
    net_save_usd,
    payback_months,
    verdict,
    money_note: chosen.money_note,
    headline: chosen.headline,
    action: chosen.action,
  };
}

// --- tool object ---

export const subscriptionPauseFitTool = {
  slug: "x402-subscription-pause-fit",
  path: "/api/x402/x402-subscription-pause-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Subscription Pause Fit",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-subscription-pause-fit prices a pause-instead-of-cancel flow before you build it: saved accounts from cancel traffic, returned revenue over 12 months, minus paused-seat hosting and one-time build, with payback months. Verdict ship_pause / offer_downgrade / refuse_pause. Pure math, no network. $0.002 on Base. Params: pause_requests_monthly= (required), arpu_usd= (required), would_have_cancelled_pct=, avg_pause_months=, hosting_cost_during_pause_usd=, return_rate_pct=, pause_button_build_usd.",
  params: {
    pause_requests_monthly: { description: "customers hitting the cancel button per month, required, integer >= 1" },
    arpu_usd: { description: "monthly average revenue per paying account in USD, required, > 0" },
    would_have_cancelled_pct: { description: "share of pause takers who would truly have cancelled without the option, in %, default 70" },
    avg_pause_months: { description: "average months an account stays paused, default 3" },
    hosting_cost_during_pause_usd: { description: "monthly infra cost kept alive per paused account in USD, default 0.5" },
    return_rate_pct: { description: "share of paused accounts that resume paying, in %, default 55" },
    pause_button_build_usd: { description: "one-time engineering cost of the pause flow in USD, default 2000" },
  },
  required: ["pause_requests_monthly", "arpu_usd"],
  exampleQuery: {
    pause_requests_monthly: "200",
    arpu_usd: "15",
    would_have_cancelled_pct: "70",
    avg_pause_months: "2",
    hosting_cost_during_pause_usd: "0.40",
    return_rate_pct: "55",
  },
  outputSchema: {
    type: "object",
    properties: {
      paused_customers: { type: "number" },
      revenue_saved_usd: { type: "number" },
      hosting_cost_usd: { type: "number" },
      net_save_usd: { type: "number" },
      payback_months: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["paused_customers", "revenue_saved_usd", "hosting_cost_usd", "net_save_usd", "payback_months", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "paused_customers": 140,
      "revenue_saved_usd": 11550,
      "hosting_cost_usd": 112,
      "net_save_usd": 9438,
      "payback_months": 2.1,
      "verdict": "ship_pause",
      "money_note": "subscription pause fit: the pause button saves accounts a hard cancel would have lost forever - even paying hosting for idle paused seats, returned revenue clears the one-time build cost inside a quarter, so ship it",
      "headline": "ship_pause: 200 pause requests/month, 140 would-have-cancelled accounts pause instead - 11550.00 USD revenue saved over 12 months vs 112.00 USD paused hosting + 2,000 USD build - net save 9438.00 USD (payback 2.1 months)",
      "action": "ship the pause offer at the cancel button; keep paused-hosting cost per seat visible in the run book and re-run quarterly, since return_rate_pct is the number that decays first"
    },
  validate(q) {
    if (q?.pause_requests_monthly === undefined || String(q.pause_requests_monthly).trim() === "") return { ok: false, error: "PAUSE_REQUESTS_MONTHLY_REQUIRED" };
    const requests = Number(q.pause_requests_monthly);
    if (!Number.isInteger(requests) || requests < 1) return { ok: false, error: "PAUSE_REQUESTS_MONTHLY_INVALID (INTEGER >= 1)" };
    if (q?.arpu_usd === undefined || String(q.arpu_usd).trim() === "") return { ok: false, error: "ARPU_USD_REQUIRED" };
    const arpu = Number(q.arpu_usd);
    if (!Number.isFinite(arpu) || arpu <= 0) return { ok: false, error: "ARPU_USD_INVALID (POSITIVE NUMBER)" };
    const whcRaw = q.would_have_cancelled_pct;
    if (whcRaw !== undefined && String(whcRaw).trim() !== "") {
      const whc = Number(whcRaw);
      if (!Number.isFinite(whc) || whc < 0 || whc > 100) return { ok: false, error: "WOULD_HAVE_CANCELLED_PCT_INVALID (NUMBER 0..100)" };
    }
    const pauseRaw = q.avg_pause_months;
    if (pauseRaw !== undefined && String(pauseRaw).trim() !== "") {
      const pauseMonths = Number(pauseRaw);
      if (!Number.isFinite(pauseMonths) || pauseMonths < 0 || pauseMonths > 12) return { ok: false, error: "AVG_PAUSE_MONTHS_INVALID (NUMBER 0..12)" };
    }
    const hostingRaw = q.hosting_cost_during_pause_usd;
    if (hostingRaw !== undefined && String(hostingRaw).trim() !== "") {
      const hosting = Number(hostingRaw);
      if (!Number.isFinite(hosting) || hosting < 0) return { ok: false, error: "HOSTING_COST_DURING_PAUSE_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const returnRaw = q.return_rate_pct;
    if (returnRaw !== undefined && String(returnRaw).trim() !== "") {
      const returnRate = Number(returnRaw);
      if (!Number.isFinite(returnRate) || returnRate < 0 || returnRate > 100) return { ok: false, error: "RETURN_RATE_PCT_INVALID (NUMBER 0..100)" };
    }
    const buildRaw = q.pause_button_build_usd;
    if (buildRaw !== undefined && String(buildRaw).trim() !== "") {
      const build = Number(buildRaw);
      if (!Number.isFinite(build) || build < 0) return { ok: false, error: "PAUSE_BUTTON_BUILD_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    return { ok: true, value: {
      pause_requests_monthly: requests,
      arpu_usd: arpu,
      would_have_cancelled_pct: whcRaw === undefined || String(whcRaw).trim() === "" ? 70 : Number(whcRaw),
      avg_pause_months: pauseRaw === undefined || String(pauseRaw).trim() === "" ? 3 : Number(pauseRaw),
      hosting_cost_during_pause_usd: hostingRaw === undefined || String(hostingRaw).trim() === "" ? 0.5 : Number(hostingRaw),
      return_rate_pct: returnRaw === undefined || String(returnRaw).trim() === "" ? 55 : Number(returnRaw),
      pause_button_build_usd: buildRaw === undefined || String(buildRaw).trim() === "" ? 2000 : Number(buildRaw),
    } };
  },
  async run(v) {
    return subscriptionPauseFit(v);
  },
};

export default subscriptionPauseFitTool;
