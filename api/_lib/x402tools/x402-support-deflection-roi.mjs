// x402-support-deflection-roi: before an agent deflects support tickets to an
// AI layer, price the deflection - tickets taken off the human queue times
// human cost avoided, minus AI cost per deflection and a CSAT-drop revenue
// penalty. One call answers "does this Zendesk/Intercom-style deflection
// actually pay": scale_deflection / tune_deflection / hold_human.
// Pure math, no network. $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;

export function deflectionVerdict(roi_pct) {
  if (roi_pct >= 60) return "scale_deflection";
  if (roi_pct >= 20) return "tune_deflection";
  return "hold_human";
}

export function deflectionRoi({ tickets_per_month, human_cost_per_ticket_usd, deflection_pct, ai_cost_per_deflection_usd, csat_drop_pct } = {}) {
  const tickets = Number(tickets_per_month);
  const human = Number(human_cost_per_ticket_usd);
  const pct = Number(deflection_pct);
  const aiUnit = Number(ai_cost_per_deflection_usd) || 0;
  const csat = Number(csat_drop_pct) || 0;

  const deflected_tickets = Math.round(tickets * pct / 100);
  const gross_savings_usd = r2(deflected_tickets * human);
  const ai_cost_usd = r2(deflected_tickets * aiUnit);
  const csat_penalty_usd = r2(gross_savings_usd * csat / 100 * 0.1);
  const net_monthly_usd = r2(gross_savings_usd - ai_cost_usd - csat_penalty_usd);
  const roi_pct = gross_savings_usd > 0 ? r2((net_monthly_usd / gross_savings_usd) * 100) : -1;
  const verdict = deflectionVerdict(roi_pct);

  const roiLabel = roi_pct === -1 ? "nothing deflected yet" : `${roi_pct}% roi`;
  const copy = {
    scale_deflection: {
      money_note: "deflection roi: every deflected ticket is human labor you never pay for - AI cost and CSAT drag barely dent the savings here, so widen the deflection funnel",
      headline: `scale_deflection: ${deflected_tickets} tickets deflected saves ${gross_savings_usd.toFixed(2)} USD/month, net ${net_monthly_usd.toFixed(2)} USD (${roiLabel}) - deflect harder`,
      action: "raise the deflection ceiling and route more tiers to the AI layer; re-run monthly to confirm roi stays above 60% as ticket mix shifts",
    },
    tune_deflection: {
      money_note: "deflection roi: the human labor avoided is real but AI cost and CSAT drag eat a visible slice of it - deflection pays, only if the funnel is tuned",
      headline: `tune_deflection: ${deflected_tickets} tickets deflected saves ${gross_savings_usd.toFixed(2)} USD/month, net ${net_monthly_usd.toFixed(2)} USD (${roiLabel}) - workable, not free`,
      action: "cut per-deflection AI cost or trim the CSAT-sensitive tiers from deflection before scaling; keep humans on the tickets where satisfaction actually moves",
    },
    hold_human: {
      money_note: "deflection roi: deflection here is dead economics - AI cost and CSAT drag consume what the human labor avoidance saves, so the queue is cheaper left human",
      headline: `hold_human: ${deflected_tickets} tickets deflected saves ${gross_savings_usd.toFixed(2)} USD/month but nets only ${net_monthly_usd.toFixed(2)} USD (${roiLabel}) - the funnel outruns the savings`,
      action: "keep the tickets on humans for now; deflect again only after AI cost per ticket drops or the deflected tier is one where CSAT barely moves",
    },
  };

  return {
    deflected_tickets,
    gross_savings_usd,
    ai_cost_usd,
    csat_penalty_usd,
    net_monthly_usd,
    roi_pct,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const supportDeflectionRoiTool = {
  slug: "x402-support-deflection-roi",
  path: "/api/x402/x402-support-deflection-roi",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Support Deflection ROI",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "Prices AI support deflection: x402-support-deflection-roi takes tickets off the human queue, human cost avoided, minus AI cost per deflection and a CSAT-drop penalty. Use when sizing a Zendesk/Intercom-style deflection funnel. Returns net_monthly_usd, roi_pct, scale_deflection / tune_deflection / hold_human. Pure math, no network. $0.002 on Base. Params: tickets_per_month=, human_cost_per_ticket_usd=, deflection_pct= (all required), ai_cost_per_deflection_usd=, csat_drop_pct=.",
  params: {
    tickets_per_month: { description: "monthly support ticket volume, required, integer >= 1" },
    human_cost_per_ticket_usd: { description: "fully loaded human cost per ticket in USD, required, > 0" },
    deflection_pct: { description: "share of tickets deflected to AI, required, 0-100" },
    ai_cost_per_deflection_usd: { description: "AI cost per deflected ticket in USD, default 0.01" },
    csat_drop_pct: { description: "CSAT drop on deflected tickets in pct points, default 0" },
  },
  required: ["tickets_per_month", "human_cost_per_ticket_usd", "deflection_pct"],
  exampleQuery: {
    tickets_per_month: "800",
    human_cost_per_ticket_usd: "6",
    deflection_pct: "40",
    ai_cost_per_deflection_usd: "0.02",
    csat_drop_pct: "5",
  },
  outputSchema: {
    type: "object",
    properties: {
      deflected_tickets: { type: "number" },
      gross_savings_usd: { type: "number" },
      ai_cost_usd: { type: "number" },
      csat_penalty_usd: { type: "number" },
      net_monthly_usd: { type: "number" },
      roi_pct: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["deflected_tickets", "gross_savings_usd", "ai_cost_usd", "csat_penalty_usd", "net_monthly_usd", "roi_pct", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "deflected_tickets": 320,
      "gross_savings_usd": 1920,
      "ai_cost_usd": 6.4,
      "csat_penalty_usd": 9.6,
      "net_monthly_usd": 1904,
      "roi_pct": 99.17,
      "verdict": "scale_deflection",
      "money_note": "deflection roi: every deflected ticket is human labor you never pay for - AI cost and CSAT drag barely dent the savings here, so widen the deflection funnel",
      "headline": "scale_deflection: 320 tickets deflected saves 1920.00 USD/month, net 1904.00 USD (99.17% roi) - deflect harder",
      "action": "raise the deflection ceiling and route more tiers to the AI layer; re-run monthly to confirm roi stays above 60% as ticket mix shifts"
    },
  validate(q) {
    if (q?.tickets_per_month === undefined || String(q.tickets_per_month).trim() === "") return { ok: false, error: "TICKETS_PER_MONTH_REQUIRED" };
    const tickets = Number(q.tickets_per_month);
    if (!Number.isInteger(tickets) || tickets < 1) return { ok: false, error: "TICKETS_PER_MONTH_INVALID (INTEGER >= 1)" };
    if (q.human_cost_per_ticket_usd === undefined || String(q.human_cost_per_ticket_usd).trim() === "") return { ok: false, error: "HUMAN_COST_PER_TICKET_USD_REQUIRED" };
    const human = Number(q.human_cost_per_ticket_usd);
    if (!Number.isFinite(human) || human <= 0) return { ok: false, error: "HUMAN_COST_PER_TICKET_USD_INVALID (POSITIVE NUMBER)" };
    if (q.deflection_pct === undefined || String(q.deflection_pct).trim() === "") return { ok: false, error: "DEFLECTION_PCT_REQUIRED" };
    const pct = Number(q.deflection_pct);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) return { ok: false, error: "DEFLECTION_PCT_INVALID (NUMBER 0-100)" };
    const aiRaw = q.ai_cost_per_deflection_usd;
    if (aiRaw !== undefined && String(aiRaw).trim() !== "") {
      const aiUnit = Number(aiRaw);
      if (!Number.isFinite(aiUnit) || aiUnit < 0) return { ok: false, error: "AI_COST_PER_DEFLECTION_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const csatRaw = q.csat_drop_pct;
    if (csatRaw !== undefined && String(csatRaw).trim() !== "") {
      const csat = Number(csatRaw);
      if (!Number.isFinite(csat) || csat < 0 || csat > 100) return { ok: false, error: "CSAT_DROP_PCT_INVALID (NUMBER 0-100)" };
    }
    return { ok: true, value: {
      tickets_per_month: tickets,
      human_cost_per_ticket_usd: human,
      deflection_pct: pct,
      ai_cost_per_deflection_usd: aiRaw === undefined || String(aiRaw).trim() === "" ? 0.01 : Number(aiRaw),
      csat_drop_pct: csatRaw === undefined || String(csatRaw).trim() === "" ? 0 : Number(csatRaw),
    } };
  },
  async run(v) {
    return deflectionRoi(v);
  },
};

export default supportDeflectionRoiTool;
