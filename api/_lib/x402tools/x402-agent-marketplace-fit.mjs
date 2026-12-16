// x402-agent-marketplace-fit: should an agent seller list on agent
// marketplaces (Google Cloud Marketplace, Pactquay, agent task boards) or sell
// direct? Net marketplace revenue versus net direct revenue and a verdict,
// returning go_marketplace / dual_channel / stay_direct.

const round2 = (n) => Math.round(n * 100) / 100;

function agentMarketplaceFit(v) {
  const marketplace_net_usd = round2(v.marketplace_sales_usd_month * (1 - v.marketplace_fee_pct / 100));
  const direct_net_usd = round2(v.direct_sales_usd_month - v.direct_marketing_usd_month);
  let verdict;
  if (marketplace_net_usd > 2 * direct_net_usd) verdict = "go_marketplace";
  else if (direct_net_usd > 2 * marketplace_net_usd) verdict = "stay_direct";
  else verdict = "dual_channel";
  const copy = {
    go_marketplace: {
      money_note:
        "agent marketplace fit: net marketplace revenue runs at least twice direct net - the platform's buyer traffic is worth more than its fee even at your cut",
      action:
        "list on the marketplaces your buyers already search, keep the direct channel for renegotiation leverage, and re-run this tool quarterly as fees and volumes move",
    },
    dual_channel: {
      money_note:
        "agent marketplace fit: marketplace net and direct net are within 2x of each other - neither channel wins, so run both and let the mix decide",
      action:
        "keep both channels live, track net revenue per channel monthly, and shift effort toward whichever channel's net grows - re-run this tool when a fee changes",
    },
    stay_direct: {
      money_note:
        "agent marketplace fit: direct net runs at least twice marketplace net after their fee - your own marketing already buys cheaper distribution than the platform",
      action:
        "stay direct, use marketplaces only for discovery listings you do not push, and re-run this tool when platform traffic or your marketing cost changes materially",
    },
  };
  const headline = `agent marketplace fit: ${v.marketplace_sales_usd_month} USD/month of marketplace sales nets ${marketplace_net_usd} USD after the ${v.marketplace_fee_pct}% fee; direct sales of ${v.direct_sales_usd_month} USD net ${direct_net_usd} USD after marketing`;
  return {
    marketplace_net_usd,
    direct_net_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "marketplace_net_usd = marketplace_sales_usd_month * (1 - marketplace_fee_pct/100); direct_net_usd = direct_sales_usd_month - direct_marketing_usd_month; verdict = go_marketplace if marketplace_net_usd > 2*direct_net_usd, stay_direct if direct_net_usd > 2*marketplace_net_usd, else dual_channel.",
  };
}

export const agentMarketplaceFitTool = {
  slug: "x402-agent-marketplace-fit",
  path: "/api/x402/x402-agent-marketplace-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Marketplace Fit",
  tags: ["agentic-commerce", "distribution", "cost"],
  description:
    "x402-agent-marketplace-fit: should an agent seller list on agent marketplaces or sell direct? Net marketplace revenue versus net direct revenue and a verdict, returning go_marketplace / dual_channel / stay_direct. Params: marketplace_sales_usd_month=, marketplace_fee_pct=, direct_sales_usd_month=, direct_marketing_usd_month= (required). Deterministic math, no account, $0.002 on Base.",
  params: {
    marketplace_sales_usd_month: { description: "USD monthly sales you could make through agent marketplaces, required" },
    marketplace_fee_pct: { description: "marketplace fee or commission, 0-100, required" },
    direct_sales_usd_month: { description: "USD monthly direct sales, required" },
    direct_marketing_usd_month: { description: "USD monthly marketing cost that drives the direct sales, required" },
  },
  required: [
    "marketplace_sales_usd_month",
    "marketplace_fee_pct",
    "direct_sales_usd_month",
    "direct_marketing_usd_month",
  ],
  exampleQuery: {
    marketplace_sales_usd_month: "2000",
    marketplace_fee_pct: "5",
    direct_sales_usd_month: "800",
    direct_marketing_usd_month: "300",
  },
  outputSchema: {
    type: "object",
    properties: {
      marketplace_net_usd: { type: "number" },
      direct_net_usd: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["verdict", "marketplace_net_usd"],
  },
  outputExample: {
    marketplace_net_usd: 1900,
    direct_net_usd: 500,
    verdict: "go_marketplace",
    money_note:
      "agent marketplace fit: net marketplace revenue runs at least twice direct net - the platform's buyer traffic is worth more than its fee even at your cut",
    headline:
      "agent marketplace fit: 2000 USD/month of marketplace sales nets 1900 USD after the 5% fee; direct sales of 800 USD net 500 USD after marketing",
    action:
      "list on the marketplaces your buyers already search, keep the direct channel for renegotiation leverage, and re-run this tool quarterly as fees and volumes move",
    formula_note:
      "marketplace_net_usd = marketplace_sales_usd_month * (1 - marketplace_fee_pct/100); direct_net_usd = direct_sales_usd_month - direct_marketing_usd_month; verdict = go_marketplace if marketplace_net_usd > 2*direct_net_usd, stay_direct if direct_net_usd > 2*marketplace_net_usd, else dual_channel.",
  },
  validate(q) {
    const marketplace_sales_usd_month = Number(q?.marketplace_sales_usd_month);
    if (!Number.isFinite(marketplace_sales_usd_month) || marketplace_sales_usd_month < 0) return { ok: false, error: "MARKETPLACE_SALES_USD_MONTH_INVALID (number >= 0)" };
    const marketplace_fee_pct = Number(q?.marketplace_fee_pct);
    if (!Number.isFinite(marketplace_fee_pct) || marketplace_fee_pct < 0 || marketplace_fee_pct > 100) return { ok: false, error: "MARKETPLACE_FEE_PCT_INVALID (number 0-100)" };
    const direct_sales_usd_month = Number(q?.direct_sales_usd_month);
    if (!Number.isFinite(direct_sales_usd_month) || direct_sales_usd_month < 0) return { ok: false, error: "DIRECT_SALES_USD_MONTH_INVALID (number >= 0)" };
    const direct_marketing_usd_month = Number(q?.direct_marketing_usd_month);
    if (!Number.isFinite(direct_marketing_usd_month) || direct_marketing_usd_month < 0) return { ok: false, error: "DIRECT_MARKETING_USD_MONTH_INVALID (number >= 0)" };
    return {
      ok: true,
      value: {
        marketplace_sales_usd_month,
        marketplace_fee_pct,
        direct_sales_usd_month,
        direct_marketing_usd_month,
      },
    };
  },
  run(v) {
    const check = agentMarketplaceFitTool.validate(v);
    if (!check.ok) throw new Error(check.error);
    return agentMarketplaceFit(check.value);
  },
};
