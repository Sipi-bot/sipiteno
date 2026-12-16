// x402-bank-link-cost: what does bank account linking (Plaid/Mono/GoCardless
// style) really cost an agent or fintech flow per month? Successful links, the
// re-auth tax on expiring tokens, the manual-statement ops equivalent for the
// same volume and a verdict, returning drop_link / batch_links / keep_link.

const round2 = (n) => Math.round(n * 100) / 100;

function bankLinkCost(v) {
  const reauth_extra_links = Math.round(v.links_month * v.reauth_rate_pct / 100);
  const total_links_month = v.links_month + reauth_extra_links;
  const provider_month_usd = round2(total_links_month * v.price_per_link_usd);
  const reauth_tax_month_usd = round2(reauth_extra_links * v.price_per_link_usd);
  const manual_month_usd = round2(v.links_month * v.manual_minutes_per_link / 60 * v.ops_usd_hour);
  const savings_month_usd = round2(manual_month_usd - provider_month_usd);
  let verdict;
  if (savings_month_usd < 0) verdict = "drop_link";
  else if (provider_month_usd > 0 && reauth_tax_month_usd > 0.3 * provider_month_usd) verdict = "batch_links";
  else verdict = "keep_link";
  const copy = {
    drop_link: {
      money_note:
        "bank-link cost: at this volume the provider bill is larger than the manual-statement ops it replaces - linking is a luxury here, humans are cheaper",
      action:
        "drop the link provider for this flow, run manual statement collection until links_month grows past the break-even, and re-run this tool when volume doubles",
    },
    batch_links: {
      money_note:
        "bank-link cost: the re-auth tax on expiring tokens eats over 30% of the provider bill - every avoided re-auth pays for itself immediately",
      action:
        "raise token refresh windows, batch link events into scheduled windows instead of on-demand, and nudge users to re-consent before expiry, then re-run this tool to watch the tax fall",
    },
    keep_link: {
      money_note:
        "bank-link cost: the provider bill is far below the manual-statement ops for this volume - the pipeline is a bargain, scale link volume before optimizing pennies",
      action:
        "raise links_month toward your real onboarding demand, negotiate volume pricing at 2x current bill, and re-run monthly to confirm the savings gap stays wide",
    },
  };
  const headline = `bank-link cost: ${v.links_month} links/month at ${v.price_per_link_usd} USD with ${v.reauth_rate_pct}% re-auth runs ${total_links_month} paid links = ${provider_month_usd} USD/month; manual statements for the same volume cost ${manual_month_usd} USD (savings ${savings_month_usd} USD/month)`;
  return {
    reauth_extra_links,
    total_links_month,
    provider_month_usd,
    reauth_tax_month_usd,
    manual_month_usd,
    savings_month_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "reauth_extra_links = links_month * reauth_rate_pct/100; total_links_month = links_month + reauth_extra_links; provider_month_usd = total_links_month * price_per_link_usd; reauth_tax_month_usd = reauth_extra_links * price_per_link_usd; manual_month_usd = links_month * manual_minutes_per_link/60 * ops_usd_hour; savings_month_usd = manual_month_usd - provider_month_usd; verdict = drop_link if savings_month_usd < 0, batch_links if reauth_tax_month_usd > 0.3 * provider_month_usd, else keep_link.",
  };
}

export const bankLinkCostTool = {
  slug: "x402-bank-link-cost",
  path: "/api/x402/x402-bank-link-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Bank Link Cost",
  tags: ["agent-tools", "fintech", "cost"],
  description:
    "x402-bank-link-cost: what does bank account linking cost an agent or fintech flow per month? Successful links, the re-auth tax on expiring tokens, the manual-statement ops equivalent for the same volume and a verdict, returning drop_link / batch_links / keep_link. Params: links_month=, price_per_link_usd=, reauth_rate_pct=, manual_minutes_per_link=, ops_usd_hour= (required). Deterministic math, no account, $0.002 on Base.",
  params: {
    links_month: { description: "new bank account connections your flow makes per month, required" },
    price_per_link_usd: { description: "USD price per successful link on your bank-link provider, required" },
    reauth_rate_pct: { description: "percent of links needing a paid re-auth before the month ends, 0-100, required" },
    manual_minutes_per_link: { description: "ops minutes to verify one bank account manually from statements, required" },
    ops_usd_hour: { description: "USD hourly cost of the ops person doing manual verification, required" },
  },
  required: [
    "links_month",
    "price_per_link_usd",
    "reauth_rate_pct",
    "manual_minutes_per_link",
    "ops_usd_hour",
  ],
  exampleQuery: {
    links_month: "500",
    price_per_link_usd: "0.60",
    reauth_rate_pct: "10",
    manual_minutes_per_link: "6",
    ops_usd_hour: "25",
  },
  outputSchema: {
    type: "object",
    properties: {
      reauth_extra_links: { type: "number" },
      total_links_month: { type: "number" },
      provider_month_usd: { type: "number" },
      reauth_tax_month_usd: { type: "number" },
      manual_month_usd: { type: "number" },
      savings_month_usd: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["verdict", "provider_month_usd"],
  },
  outputExample: {
    reauth_extra_links: 50,
    total_links_month: 550,
    provider_month_usd: 330,
    reauth_tax_month_usd: 30,
    manual_month_usd: 1250,
    savings_month_usd: 920,
    verdict: "keep_link",
    money_note:
      "bank-link cost: the provider bill is far below the manual-statement ops for this volume - the pipeline is a bargain, scale link volume before optimizing pennies",
    headline:
      "bank-link cost: 500 links/month at 0.6 USD with 10% re-auth runs 550 paid links = 330 USD/month; manual statements for the same volume cost 1250 USD (savings 920 USD/month)",
    action:
      "raise links_month toward your real onboarding demand, negotiate volume pricing at 2x current bill, and re-run monthly to confirm the savings gap stays wide",
    formula_note:
      "reauth_extra_links = links_month * reauth_rate_pct/100; total_links_month = links_month + reauth_extra_links; provider_month_usd = total_links_month * price_per_link_usd; reauth_tax_month_usd = reauth_extra_links * price_per_link_usd; manual_month_usd = links_month * manual_minutes_per_link/60 * ops_usd_hour; savings_month_usd = manual_month_usd - provider_month_usd; verdict = drop_link if savings_month_usd < 0, batch_links if reauth_tax_month_usd > 0.3 * provider_month_usd, else keep_link.",
  },
  validate(q) {
    const links_month = Number(q?.links_month);
    if (!Number.isInteger(links_month) || links_month < 0) return { ok: false, error: "LINKS_MONTH_INVALID (integer >= 0)" };
    const price_per_link_usd = Number(q?.price_per_link_usd);
    if (!Number.isFinite(price_per_link_usd) || price_per_link_usd < 0) return { ok: false, error: "PRICE_PER_LINK_USD_INVALID (number >= 0)" };
    const reauth_rate_pct = Number(q?.reauth_rate_pct);
    if (!Number.isFinite(reauth_rate_pct) || reauth_rate_pct < 0 || reauth_rate_pct > 100) return { ok: false, error: "REAUTH_RATE_PCT_INVALID (number 0-100)" };
    const manual_minutes_per_link = Number(q?.manual_minutes_per_link);
    if (!Number.isFinite(manual_minutes_per_link) || manual_minutes_per_link < 0) return { ok: false, error: "MANUAL_MINUTES_PER_LINK_INVALID (number >= 0)" };
    const ops_usd_hour = Number(q?.ops_usd_hour);
    if (!Number.isFinite(ops_usd_hour) || ops_usd_hour < 0) return { ok: false, error: "OPS_USD_HOUR_INVALID (number >= 0)" };
    return {
      ok: true,
      value: {
        links_month,
        price_per_link_usd,
        reauth_rate_pct,
        manual_minutes_per_link,
        ops_usd_hour,
      },
    };
  },
  run(v) {
    const check = bankLinkCostTool.validate(v);
    if (!check.ok) throw new Error(check.error);
    return bankLinkCost(check.value);
  },
};
