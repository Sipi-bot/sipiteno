// x402-image-gen-cost: what does an agent's image-generation pipeline really
// cost per month? Raw generations plus the regen tax (rejected images the
// agent regenerates), storage carry, the human-design equivalent for the same
// volume and a verdict, returning cut_regen / keep_automating / cost_fine.

const round2 = (n) => Math.round(n * 100) / 100;

function imageGenCost(v) {
  const raw_month = v.images_day * 30;
  const regen_extra = Math.round(raw_month * v.regen_rate_pct / 100);
  const total_generations_month = raw_month + regen_extra;
  const gen_month_usd = round2(total_generations_month * v.price_per_image_usd);
  const regen_tax_month_usd = round2(regen_extra * v.price_per_image_usd);
  const storage_month_usd = round2(v.storage_gb_month * v.storage_usd_gb_month);
  const total_month_usd = round2(gen_month_usd + storage_month_usd);
  const human_equiv_month_usd = round2(raw_month * v.human_design_cost_usd);
  const regen_share_pct = total_month_usd > 0
    ? Math.round((regen_tax_month_usd / total_month_usd) * 1000) / 10
    : 0;
  let verdict;
  if (regen_share_pct > 40) verdict = "cut_regen";
  else if (human_equiv_month_usd >= 10 * total_month_usd && total_month_usd > 0) verdict = "keep_automating";
  else verdict = "cost_fine";
  const copy = {
    cut_regen: {
      money_note:
        "image-gen cost: the regen tax is the biggest line item - rejected and regenerated images eat over 40% of the bill, so every prompt or seed fix pays for itself immediately",
      action:
        "lock prompts as templates, pin seeds for anything reusable, and only regenerate on hard failures, then re-run this tool to watch the regen share drop below 40%",
    },
    keep_automating: {
      money_note:
        "image-gen cost: machine generation is at least 10x cheaper than human design for this volume - the pipeline is a bargain, scale volume before optimizing pennies",
      action:
        "raise images_day toward your real demand, keep price_per_image on the cheapest tier that passes your quality bar, and re-run monthly to confirm the human-equivalent gap stays wide",
    },
    cost_fine: {
      money_note:
        "image-gen cost: generation and storage spend is small next to the human-design alternative - no lever is worth pulling yet, just keep the bill visible",
      action:
        "set a monthly budget cap on the generation provider, alert at 2x this month's total, and re-run this tool if volume or the per-image price moves",
    },
  };
  const headline = `image-gen cost: ${v.images_day} images/day with ${v.regen_rate_pct}% regen runs ${total_generations_month} generations/month = ${total_month_usd} USD/month all-in; human-designed the same volume would cost ${human_equiv_month_usd} USD (regen tax ${regen_tax_month_usd} USD = ${regen_share_pct}% of spend)`;
  return {
    raw_month,
    regen_extra,
    total_generations_month,
    gen_month_usd,
    regen_tax_month_usd,
    storage_month_usd,
    total_month_usd,
    human_equiv_month_usd,
    regen_share_pct,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "raw_month = images_day * 30; regen_extra = raw_month * regen_rate_pct/100; total_generations_month = raw_month + regen_extra; gen_month_usd = total_generations_month * price_per_image_usd; regen_tax_month_usd = regen_extra * price_per_image_usd; storage_month_usd = storage_gb_month * storage_usd_gb_month; total_month_usd = gen_month_usd + storage_month_usd; human_equiv_month_usd = raw_month * human_design_cost_usd; regen_share_pct = regen_tax_month_usd / total_month_usd * 100; verdict = cut_regen if regen_share_pct > 40, keep_automating if human_equiv_month_usd >= 10 * total_month_usd, else cost_fine.",
  };
}

export const imageGenCostTool = {
  slug: "x402-image-gen-cost",
  path: "/api/x402/x402-image-gen-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Image Gen Cost",
  tags: ["agent-tools", "developer-tools", "cost"],
  description:
    "x402-image-gen-cost: what does an agent's image-generation pipeline cost per month? Raw generations, the regen tax on rejected images, storage carry, the human-design equivalent for the same volume and a verdict, returning cut_regen / keep_automating / cost_fine. Params: images_day=, price_per_image_usd=, regen_rate_pct=, storage_gb_month=, storage_usd_gb_month=, human_design_cost_usd= (required). Deterministic math, no account, $0.002 on Base.",
  params: {
    images_day: { description: "images your agent generates per day, required" },
    price_per_image_usd: { description: "USD cost per generation on your image API, required" },
    regen_rate_pct: { description: "percent of images rejected and regenerated, 0-100, required" },
    storage_gb_month: { description: "gigabytes of generated images stored per month, required" },
    storage_usd_gb_month: { description: "USD per stored GB per month, required" },
    human_design_cost_usd: { description: "USD cost of one human-designed image of similar quality, required" },
  },
  required: [
    "images_day",
    "price_per_image_usd",
    "regen_rate_pct",
    "storage_gb_month",
    "storage_usd_gb_month",
    "human_design_cost_usd",
  ],
  exampleQuery: {
    images_day: "80",
    price_per_image_usd: "0.04",
    regen_rate_pct: "25",
    storage_gb_month: "12",
    storage_usd_gb_month: "0.021",
    human_design_cost_usd: "40",
  },
  outputSchema: {
    type: "object",
    properties: {
      raw_month: { type: "number" },
      regen_extra: { type: "number" },
      total_generations_month: { type: "number" },
      gen_month_usd: { type: "number" },
      regen_tax_month_usd: { type: "number" },
      storage_month_usd: { type: "number" },
      total_month_usd: { type: "number" },
      human_equiv_month_usd: { type: "number" },
      regen_share_pct: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["verdict", "total_month_usd"],
  },
  outputExample: {
    raw_month: 2400,
    regen_extra: 600,
    total_generations_month: 3000,
    gen_month_usd: 120,
    regen_tax_month_usd: 24,
    storage_month_usd: 0.25,
    total_month_usd: 120.25,
    human_equiv_month_usd: 96000,
    regen_share_pct: 20,
    verdict: "keep_automating",
    money_note:
      "image-gen cost: machine generation is at least 10x cheaper than human design for this volume - the pipeline is a bargain, scale volume before optimizing pennies",
    headline:
      "image-gen cost: 80 images/day with 25% regen runs 3000 generations/month = 120.25 USD/month all-in; human-designed the same volume would cost 96000 USD (regen tax 24 USD = 20% of spend)",
    action:
      "raise images_day toward your real demand, keep price_per_image on the cheapest tier that passes your quality bar, and re-run monthly to confirm the human-equivalent gap stays wide",
    formula_note:
      "raw_month = images_day * 30; regen_extra = raw_month * regen_rate_pct/100; total_generations_month = raw_month + regen_extra; gen_month_usd = total_generations_month * price_per_image_usd; regen_tax_month_usd = regen_extra * price_per_image_usd; storage_month_usd = storage_gb_month * storage_usd_gb_month; total_month_usd = gen_month_usd + storage_month_usd; human_equiv_month_usd = raw_month * human_design_cost_usd; regen_share_pct = regen_tax_month_usd / total_month_usd * 100; verdict = cut_regen if regen_share_pct > 40, keep_automating if human_equiv_month_usd >= 10 * total_month_usd, else cost_fine.",
  },
  validate(q) {
    const images_day = Number(q?.images_day);
    if (!Number.isInteger(images_day) || images_day < 0) return { ok: false, error: "IMAGES_DAY_INVALID (integer >= 0)" };
    const price_per_image_usd = Number(q?.price_per_image_usd);
    if (!Number.isFinite(price_per_image_usd) || price_per_image_usd < 0) return { ok: false, error: "PRICE_PER_IMAGE_USD_INVALID (number >= 0)" };
    const regen_rate_pct = Number(q?.regen_rate_pct);
    if (!Number.isFinite(regen_rate_pct) || regen_rate_pct < 0 || regen_rate_pct > 100) return { ok: false, error: "REGEN_RATE_PCT_INVALID (number 0-100)" };
    const storage_gb_month = Number(q?.storage_gb_month);
    if (!Number.isFinite(storage_gb_month) || storage_gb_month < 0) return { ok: false, error: "STORAGE_GB_MONTH_INVALID (number >= 0)" };
    const storage_usd_gb_month = Number(q?.storage_usd_gb_month);
    if (!Number.isFinite(storage_usd_gb_month) || storage_usd_gb_month < 0) return { ok: false, error: "STORAGE_USD_GB_MONTH_INVALID (number >= 0)" };
    const human_design_cost_usd = Number(q?.human_design_cost_usd);
    if (!Number.isFinite(human_design_cost_usd) || human_design_cost_usd < 0) return { ok: false, error: "HUMAN_DESIGN_COST_USD_INVALID (number >= 0)" };
    return {
      ok: true,
      value: {
        images_day,
        price_per_image_usd,
        regen_rate_pct,
        storage_gb_month,
        storage_usd_gb_month,
        human_design_cost_usd,
      },
    };
  },
  run(v) {
    const check = imageGenCostTool.validate(v);
    if (!check.ok) throw new Error(check.error);
    return imageGenCost(check.value);
  },
};
