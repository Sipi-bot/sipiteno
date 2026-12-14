// x402-email-blast-roi: before an agent pays for a Mailchimp/Klaviyo-style
// campaign blast, price the economics - list size, open rate, click-through of
// opens, revenue per click, send cost. One call answers "does this segment
// print money or burn it": scale_sends / tune_list / kill_segment, plus the
// effective cost per click that decides if the paid acquisition inside the
// funnel is real. Pure math, no network. $0.002 USDC on Base. Preview at the
// -preview URL.

// --- pure helpers (unit-tested) ---

const r1 = (x) => Math.round(x * 10) / 10;
const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export function blastVerdict(profit, roi_pct) {
  if (profit <= 0) return "kill_segment";
  if (roi_pct >= 100) return "scale_sends";
  return "tune_list";
}

export function emailBlastRoi({ list_size, open_rate_pct, click_rate_pct_of_opens, revenue_per_click_usd, send_cost_usd } = {}) {
  const list = Number(list_size);
  const openRate = Number(open_rate_pct);
  const clickOfOpens = Number(click_rate_pct_of_opens);
  const rpc = Number(revenue_per_click_usd) || 0;
  const sendCost = Number(send_cost_usd) || 0;

  const opens = Math.round(list * openRate / 100);
  const clicks = Math.round(opens * clickOfOpens / 100);
  const revenue_usd = r2(clicks * rpc);
  const profit_usd = r2(revenue_usd - sendCost);
  const roi_pct = revenue_usd > 0 ? r1(profit_usd / revenue_usd * 100) : -1;
  const cpc_effective_usd = clicks > 0 ? r4(sendCost / clicks) : 0;
  const verdict = blastVerdict(profit_usd, roi_pct);

  const copy = {
    scale_sends: {
      money_note: "email blast economics: this segment returns over 100% on the send - revenue per click covers the send cost many times over, so every extra batch mailed is margin, not spend",
      headline: `scale_sends: ${opens} opens turned into ${clicks} clicks and $${profit_usd.toFixed(2)} profit (${roi_pct}% ROI on $${revenue_usd.toFixed(2)} revenue) at $${cpc_effective_usd} effective CPC - mail more`,
      action: "scale the sends - grow the list and repeat the segment; keep send_cost_usd and revenue_per_click_usd in the loop so the ROI stays above the 100% line",
    },
    tune_list: {
      money_note: "email blast economics: the segment is profitable but under 100% ROI - the send cost eats too much of what the clicks earn, so the funnel works but the lever is thin",
      headline: `tune_list: ${opens} opens turned into ${clicks} clicks and $${profit_usd.toFixed(2)} profit (${roi_pct}% ROI on $${revenue_usd.toFixed(2)} revenue) at $${cpc_effective_usd} effective CPC - profitable, not yet compounding`,
      action: "tune before scaling - lift open_rate_pct or click_rate_pct_of_opens, or raise revenue_per_click_usd, so ROI clears 100% before you pour budget in",
    },
    kill_segment: {
      money_note: "email blast economics: the clicks do not pay for the send - this list is dead weight where revenue per click cannot cover the send cost, and mailing it again just buys noise",
      headline: `kill_segment: ${opens} opens turned into ${clicks} clicks and $${profit_usd.toFixed(2)} profit (${roi_pct}% ROI on $${revenue_usd.toFixed(2)} revenue) at $${cpc_effective_usd} effective CPC - the send burns money`,
      action: "kill or rebuild the segment - cut the send cost, re-source the list for higher intent, or raise revenue_per_click_usd before the next blast",
    },
  };

  return {
    opens,
    clicks,
    revenue_usd,
    profit_usd,
    roi_pct,
    cpc_effective_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const emailBlastRoiTool = {
  slug: "x402-email-blast-roi",
  path: "/api/x402/x402-email-blast-roi",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Email Blast ROI",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402 email blast roi calculator: Before an agent pays for a campaign blast, x402-email-blast-roi prices the Mailchimp/Klaviyo-style economics: opens, clicks, revenue per click and send cost in one call. Use when deciding if a segment is worth mailing. Returns profit_usd, roi_pct, cpc_effective_usd, scale_sends / tune_list / kill_segment. Pure math, no network. $0.002 on Base. Params: list_size= (required), open_rate_pct= (required), click_rate_pct_of_opens= (required), revenue_per_click_usd= (required), send_cost_usd=.",
  params: {
    list_size: { description: "emails in the blast list, required, integer >= 1" },
    open_rate_pct: { description: "expected open rate in percent, required, 0-100" },
    click_rate_pct_of_opens: { description: "click rate as percent of opens, required, 0-100" },
    revenue_per_click_usd: { description: "revenue per click in USD, required, >= 0" },
    send_cost_usd: { description: "cost of the send in USD, default 15" },
  },
  required: ["list_size", "open_rate_pct", "click_rate_pct_of_opens", "revenue_per_click_usd"],
  exampleQuery: {
    list_size: "5000",
    open_rate_pct: "22",
    click_rate_pct_of_opens: "8",
    revenue_per_click_usd: "12",
    send_cost_usd: "15",
  },
  outputSchema: {
    type: "object",
    properties: {
      opens: { type: "number" },
      clicks: { type: "number" },
      revenue_usd: { type: "number" },
      profit_usd: { type: "number" },
      roi_pct: { type: "number" },
      cpc_effective_usd: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["opens", "clicks", "revenue_usd", "profit_usd", "roi_pct", "cpc_effective_usd", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "opens": 1100,
      "clicks": 88,
      "revenue_usd": 1056,
      "profit_usd": 1041,
      "roi_pct": 98.6,
      "cpc_effective_usd": 0.1705,
      "verdict": "tune_list",
      "money_note": "email blast economics: the segment is profitable but under 100% ROI - the send cost eats too much of what the clicks earn, so the funnel works but the lever is thin",
      "headline": "tune_list: 1100 opens turned into 88 clicks and $1041.00 profit (98.6% ROI on $1056.00 revenue) at $0.1705 effective CPC - profitable, not yet compounding",
      "action": "tune before scaling - lift open_rate_pct or click_rate_pct_of_opens, or raise revenue_per_click_usd, so ROI clears 100% before you pour budget in"
    },
  validate(q) {
    if (q?.list_size === undefined || String(q.list_size).trim() === "") return { ok: false, error: "LIST_SIZE_REQUIRED" };
    const list = Number(q.list_size);
    if (!Number.isInteger(list) || list < 1) return { ok: false, error: "LIST_SIZE_INVALID (INTEGER >= 1)" };
    if (q.open_rate_pct === undefined || String(q.open_rate_pct).trim() === "") return { ok: false, error: "OPEN_RATE_PCT_REQUIRED" };
    const openRate = Number(q.open_rate_pct);
    if (!Number.isFinite(openRate) || openRate < 0 || openRate > 100) return { ok: false, error: "OPEN_RATE_PCT_INVALID (0-100)" };
    if (q.click_rate_pct_of_opens === undefined || String(q.click_rate_pct_of_opens).trim() === "") return { ok: false, error: "CLICK_RATE_PCT_OF_OPENS_REQUIRED" };
    const clickOfOpens = Number(q.click_rate_pct_of_opens);
    if (!Number.isFinite(clickOfOpens) || clickOfOpens < 0 || clickOfOpens > 100) return { ok: false, error: "CLICK_RATE_PCT_OF_OPENS_INVALID (0-100)" };
    if (q.revenue_per_click_usd === undefined || String(q.revenue_per_click_usd).trim() === "") return { ok: false, error: "REVENUE_PER_CLICK_USD_REQUIRED" };
    const rpc = Number(q.revenue_per_click_usd);
    if (!Number.isFinite(rpc) || rpc < 0) return { ok: false, error: "REVENUE_PER_CLICK_USD_INVALID (NON-NEGATIVE NUMBER)" };
    const sendRaw = q.send_cost_usd;
    if (sendRaw !== undefined && String(sendRaw).trim() !== "") {
      const sendCost = Number(sendRaw);
      if (!Number.isFinite(sendCost) || sendCost < 0) return { ok: false, error: "SEND_COST_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    return { ok: true, value: {
      list_size: list,
      open_rate_pct: openRate,
      click_rate_pct_of_opens: clickOfOpens,
      revenue_per_click_usd: rpc,
      send_cost_usd: sendRaw === undefined || String(sendRaw).trim() === "" ? 15 : Number(sendRaw),
    } };
  },
  async run(v) {
    return emailBlastRoi(v);
  },
};

export default emailBlastRoiTool;
