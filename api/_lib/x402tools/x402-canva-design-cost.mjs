// x402-canva-design-cost: before an agent budgeting marketing assets picks
// "hire a freelance designer" or "run everything through Canva templates",
// price the whole month both ways. Designers charge per asset; templates cost
// minutes of an in-house operator plus the Canva subscription. One call answers
// "which side of the line is this month on": use_templates / hybrid_flow /
// hire_designer. Pure math, no network. $0.002 USDC on Base. Preview at the
// -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export function canvaVerdict(saving_usd, per_asset_usd, designer_cost_per_asset_usd) {
  if (saving_usd > 0 && per_asset_usd < designer_cost_per_asset_usd / 2) return "use_templates";
  if (saving_usd > 0) return "hybrid_flow";
  return "hire_designer";
}

export function canvaDesignCost({ assets_per_month, designer_cost_per_asset_usd, template_minutes_per_asset, hourly_usd, canva_subscription_usd } = {}) {
  const assets = Number(assets_per_month);
  const perAsset = Number(designer_cost_per_asset_usd);
  const minutes = Number(template_minutes_per_asset) || 15;
  const hourly = Number(hourly_usd) || 35;
  const subscription = Number(canva_subscription_usd) || 13;

  const designer_total = r2(assets * perAsset);
  const template_hours = r2((assets * minutes) / 60);
  const template_total = r2(template_hours * hourly + subscription);
  const saving = r2(designer_total - template_total);
  const per_asset = assets > 0 ? r4(template_total / assets) : 0;
  const verdict = canvaVerdict(saving, per_asset, perAsset);

  const copy = {
    use_templates: {
      money_note: "canva design cost: templates land each asset under half the designer quote - the subscription and operator minutes are rounding errors next to per-asset design fees, so lock the template lane this month",
      headline: `use_templates: ${assets} assets cost ${template_total.toFixed(2)} USD via templates vs ${designer_total.toFixed(2)} USD via a designer - saving ${saving.toFixed(2)} USD (${per_asset.toFixed(4)} USD per asset)`,
      action: "standardize on Canva templates this month; re-run if asset complexity rises so template minutes per asset approach the designer quote",
    },
    hybrid_flow: {
      money_note: "canva design cost: templates still save money overall but per-asset cost is over half the designer quote - a few hero assets are worth outsourcing while the rest stay templated",
      headline: `hybrid_flow: ${assets} assets cost ${template_total.toFixed(2)} USD via templates vs ${designer_total.toFixed(2)} USD via a designer - saving ${saving.toFixed(2)} USD (${per_asset.toFixed(4)} USD per asset)`,
      action: "template the routine assets and outsource only the hero pieces where template minutes balloon - re-run with a lower minutes figure for the templated subset",
    },
    hire_designer: {
      money_note: "canva design cost: template minutes plus subscription eat the whole designer budget at this volume - paying per asset is the cheaper contract this month",
      headline: `hire_designer: ${assets} assets cost ${template_total.toFixed(2)} USD via templates vs ${designer_total.toFixed(2)} USD via a designer - templates save nothing here`,
      action: "commission the designer for this batch; revisit templates only if volume grows enough to amortize the minutes per asset",
    },
  };

  return {
    designer_total,
    template_hours,
    template_total,
    saving,
    per_asset,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const canvaDesignCostTool = {
  slug: "x402-canva-design-cost",
  path: "/api/x402/x402-canva-design-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Canva Design Cost",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-canva-design-cost prices a month of creative assets both ways: freelance designer per asset vs Canva templates (operator minutes plus subscription). Use when budgeting marketing or content asset production. Returns designer_total, template_total, saving, per_asset, use_templates / hybrid_flow / hire_designer. Pure math, no network. $0.002 on Base. Params: assets_per_month= (required), designer_cost_per_asset_usd= (required), template_minutes_per_asset=, hourly_usd=, canva_subscription_usd=.",
  params: {
    assets_per_month: { description: "assets produced per month, required, integer >= 1" },
    designer_cost_per_asset_usd: { description: "freelance designer quote per asset in USD, required, > 0" },
    template_minutes_per_asset: { description: "operator minutes per templated asset, default 15" },
    hourly_usd: { description: "in-house operator hourly rate in USD, default 35" },
    canva_subscription_usd: { description: "monthly Canva subscription in USD, default 13" },
  },
  required: ["assets_per_month", "designer_cost_per_asset_usd"],
  exampleQuery: {
    assets_per_month: "40",
    designer_cost_per_asset_usd: "45",
    template_minutes_per_asset: "15",
    hourly_usd: "35",
    canva_subscription_usd: "13",
  },
  outputSchema: {
    type: "object",
    properties: {
      designer_total: { type: "number" },
      template_hours: { type: "number" },
      template_total: { type: "number" },
      saving: { type: "number" },
      per_asset: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["designer_total", "template_hours", "template_total", "saving", "per_asset", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "designer_total": 1800,
      "template_hours": 10,
      "template_total": 363,
      "saving": 1437,
      "per_asset": 9.075,
      "verdict": "use_templates",
      "money_note": "canva design cost: templates land each asset under half the designer quote - the subscription and operator minutes are rounding errors next to per-asset design fees, so lock the template lane this month",
      "headline": "use_templates: 40 assets cost 363.00 USD via templates vs 1800.00 USD via a designer - saving 1437.00 USD (9.0750 USD per asset)",
      "action": "standardize on Canva templates this month; re-run if asset complexity rises so template minutes per asset approach the designer quote"
    },
  validate(q) {
    if (q?.assets_per_month === undefined || String(q.assets_per_month).trim() === "") return { ok: false, error: "ASSETS_PER_MONTH_REQUIRED" };
    const assets = Number(q.assets_per_month);
    if (!Number.isInteger(assets) || assets < 1) return { ok: false, error: "ASSETS_PER_MONTH_INVALID (INTEGER >= 1)" };
    if (q?.designer_cost_per_asset_usd === undefined || String(q.designer_cost_per_asset_usd).trim() === "") return { ok: false, error: "DESIGNER_COST_PER_ASSET_USD_REQUIRED" };
    const perAssetRaw = q.designer_cost_per_asset_usd;
    const perAsset = Number(perAssetRaw);
    if (!Number.isFinite(perAsset) || perAsset <= 0) return { ok: false, error: "DESIGNER_COST_PER_ASSET_USD_INVALID (POSITIVE NUMBER)" };
    const minutesRaw = q.template_minutes_per_asset;
    if (minutesRaw !== undefined && String(minutesRaw).trim() !== "") {
      const minutes = Number(minutesRaw);
      if (!Number.isFinite(minutes) || minutes < 0) return { ok: false, error: "TEMPLATE_MINUTES_PER_ASSET_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const hourlyRaw = q.hourly_usd;
    if (hourlyRaw !== undefined && String(hourlyRaw).trim() !== "") {
      const hourly = Number(hourlyRaw);
      if (!Number.isFinite(hourly) || hourly <= 0) return { ok: false, error: "HOURLY_USD_INVALID (POSITIVE NUMBER)" };
    }
    const subRaw = q.canva_subscription_usd;
    if (subRaw !== undefined && String(subRaw).trim() !== "") {
      const sub = Number(subRaw);
      if (!Number.isFinite(sub) || sub < 0) return { ok: false, error: "CANVA_SUBSCRIPTION_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    return { ok: true, value: {
      assets_per_month: assets,
      designer_cost_per_asset_usd: perAsset,
      template_minutes_per_asset: minutesRaw === undefined || String(minutesRaw).trim() === "" ? 15 : Number(minutesRaw),
      hourly_usd: hourlyRaw === undefined || String(hourlyRaw).trim() === "" ? 35 : Number(hourlyRaw),
      canva_subscription_usd: subRaw === undefined || String(subRaw).trim() === "" ? 13 : Number(subRaw),
    } };
  },
  async run(v) {
    return canvaDesignCost(v);
  },
};

export default canvaDesignCostTool;
