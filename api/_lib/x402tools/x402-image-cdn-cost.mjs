// x402-image-cdn-cost: how much does your image CDN/transform pipeline really
// cost per month? Transform overage + bandwidth overage on top of the plan,
// an AVIF/WebP modern-format savings estimate and a verdict with the next
// move, returning enable_modern_formats / upgrade_plan / healthy.

const round2 = (n) => Math.round(n * 100) / 100;

function imageCdnCost(v) {
  const transform_overage_usd = round2(
    (Math.max(0, v.transformations_month - v.included_transformations) / 1000) *
      v.transform_overage_per_1k_usd
  );
  const bandwidth_cost_usd = round2(v.bandwidth_gb * v.bandwidth_overage_per_gb_usd);
  const total_monthly_usd = round2(v.plan_price_usd + transform_overage_usd + bandwidth_cost_usd);
  const modern_format_savings_usd = round2(
    (bandwidth_cost_usd * Math.min(30, v.avif_webp_pct)) / 100
  );
  let verdict;
  if (v.avif_webp_pct < 30 && modern_format_savings_usd >= 5) verdict = "enable_modern_formats";
  else if (transform_overage_usd > v.plan_price_usd) verdict = "upgrade_plan";
  else verdict = "healthy";
  const copy = {
    enable_modern_formats: {
      money_note:
        "image cdn: under 30 percent of your images serve as AVIF/WebP while bandwidth is your biggest overage line - modern formats typically cut image bytes 20-30 percent, an estimate not a promise",
      action:
        "switch your transform pipeline to auto AVIF/WebP with JPEG fallback, then re-run this tool next month with the new avif_webp_pct to see the real delta",
    },
    upgrade_plan: {
      money_note:
        "image cdn: transform overage alone costs more than your plan - the overage rate is eating you alive per thousand transformations",
      action:
        "price the next plan tier against your transformation volume, then re-run this tool with the new included_transformations and plan_price_usd to confirm the upgrade pays for itself",
    },
    healthy: {
      money_note: "image cdn: overages are small relative to the plan and formats are reasonably modern",
      action: "no action needed; re-run monthly or after any traffic spike",
    },
  };
  const headline = `image cdn: ${v.transformations_month} transformations and ${v.bandwidth_gb} GB cost ${total_monthly_usd} USD/month on top of a ${v.plan_price_usd} USD plan; AVIF/WebP could save about ${modern_format_savings_usd} USD/month`;
  return {
    transform_overage_usd,
    bandwidth_cost_usd,
    total_monthly_usd,
    modern_format_savings_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "transform_overage_usd = max(0, transformations_month - included_transformations)/1000 * transform_overage_per_1k_usd; bandwidth_cost_usd = bandwidth_gb * bandwidth_overage_per_gb_usd; total_monthly_usd = plan_price_usd + transform_overage_usd + bandwidth_cost_usd; modern_format_savings_usd = bandwidth_cost_usd * min(30, avif_webp_pct)/100; verdict = enable_modern_formats if avif_webp_pct < 30 and modern_format_savings_usd >= 5, else upgrade_plan if transform_overage_usd > plan_price_usd, else healthy. Savings are a rough bandwidth-side estimate only; transform counts and per-unit rates are unchanged.",
  };
}

export const imageCdnCostTool = {
  slug: "x402-image-cdn-cost",
  path: "/api/x402/x402-image-cdn-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Image CDN Cost",
  tags: ["agent-tools", "infrastructure", "cost"],
  description:
    "x402-image-cdn-cost: what does your image CDN/transform pipeline really cost per month? Transform overage, bandwidth overage, an AVIF/WebP modern-format savings estimate and a verdict, returning enable_modern_formats / upgrade_plan / healthy. Params: transformations_month=, included_transformations=, transform_overage_per_1k_usd=, bandwidth_gb=, bandwidth_overage_per_gb_usd=, plan_price_usd=, avif_webp_pct= (required). Deterministic math, no account, $0.002 on Base.",
  params: {
    transformations_month: { description: "image transformations served this month, required" },
    included_transformations: { description: "transformations included in the plan, required" },
    transform_overage_per_1k_usd: { description: "USD charged per 1000 transformations beyond the included amount, required" },
    bandwidth_gb: { description: "CDN bandwidth used this month in GB, required" },
    bandwidth_overage_per_gb_usd: { description: "USD charged per GB of bandwidth, required" },
    plan_price_usd: { description: "flat monthly plan price USD, required" },
    avif_webp_pct: { description: "percent of responses already served as AVIF/WebP (0-100), required" },
  },
  required: [
    "transformations_month",
    "included_transformations",
    "transform_overage_per_1k_usd",
    "bandwidth_gb",
    "bandwidth_overage_per_gb_usd",
    "plan_price_usd",
    "avif_webp_pct",
  ],
  exampleQuery: {
    transformations_month: "420000",
    included_transformations: "400000",
    transform_overage_per_1k_usd: "1",
    bandwidth_gb: "600",
    bandwidth_overage_per_gb_usd: "0.1",
    plan_price_usd: "89",
    avif_webp_pct: "10",
  },
  outputSchema: {
    type: "object",
    properties: {
      transform_overage_usd: { type: "number" },
      bandwidth_cost_usd: { type: "number" },
      total_monthly_usd: { type: "number" },
      modern_format_savings_usd: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["verdict", "total_monthly_usd"],
  },
  outputExample: {
    transform_overage_usd: 20,
    bandwidth_cost_usd: 60,
    total_monthly_usd: 169,
    modern_format_savings_usd: 6,
    verdict: "enable_modern_formats",
    money_note:
      "image cdn: under 30 percent of your images serve as AVIF/WebP while bandwidth is your biggest overage line - modern formats typically cut image bytes 20-30 percent, an estimate not a promise",
    headline:
      "image cdn: 420000 transformations and 600 GB cost 169 USD/month on top of a 89 USD plan; AVIF/WebP could save about 6 USD/month",
    action:
      "switch your transform pipeline to auto AVIF/WebP with JPEG fallback, then re-run this tool next month with the new avif_webp_pct to see the real delta",
    formula_note:
      "transform_overage_usd = max(0, transformations_month - included_transformations)/1000 * transform_overage_per_1k_usd; bandwidth_cost_usd = bandwidth_gb * bandwidth_overage_per_gb_usd; total_monthly_usd = plan_price_usd + transform_overage_usd + bandwidth_cost_usd; modern_format_savings_usd = bandwidth_cost_usd * min(30, avif_webp_pct)/100; verdict = enable_modern_formats if avif_webp_pct < 30 and modern_format_savings_usd >= 5, else upgrade_plan if transform_overage_usd > plan_price_usd, else healthy. Savings are a rough bandwidth-side estimate only; transform counts and per-unit rates are unchanged.",
  },
  validate(q) {
    const transformations_month = Number(q?.transformations_month);
    if (!Number.isInteger(transformations_month) || transformations_month < 0) return { ok: false, error: "TRANSFORMATIONS_MONTH_INVALID (integer >= 0)" };
    const included_transformations = Number(q?.included_transformations);
    if (!Number.isInteger(included_transformations) || included_transformations < 0) return { ok: false, error: "INCLUDED_TRANSFORMATIONS_INVALID (integer >= 0)" };
    const transform_overage_per_1k_usd = Number(q?.transform_overage_per_1k_usd);
    if (!Number.isFinite(transform_overage_per_1k_usd) || transform_overage_per_1k_usd < 0) return { ok: false, error: "TRANSFORM_OVERAGE_PER_1K_USD_INVALID (number >= 0)" };
    const bandwidth_gb = Number(q?.bandwidth_gb);
    if (!Number.isFinite(bandwidth_gb) || bandwidth_gb < 0) return { ok: false, error: "BANDWIDTH_GB_INVALID (number >= 0)" };
    const bandwidth_overage_per_gb_usd = Number(q?.bandwidth_overage_per_gb_usd);
    if (!Number.isFinite(bandwidth_overage_per_gb_usd) || bandwidth_overage_per_gb_usd < 0) return { ok: false, error: "BANDWIDTH_OVERAGE_PER_GB_USD_INVALID (number >= 0)" };
    const plan_price_usd = Number(q?.plan_price_usd);
    if (!Number.isFinite(plan_price_usd) || plan_price_usd < 0) return { ok: false, error: "PLAN_PRICE_USD_INVALID (number >= 0)" };
    const avif_webp_pct = Number(q?.avif_webp_pct);
    if (!Number.isFinite(avif_webp_pct) || avif_webp_pct < 0 || avif_webp_pct > 100) return { ok: false, error: "AVIF_WEBP_PCT_INVALID (number 0-100)" };
    return {
      ok: true,
      value: {
        transformations_month,
        included_transformations,
        transform_overage_per_1k_usd,
        bandwidth_gb,
        bandwidth_overage_per_gb_usd,
        plan_price_usd,
        avif_webp_pct,
      },
    };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return imageCdnCost(w.value);
  },
};

export default imageCdnCostTool;
