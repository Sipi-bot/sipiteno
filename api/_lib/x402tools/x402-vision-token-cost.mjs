// x402-vision-token-cost: the economics of a multimodal image stream. Low
// detail vision bills a flat 85 tokens per image; high detail bills 85 base
// plus 170 tokens per 512px tile after scaling the short side to 768px, so a
// 1024px square at high detail is 765 tokens. This tool prices the monthly
// input bill for an image stream, compares low versus high detail, prices a
// downscale fix, and verdicts: flat floor fine, downscale to halve, switch to
// low, or noise-level spend. Offline arithmetic. Send images_per_day=,
// image_width=, image_height=, detail=, input_usd_per_mtok=,
// days_per_month=. $0.002 USDC on Base. Preview at
// /api/x402/x402-vision-token-cost-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

// OpenAI-style tile math: scale so the short side fits 768px and the long
// side fits 2000px, then count 512px tiles and bill 85 base + 170 per tile.
function highTokensFor(w, h) {
  const scale = Math.min(1, 768 / Math.min(w, h), 2000 / Math.max(w, h));
  const sw = Math.max(1, Math.floor(w * scale));
  const sh = Math.max(1, Math.floor(h * scale));
  const tiles = Math.ceil(sw / 512) * Math.ceil(sh / 512);
  return { tiles, tokens: 85 + 170 * tiles, scaled: `${sw}x${sh}` };
}

export const visionTokenCostTool = {
  slug: "x402-vision-token-cost",
  path: "/api/x402/x402-vision-token-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Vision Token Cost",
  tags: ["apis", "economics", "ai-agents"],
  description:
    "x402-vision-token-cost Vision token cost: what a stream of images bills as multimodal input. Low detail is a flat 85 tokens per image; high detail is 85 base plus 170 tokens per 512px tile after scaling the short side to 768px. Prices the monthly bill, compares low vs high, prices a downscale fix, verdicts: flat-floor fine / downscale / switch to low / noise. Send images_per_day=, image_width=, image_height=, detail=, input_usd_per_mtok=, days_per_month=. $0.002 on Base.",
  params: {
    images_per_day: { description: "images sent per day, whole number" },
    image_width: { description: "native image width in pixels" },
    image_height: { description: "native image height in pixels" },
    detail: { description: "low|high vision detail tier" },
    input_usd_per_mtok: { description: "model input price per 1M tokens, USD" },
    days_per_month: { description: "sending days per month, whole number" },
  },
  required: ["images_per_day", "image_width", "image_height", "detail", "input_usd_per_mtok", "days_per_month"],
  exampleQuery: { images_per_day: "500", image_width: "1024", image_height: "1024", detail: "high", input_usd_per_mtok: "2.5", days_per_month: "30" },
  outputSchema: { type: "object", properties: { month_usd: { type: "number" }, "images_month": { "type": "number" }, "scaled_dimensions": { "type": "string" }, "tiles_per_image": { "type": "number" }, "tokens_per_image": { "type": "number" }, "month_tokens": { "type": "number" }, "low_detail_month_usd": { "type": "number" }, "high_detail_month_usd": { "type": "number" }, "downscale": { "type": "object" }, "per_image_usd": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "images_month": 15000,
      "scaled_dimensions": "768x768",
      "tiles_per_image": 4,
      "tokens_per_image": 765,
      "month_tokens": 11475000,
      "month_usd": 28.6875,
      "low_detail_month_usd": 3.1875,
      "high_detail_month_usd": 28.6875,
      "downscale": {
        "tiles": 1,
        "tokens_per_image": 255,
        "scaled": "512x512",
        "month_usd": 9.5625,
        "savings_usd": 19.125
      },
      "per_image_usd": 0.0019,
      "money_note": "500 imgs x 30 days = 15000 images; x 765 tokens = 11.47M tokens; x $2.5/M = $28.6875/mo (low detail: $3.1875, high detail: $28.6875)",
      "headline": "downscale: 4 tiles per image at 768x768 bills $28.6875/mo; halving resolution drops it to $9.5625/mo, saving $19.125",
      "action": "resize client-side to 512x512 before upload: same stream bills $9.5625/mo instead of $28.6875, $229.5/yr saved with one resize call"
    },
  validate(q) {
    const out = {};
    for (const k of ["images_per_day", "image_width", "image_height", "input_usd_per_mtok", "days_per_month"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.images_per_day) || out.images_per_day < 1) return { ok: false, error: "images_per_day_invalid" };
    if (!Number.isInteger(out.image_width) || out.image_width < 16 || out.image_width > 8192) return { ok: false, error: "image_width_invalid" };
    if (!Number.isInteger(out.image_height) || out.image_height < 16 || out.image_height > 8192) return { ok: false, error: "image_height_invalid" };
    if (out.input_usd_per_mtok <= 0) return { ok: false, error: "input_usd_per_mtok_invalid" };
    if (!Number.isInteger(out.days_per_month) || out.days_per_month < 1 || out.days_per_month > 31) return { ok: false, error: "days_per_month_invalid" };
    out.detail = String(q.detail || "").toLowerCase();
    if (out.detail !== "low" && out.detail !== "high") return { ok: false, error: "detail_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const high = highTokensFor(v.image_width, v.image_height);
    const tokensLow = 85;
    const tokensChosen = v.detail === "high" ? high.tokens : tokensLow;
    const imagesMonth = v.images_per_day * v.days_per_month;
    const monthTokens = imagesMonth * tokensChosen;
    const monthUsd = r4((monthTokens / 1e6) * v.input_usd_per_mtok);
    const lowMonthUsd = r4(((imagesMonth * tokensLow) / 1e6) * v.input_usd_per_mtok);
    const highMonthUsd = r4(((imagesMonth * high.tokens) / 1e6) * v.input_usd_per_mtok);
    let downscale = null;
    if (v.detail === "high" && v.image_width > 512 && v.image_height > 512) {
      const half = highTokensFor(Math.floor(v.image_width / 2), Math.floor(v.image_height / 2));
      const halfUsd = r4(((imagesMonth * half.tokens) / 1e6) * v.input_usd_per_mtok);
      downscale = { tiles: half.tiles, tokens_per_image: half.tokens, scaled: half.scaled, month_usd: halfUsd, savings_usd: r4(Math.max(0, monthUsd - halfUsd)) };
    }
    let headline, action;
    if (v.detail === "low") {
      headline = `flat floor: low detail keeps every image at a flat ${tokensLow} tokens, $${monthUsd}/mo for ${imagesMonth} images`;
      action = `high detail on the same stream would bill $${highMonthUsd}/mo (${high.tiles} tiles, ${high.tokens} tokens per image); keep low for high-volume flows and escalate to high only when answers truly depend on fine detail`;
    } else if (monthUsd >= 10 && high.tiles >= 4 && downscale && downscale.savings_usd > 0) {
      headline = `downscale: ${high.tiles} tiles per image at ${high.scaled} bills $${monthUsd}/mo; halving resolution drops it to $${downscale.month_usd}/mo, saving $${downscale.savings_usd}`;
      action = `resize client-side to ${downscale.scaled} before upload: same stream bills $${downscale.month_usd}/mo instead of $${monthUsd}, $${r4(downscale.savings_usd * 12)}/yr saved with one resize call`;
    } else if (monthUsd >= 10) {
      headline = `switch to low: ${high.tiles} tile${high.tiles === 1 ? "" : "s"} per image (${high.tokens} tokens) bills $${monthUsd}/mo; low detail would bill $${lowMonthUsd}/mo`;
      action = `flipping this stream to low detail saves $${r4(monthUsd - lowMonthUsd)}/mo; downscaling does not help (${v.image_width}x${v.image_height} already scales to ${high.scaled}), so cut the detail tier, not the pixels`;
    } else {
      headline = `noise: $${monthUsd}/mo for ${imagesMonth} images at ${high.tiles} tile${high.tiles === 1 ? "" : "s"} (${tokensChosen} tokens per image)`;
      action = `under $10/mo this stream is not worth optimizing; revisit if volume, resolution or the per-token price grows`;
    }
    return { ok: true, result: {
      images_month: imagesMonth,
      scaled_dimensions: v.detail === "high" ? high.scaled : null,
      tiles_per_image: v.detail === "high" ? high.tiles : null,
      tokens_per_image: tokensChosen,
      month_tokens: monthTokens,
      month_usd: monthUsd,
      low_detail_month_usd: lowMonthUsd,
      high_detail_month_usd: highMonthUsd,
      downscale: downscale,
      per_image_usd: r4(monthUsd / imagesMonth),
      money_note: `${v.images_per_day} imgs x ${v.days_per_month} days = ${imagesMonth} images; x ${tokensChosen} tokens = ${(monthTokens / 1e6).toFixed(2)}M tokens; x $${r4(v.input_usd_per_mtok)}/M = $${monthUsd}/mo (low detail: $${lowMonthUsd}, high detail: $${highMonthUsd})`,
      headline,
      action,
    } };
  },
};
