// x402-regional-rail-fit: the December 2026 agent-payment rails went regional
// and a seller's next integration dollar now has a geography. Kakao Pay became
// the only Korean payment method inside Meta's Muse agent (launched Dec 10,
// payments live Dec 15) and now settles KakaoTalk "Kanana Business Connect"
// agent orders (Dec 16) - while Meta plans Muse merchant fees (Semafor Dec 10).
// Japan's MUFG/NTT Data/Paygent consortium (Dec 8) standardizes KYA + agentic
// payments with pilots from Mar 2027. Mastercard + Krungthai (Dec 2) pilot
// PromptPay A2A agent payments in Thailand. EBA (Dec): 14% of EU/EEA banks work
// on agentic payments. This tool grades each regional rail: net monthly revenue
// after the rail fee, payback on integration cost, time-to-live of the pilot,
// and an adopt/pilot/watch/skip verdict against the seller's launch horizon.
// News -> product lane from the 16-17 Dec 2026 agentic-economy sweep.

const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round(n * 100) / 100;

const RAILS = [
  {
    rail: "kr_kakao_muse",
    region: "South Korea",
    months_to_live: 0,
    status: "live",
    anchor:
      "Kakao Pay is the only Korean payment method in Meta Muse (agent live Dec 10, payments Dec 15); Meta plans Muse merchant fees (Semafor Dec 10)",
  },
  {
    rail: "kr_kakao_kanana",
    region: "South Korea",
    months_to_live: 0,
    status: "live",
    anchor:
      "Kakao Pay settles Kanana Business Connect agent orders in the KakaoTalk chat window (announced Dec 16); 3-step in-chat checkout",
  },
  {
    rail: "jp_mufg_kya",
    region: "Japan",
    months_to_live: 3,
    status: "pilot_prep",
    anchor:
      "MUFG + Mitsubishi UFJ Trust + Nicos + NTT Data + Paygent consortium (Dec 8) standardizes KYA/agentic payments, B2C+B2B pilots targeted from Mar 2027",
  },
  {
    rail: "th_promptpay_a2a",
    region: "Thailand",
    months_to_live: 6,
    status: "pilot",
    anchor:
      "Mastercard + Krungthai Bank (Dec 2) pilot Agent Pay over PromptPay A2A real-time rails with Verifiable Intent records",
  },
  {
    rail: "eu_banks_eba",
    region: "EU/EEA",
    months_to_live: 12,
    status: "early",
    anchor:
      "EBA December report: 14% of surveyed EU/EEA banks work on agentic AI in payments (5% live, 8% piloting); agent identity + security flagged as open problems",
  },
  {
    rail: "global_x402_stablecoin",
    region: "Global",
    months_to_live: 0,
    status: "live",
    anchor:
      "x402 over stablecoins (USDC) stays the rail-agnostic default: no regional gatekeeper, instant settlement, you already run it",
  },
];

function regionalRailFit(v) {
  const net_month = round2(v.region_revenue_usd_month * (1 - v.rail_fee_pct / 100));
  const fee_usd_month = round2(v.region_revenue_usd_month * (v.rail_fee_pct / 100));
  const rows = RAILS.map((r) => {
    // stablecoin default rail carries no extra integration cost for a seller already on x402
    const cost = r.rail === "global_x402_stablecoin" ? 0 : v.integration_cost_usd;
    const payback = net_month > 0 ? round1(cost / net_month) : null;
    const effective = payback === null ? null : round1(payback + r.months_to_live);
    let verdict;
    if (net_month <= 0) verdict = "skip";
    else if (effective <= Math.max(v.launch_horizon_months, 1)) verdict = "adopt_now";
    else if (effective <= Math.max(v.launch_horizon_months, 1) * 2) verdict = "pilot_prep";
    else verdict = "watch";
    return {
      rail: r.rail,
      region: r.region,
      status: r.status,
      months_to_live: r.months_to_live,
      anchor: r.anchor,
      gross_usd_month: round2(v.region_revenue_usd_month),
      fee_usd_month: r.rail === "global_x402_stablecoin" ? 0 : fee_usd_month,
      net_usd_month: round2(v.region_revenue_usd_month - (r.rail === "global_x402_stablecoin" ? 0 : fee_usd_month)),
      payback_months: payback,
      effective_payback_months: effective,
      verdict,
    };
  });

  const regional = rows.filter((r) => r.rail !== "global_x402_stablecoin");
  const baseline = rows.find((r) => r.rail === "global_x402_stablecoin");
  const adopt_now_count = regional.filter((r) => r.verdict === "adopt_now").length;
  const pilot_prep_count = regional.filter((r) => r.verdict === "pilot_prep").length;
  const watch_count = regional.filter((r) => r.verdict === "watch").length;
  const adoptable = regional.filter((r) => r.verdict === "adopt_now");
  const piloting = regional.filter((r) => r.verdict === "pilot_prep");
  const pool = adoptable.length ? adoptable : piloting.length ? piloting : [baseline];
  const best =
    pool.slice().sort((a, b) => (a.effective_payback_months ?? Infinity) - (b.effective_payback_months ?? Infinity))[0] ||
    baseline;

  const notes = {
    kr_kakao_muse: {
      money_note:
        "Regional rail: Muse is live in Korea with Kakao Pay as the only payment method - merchants meeting Muse buyers now ride the first-mover window before Meta's planned merchant fees and rival sellers arrive",
      action:
        "list your agent-payable offer through Kakao Pay/Muse merchant onboarding first, price in the coming merchant fee, and re-run this tool when Meta publishes the fee schedule",
    },
    kr_kakao_kanana: {
      money_note:
        "Regional rail: Kanana Business Connect puts AI agents in the KakaoTalk channel with Kakao Pay settlement - the buyer already lives in the chat app, so conversion friction is near zero",
      action:
        "connect your store to Kanana Business Connect so agent conversations settle through Kakao Pay, and track the settlement terms before scaling ad spend",
    },
    jp_mufg_kya: {
      money_note:
        "Regional rail: Japan's MUFG-led consortium standardizes KYA and agentic payments with pilots from Mar 2027 - the buyer side arrives on a clock, so engineering now converts into a launch-day advantage",
      action:
        "budget the integration as pilot prep: verify your agent identity story (KYA-ready) and sign up for consortium pilot news instead of building blind today",
    },
    th_promptpay_a2a: {
      money_note:
        "Regional rail: PromptPay A2A agent payments are in Mastercard's pilot stage - real-time bank rails mean no interchange, but volume stays experimental until the pilot graduates",
      action:
        "watch the pilot, keep your catalog reachable by agents in THB-adjacent pricing, and integrate only after Mastercard opens Agent Pay A2A beyond Krungthai",
    },
    eu_banks_eba: {
      money_note:
        "Regional rail: EU banks are 12+ months from agentic payment volume at scale - the demand is real (14% of banks active) but the rails are not buyer-facing yet",
      action:
        "keep selling to EU agents over stablecoin rails today, and re-run this tool after the first EU bank announces live agent checkout",
    },
    global_x402_stablecoin: {
      money_note:
        "Regional rail: the stablecoin x402 rail you already run is the region-free baseline - every regional rail must beat it on net revenue after its fee and gatekeeping",
      action:
        "use this row as the bar: only adopt a regional rail whose effective payback beats the horizon you would accept for more engineering on the global rail",
    },
  };

  const headline = `Regional rail fit: at $${v.region_revenue_usd_month}/mo regional agent revenue, ${v.rail_fee_pct}% rail fee and $${v.integration_cost_usd} integration, best rail is ${best.rail} (effective payback ${best.effective_payback_months} mo vs your ${v.launch_horizon_months}-mo horizon) - ${adopt_now_count} rails adopt-now, ${pilot_prep_count} pilot-prep, ${watch_count} watch`;

  return {
    region_revenue_usd_month: round2(v.region_revenue_usd_month),
    best_rail: best.rail,
    best_effective_payback_months: best.effective_payback_months,
    adopt_now_count,
    pilot_prep_count,
    watch_count,
    rails: rows,
    money_note: notes[best.rail].money_note,
    action: notes[best.rail].action,
    headline,
    formula_note:
      "per rail: fee_usd_month = region_revenue_usd_month * rail_fee_pct / 100 (0 for the stablecoin rail you already run); net_usd_month = region_revenue_usd_month - fee_usd_month; payback_months = integration_cost_usd / net_usd_month (null when net <= 0); effective_payback_months = payback_months + months_to_live (news-anchored: Muse/Kanana 0, JP KYA 3, TH PromptPay 6, EU banks 12); verdict skip when net <= 0, adopt_now when effective <= max(launch_horizon_months, 1), pilot_prep when effective <= 2x that, else watch; the stablecoin baseline row is the comparison bar, never the winner while a regional rail is adoptable or pilot-ready; best_rail = lowest effective payback among regional adopt_now, else pilot_prep, else the baseline.",
  };
}

export const regionalRailFitTool = {
  slug: "x402-regional-rail-fit",
  path: "/api/x402/x402-regional-rail-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Regional Rail Fit",
  tags: ["x402", "payments", "apis"],
  description:
    "x402-regional-rail-fit: December 2026 agent rails went regional - Kakao Pay x Meta Muse (KR, live), Kanana Business Connect (KR), MUFG KYA consortium (JP, Mar 2027), Mastercard-Krungthai PromptPay A2A (TH), EU banks (EBA 14%). Grade each rail: net revenue after the fee, payback on integration cost, pilot delay, adopt/pilot/watch verdict. Send region_revenue_usd_month=, integration_cost_usd=, rail_fee_pct=, launch_horizon_months=. Deterministic math, no account, $0.002 on Base.",
  params: {
    region_revenue_usd_month: {
      description: "expected monthly agent revenue from the region at maturity, USD, required",
    },
    integration_cost_usd: { description: "one-time engineering cost to add the rail, USD, required" },
    rail_fee_pct: { description: "merchant fee of the regional rail, percent, required" },
    launch_horizon_months: {
      description: "how many months of payback you accept before launching, integer, required",
    },
  },
  required: ["region_revenue_usd_month", "integration_cost_usd", "rail_fee_pct", "launch_horizon_months"],
  exampleQuery: {
    region_revenue_usd_month: "5000",
    integration_cost_usd: "800",
    rail_fee_pct: "2.5",
    launch_horizon_months: "6",
  },
  outputSchema: {
    type: "object",
    properties: {
      region_revenue_usd_month: { type: "number" },
      best_rail: { type: "string" },
      best_effective_payback_months: { type: "number" },
      adopt_now_count: { type: "integer" },
      pilot_prep_count: { type: "integer" },
      watch_count: { type: "integer" },
      rails: { type: "array", items: { type: "object" } },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: [
      "region_revenue_usd_month",
      "best_rail",
      "best_effective_payback_months",
      "adopt_now_count",
      "pilot_prep_count",
      "watch_count",
      "rails",
      "money_note",
      "action",
      "headline",
      "formula_note",
    ],
  },
  outputExample: {
  "region_revenue_usd_month": 5000,
  "best_rail": "kr_kakao_muse",
  "best_effective_payback_months": 0.2,
  "adopt_now_count": 3,
  "pilot_prep_count": 1,
  "watch_count": 1,
  "rails": [
    {
      "rail": "kr_kakao_muse",
      "region": "South Korea",
      "status": "live",
      "months_to_live": 0,
      "anchor": "Kakao Pay is the only Korean payment method in Meta Muse (agent live Dec 10, payments Dec 15); Meta plans Muse merchant fees (Semafor Dec 10)",
      "gross_usd_month": 5000,
      "fee_usd_month": 125,
      "net_usd_month": 4875,
      "payback_months": 0.2,
      "effective_payback_months": 0.2,
      "verdict": "adopt_now"
    },
    {
      "rail": "kr_kakao_kanana",
      "region": "South Korea",
      "status": "live",
      "months_to_live": 0,
      "anchor": "Kakao Pay settles Kanana Business Connect agent orders in the KakaoTalk chat window (announced Dec 16); 3-step in-chat checkout",
      "gross_usd_month": 5000,
      "fee_usd_month": 125,
      "net_usd_month": 4875,
      "payback_months": 0.2,
      "effective_payback_months": 0.2,
      "verdict": "adopt_now"
    },
    {
      "rail": "jp_mufg_kya",
      "region": "Japan",
      "status": "pilot_prep",
      "months_to_live": 3,
      "anchor": "MUFG + Mitsubishi UFJ Trust + Nicos + NTT Data + Paygent consortium (Dec 8) standardizes KYA/agentic payments, B2C+B2B pilots targeted from Mar 2027",
      "gross_usd_month": 5000,
      "fee_usd_month": 125,
      "net_usd_month": 4875,
      "payback_months": 0.2,
      "effective_payback_months": 3.2,
      "verdict": "adopt_now"
    },
    {
      "rail": "th_promptpay_a2a",
      "region": "Thailand",
      "status": "pilot",
      "months_to_live": 6,
      "anchor": "Mastercard + Krungthai Bank (Dec 2) pilot Agent Pay over PromptPay A2A real-time rails with Verifiable Intent records",
      "gross_usd_month": 5000,
      "fee_usd_month": 125,
      "net_usd_month": 4875,
      "payback_months": 0.2,
      "effective_payback_months": 6.2,
      "verdict": "pilot_prep"
    },
    {
      "rail": "eu_banks_eba",
      "region": "EU/EEA",
      "status": "early",
      "months_to_live": 12,
      "anchor": "EBA December report: 14% of surveyed EU/EEA banks work on agentic AI in payments (5% live, 8% piloting); agent identity + security flagged as open problems",
      "gross_usd_month": 5000,
      "fee_usd_month": 125,
      "net_usd_month": 4875,
      "payback_months": 0.2,
      "effective_payback_months": 12.2,
      "verdict": "watch"
    },
    {
      "rail": "global_x402_stablecoin",
      "region": "Global",
      "status": "live",
      "months_to_live": 0,
      "anchor": "x402 over stablecoins (USDC) stays the rail-agnostic default: no regional gatekeeper, instant settlement, you already run it",
      "gross_usd_month": 5000,
      "fee_usd_month": 0,
      "net_usd_month": 5000,
      "payback_months": 0,
      "effective_payback_months": 0,
      "verdict": "adopt_now"
    }
  ],
  "money_note": "Regional rail: Muse is live in Korea with Kakao Pay as the only payment method - merchants meeting Muse buyers now ride the first-mover window before Meta's planned merchant fees and rival sellers arrive",
  "action": "list your agent-payable offer through Kakao Pay/Muse merchant onboarding first, price in the coming merchant fee, and re-run this tool when Meta publishes the fee schedule",
  "headline": "Regional rail fit: at $5000/mo regional agent revenue, 2.5% rail fee and $800 integration, best rail is kr_kakao_muse (effective payback 0.2 mo vs your 6-mo horizon) - 3 rails adopt-now, 1 pilot-prep, 1 watch",
  "formula_note": "per rail: fee_usd_month = region_revenue_usd_month * rail_fee_pct / 100 (0 for the stablecoin rail you already run); net_usd_month = region_revenue_usd_month - fee_usd_month; payback_months = integration_cost_usd / net_usd_month (null when net <= 0); effective_payback_months = payback_months + months_to_live (news-anchored: Muse/Kanana 0, JP KYA 3, TH PromptPay 6, EU banks 12); verdict skip when net <= 0, adopt_now when effective <= max(launch_horizon_months, 1), pilot_prep when effective <= 2x that, else watch; the stablecoin baseline row is the comparison bar, never the winner while a regional rail is adoptable or pilot-ready; best_rail = lowest effective payback among regional adopt_now, else pilot_prep, else the baseline."
},
  validate(q) {
    const num = (k, opts = {}) => {
      const raw = q?.[k];
      const n = Number(raw);
      if (raw === undefined || raw === "" || !Number.isFinite(n)) return { ok: false, error: `missing_${k}`, hint: `send ${k}= as a number` };
      if (opts.int && !Number.isInteger(n)) return { ok: false, error: `bad_${k}`, hint: `${k} must be an integer` };
      if (opts.min !== undefined && n < opts.min) return { ok: false, error: `bad_${k}`, hint: `${k} must be >= ${opts.min}` };
      if (opts.max !== undefined && n > opts.max) return { ok: false, error: `bad_${k}`, hint: `${k} must be <= ${opts.max}` };
      return { ok: true, n };
    };
    const rev = num("region_revenue_usd_month", { min: 1, max: 10000000 });
    if (!rev.ok) return rev;
    const cost = num("integration_cost_usd", { min: 1, max: 1000000 });
    if (!cost.ok) return cost;
    const fee = num("rail_fee_pct", { min: 0, max: 25 });
    if (!fee.ok) return fee;
    const horizon = num("launch_horizon_months", { int: true, min: 0, max: 24 });
    if (!horizon.ok) return horizon;
    return {
      ok: true,
      value: {
        region_revenue_usd_month: rev.n,
        integration_cost_usd: cost.n,
        rail_fee_pct: fee.n,
        launch_horizon_months: horizon.n,
      },
    };
  },
  run(v) {
    return regionalRailFit(v);
  },
};
