// x402-exit-intent-popup-fit: before an agent budgeting list growth pays for an
// exit-intent popup tool (OptinMonster analog), price it like the capture math
// it is - bouncers from monthly visitors, emails captured from bouncers, their
// value, then subtract the tool bill and the annoyance tax (returning visitors
// churned by popup fatigue). One call answers "should this popup be shipped,
// offer-tested first, or skipped": add_popup / test_offer_first / skip_popup.
// Pure math, no network. $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;

export function exitIntentVerdict(email_value_usd, total_cost_usd) {
  if (email_value_usd >= total_cost_usd * 2) return "add_popup";
  if (email_value_usd > total_cost_usd) return "test_offer_first";
  return "skip_popup";
}

export function exitIntentPopupFit({ monthly_visitors, bounce_rate_pct, popup_capture_pct_of_bouncers, email_value_usd, popup_tool_cost_usd, annoyance_churn_pct } = {}) {
  const visitors = Number(monthly_visitors);
  const bounceNum = Number(bounce_rate_pct);
  const captureNum = Number(popup_capture_pct_of_bouncers);
  const emailValue = Number(email_value_usd);
  const toolNum = Number(popup_tool_cost_usd);
  const churnNum = Number.isFinite(Number(annoyance_churn_pct)) ? Number(annoyance_churn_pct) : 1;

  const bouncers = r2((visitors * bounceNum) / 100);
  const emails_captured = r2((bouncers * captureNum) / 100);
  const email_value = r2(emails_captured * emailValue);
  const returning_visitors = r2((visitors * (100 - bounceNum)) / 100);
  const annoyed_away = r2((returning_visitors * churnNum) / 100);
  const annoyance_cost = r2(annoyed_away * emailValue);
  const tool_cost = r2(toolNum);
  const total_cost = r2(tool_cost + annoyance_cost);
  const net = r2(email_value - total_cost);
  const coverage = total_cost > 0 ? r2(email_value / total_cost) : 0;
  const verdict = emails_captured > 0 ? exitIntentVerdict(email_value, total_cost) : "skip_popup";

  const copy = {
    add_popup: {
      money_note: "exit-intent popup fit: emails captured from bouncers are worth at least twice the tool bill plus the annoyance tax - the popup pays for itself with room to spare, so add it",
      headline: `add_popup: ${bouncers.toLocaleString("en-US")} bouncers yield ${emails_captured.toLocaleString("en-US")} emails worth ${email_value.toFixed(2)} USD/month - tool ${tool_cost.toFixed(2)} + annoyance tax ${annoyance_cost.toFixed(2)} leaves net ${net.toFixed(2)} USD (value covers ${coverage.toFixed(2)}x total cost)`,
      action: "ship the exit-intent popup on this traffic mix; re-run after 30 days with the measured capture rate, since declared popup rates usually drift once real UX friction shows up",
    },
    test_offer_first: {
      money_note: "exit-intent popup fit: the emails barely clear the combined bill of tool cost plus annoyance churn - the math is too thin to commit, so test the offer and list before paying for the popup tool",
      headline: `test_offer_first: ${bouncers.toLocaleString("en-US")} bouncers yield ${emails_captured.toLocaleString("en-US")} emails worth ${email_value.toFixed(2)} USD/month - tool ${tool_cost.toFixed(2)} + annoyance tax ${annoyance_cost.toFixed(2)} leaves net ${net.toFixed(2)} USD (value covers only ${coverage.toFixed(2)}x total cost)`,
      action: "run the popup on a cheap A/B with a sharper lead magnet first; only commit to the paid tool once the tested capture rate pushes value over 2x total cost",
    },
    skip_popup: {
      money_note: emails_captured <= 0
        ? "exit-intent popup fit: at this capture rate zero emails are captured from bouncers, so the popup cannot earn a cent against the annoyance tax - skip it"
        : "exit-intent popup fit: emails captured from bouncers do not cover the tool bill plus the annoyance tax - the popup is a net monthly loss, so skip it",
      headline: emails_captured <= 0
        ? `skip_popup: ${bouncers.toLocaleString("en-US")} bouncers yield 0 emails at ${captureNum}% capture - tool ${tool_cost.toFixed(2)} + annoyance tax ${annoyance_cost.toFixed(2)} for no list growth`
        : `skip_popup: ${bouncers.toLocaleString("en-US")} bouncers yield ${emails_captured.toLocaleString("en-US")} emails worth ${email_value.toFixed(2)} USD/month - tool ${tool_cost.toFixed(2)} + annoyance tax ${annoyance_cost.toFixed(2)} leaves net ${net.toFixed(2)} USD (costs exceed email value)`,
      action: "skip the popup tool this month; revisit only if bounce rate drops (more engaged traffic), the capture rate is proven on this audience, or email value rises",
    },
  };

  const chosen = copy[verdict];

  return {
    bouncers,
    emails_captured,
    email_value_usd: email_value,
    tool_cost_usd: tool_cost,
    annoyance_cost_usd: annoyance_cost,
    total_cost_usd: total_cost,
    net_usd: net,
    verdict,
    money_note: chosen.money_note,
    headline: chosen.headline,
    action: chosen.action,
  };
}

// --- tool object ---

export const exitIntentPopupFitTool = {
  slug: "x402-exit-intent-popup-fit",
  path: "/api/x402/x402-exit-intent-popup-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Exit-Intent Popup Fit",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-exit-intent-popup-fit prices an exit-intent popup tool before buying it: bouncers from monthly visitors, emails captured, their value, minus tool cost and the annoyance tax on returning visitors. Verdict add_popup / test_offer_first / skip_popup. Pure math, no network. $0.002 on Base. Params: monthly_visitors= (required), bounce_rate_pct= (required), popup_capture_pct_of_bouncers= (required), email_value_usd= (required), popup_tool_cost_usd= (required), annoyance_churn_pct=.",
  params: {
    monthly_visitors: { description: "monthly site visitors, required, integer >= 1" },
    bounce_rate_pct: { description: "share of visitors who bounce in %, required, 0..100" },
    popup_capture_pct_of_bouncers: { description: "share of bouncers who give an email on exit-intent in %, required, 0..100" },
    email_value_usd: { description: "value of one captured email in USD, required, > 0" },
    popup_tool_cost_usd: { description: "monthly popup tool cost in USD, required, >= 0" },
    annoyance_churn_pct: { description: "returning-visitor drop from popup annoyance in %, optional, 0..100, default 1" },
  },
  required: ["monthly_visitors", "bounce_rate_pct", "popup_capture_pct_of_bouncers", "email_value_usd", "popup_tool_cost_usd"],
  exampleQuery: {
    monthly_visitors: "40000",
    bounce_rate_pct: "55",
    popup_capture_pct_of_bouncers: "3",
    email_value_usd: "12",
    popup_tool_cost_usd: "99",
    annoyance_churn_pct: "1.5",
  },
  outputSchema: {
    type: "object",
    properties: {
      bouncers: { type: "number" },
      emails_captured: { type: "number" },
      email_value_usd: { type: "number" },
      tool_cost_usd: { type: "number" },
      annoyance_cost_usd: { type: "number" },
      total_cost_usd: { type: "number" },
      net_usd: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["bouncers", "emails_captured", "email_value_usd", "tool_cost_usd", "annoyance_cost_usd", "total_cost_usd", "net_usd", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "bouncers": 22000,
      "emails_captured": 660,
      "email_value_usd": 7920,
      "tool_cost_usd": 99,
      "annoyance_cost_usd": 3240,
      "total_cost_usd": 3339,
      "net_usd": 4581,
      "verdict": "add_popup",
      "money_note": "exit-intent popup fit: emails captured from bouncers are worth at least twice the tool bill plus the annoyance tax - the popup pays for itself with room to spare, so add it",
      "headline": "add_popup: 22,000 bouncers yield 660 emails worth 7920.00 USD/month - tool 99.00 + annoyance tax 3240.00 leaves net 4581.00 USD (value covers 2.37x total cost)",
      "action": "ship the exit-intent popup on this traffic mix; re-run after 30 days with the measured capture rate, since declared popup rates usually drift once real UX friction shows up"
    },
  validate(q) {
    if (q?.monthly_visitors === undefined || String(q.monthly_visitors).trim() === "") return { ok: false, error: "MONTHLY_VISITORS_REQUIRED" };
    const visitors = Number(q.monthly_visitors);
    if (!Number.isInteger(visitors) || visitors < 1) return { ok: false, error: "MONTHLY_VISITORS_INVALID (INTEGER >= 1)" };
    if (q?.bounce_rate_pct === undefined || String(q.bounce_rate_pct).trim() === "") return { ok: false, error: "BOUNCE_RATE_PCT_REQUIRED" };
    const bounce = Number(q.bounce_rate_pct);
    if (!Number.isFinite(bounce) || bounce < 0 || bounce > 100) return { ok: false, error: "BOUNCE_RATE_PCT_INVALID (NUMBER 0..100)" };
    if (q?.popup_capture_pct_of_bouncers === undefined || String(q.popup_capture_pct_of_bouncers).trim() === "") return { ok: false, error: "POPUP_CAPTURE_PCT_OF_BOUNCERS_REQUIRED" };
    const capture = Number(q.popup_capture_pct_of_bouncers);
    if (!Number.isFinite(capture) || capture < 0 || capture > 100) return { ok: false, error: "POPUP_CAPTURE_PCT_OF_BOUNCERS_INVALID (NUMBER 0..100)" };
    if (q?.email_value_usd === undefined || String(q.email_value_usd).trim() === "") return { ok: false, error: "EMAIL_VALUE_USD_REQUIRED" };
    const emailValue = Number(q.email_value_usd);
    if (!Number.isFinite(emailValue) || emailValue <= 0) return { ok: false, error: "EMAIL_VALUE_USD_INVALID (POSITIVE NUMBER)" };
    if (q?.popup_tool_cost_usd === undefined || String(q.popup_tool_cost_usd).trim() === "") return { ok: false, error: "POPUP_TOOL_COST_USD_REQUIRED" };
    const tool = Number(q.popup_tool_cost_usd);
    if (!Number.isFinite(tool) || tool < 0) return { ok: false, error: "POPUP_TOOL_COST_USD_INVALID (NON-NEGATIVE NUMBER)" };
    const churnRaw = q.annoyance_churn_pct;
    if (churnRaw !== undefined && String(churnRaw).trim() !== "") {
      const churn = Number(churnRaw);
      if (!Number.isFinite(churn) || churn < 0 || churn > 100) return { ok: false, error: "ANNOYANCE_CHURN_PCT_INVALID (NUMBER 0..100)" };
    }
    return { ok: true, value: {
      monthly_visitors: visitors,
      bounce_rate_pct: bounce,
      popup_capture_pct_of_bouncers: capture,
      email_value_usd: emailValue,
      popup_tool_cost_usd: tool,
      annoyance_churn_pct: churnRaw === undefined || String(churnRaw).trim() === "" ? 1 : Number(churnRaw),
    } };
  },
  async run(v) {
    return exitIntentPopupFit(v);
  },
};

export default exitIntentPopupFitTool;
