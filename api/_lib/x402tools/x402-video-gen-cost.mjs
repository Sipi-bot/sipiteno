// x402-video-gen-cost: what does an agent's video-generation pipeline really
// cost per month? Raw generated seconds, the regen tax (clips rejected and
// regenerated), finished minutes produced, the human video-editor equivalent
// for the same footage and a verdict, returning cut_regen / keep_automating /
// cost_fine.

const round2 = (n) => Math.round(n * 100) / 100;

function videoGenCost(v) {
  const clips_month = v.clips_day * 30;
  const raw_seconds_month = clips_month * v.seconds_per_clip;
  const regen_extra_seconds = Math.round(raw_seconds_month * v.regen_rate_pct / 100);
  const total_seconds_month = raw_seconds_month + regen_extra_seconds;
  const video_month_usd = round2(total_seconds_month * v.price_per_second_usd);
  const regen_tax_month_usd = round2(regen_extra_seconds * v.price_per_second_usd);
  const finished_minutes_month = Math.round(raw_seconds_month / 60);
  const human_equiv_month_usd = round2(finished_minutes_month * v.human_editor_usd_min);
  const regen_share_pct = video_month_usd > 0
    ? Math.round((regen_tax_month_usd / video_month_usd) * 1000) / 10
    : 0;
  let verdict;
  if (regen_share_pct > 40) verdict = "cut_regen";
  else if (video_month_usd > 0 && human_equiv_month_usd >= 10 * video_month_usd) verdict = "keep_automating";
  else verdict = "cost_fine";
  const copy = {
    cut_regen: {
      money_note:
        "video-gen cost: the regen tax is the biggest line item - rejected clips regenerated eat over 40% of the bill, so every prompt or seed fix pays for itself immediately",
      action:
        "lock shot prompts as templates, pin seeds and reference frames for anything reusable, and only regenerate on hard failures, then re-run this tool to watch the regen share drop below 40%",
    },
    keep_automating: {
      money_note:
        "video-gen cost: machine generation is at least 10x cheaper than human editing for this footage volume - the pipeline is a bargain, scale volume before optimizing pennies",
      action:
        "raise clips_day toward your real content demand, keep price_per_second on the cheapest model that passes your quality bar, and re-run monthly to confirm the human-equivalent gap stays wide",
    },
    cost_fine: {
      money_note:
        "video-gen cost: generation spend is small next to the human-editor alternative - no lever is worth pulling yet, just keep the bill visible",
      action:
        "set a monthly budget cap on the video provider, alert at 2x this month's total, and re-run this tool if clip volume or the per-second price moves",
    },
  };
  const headline = `video-gen cost: ${v.clips_day} clips/day of ${v.seconds_per_clip}s with ${v.regen_rate_pct}% regen runs ${total_seconds_month} seconds/month = ${video_month_usd} USD/month all-in; ${finished_minutes_month} finished minutes human-edited would cost ${human_equiv_month_usd} USD (regen tax ${regen_tax_month_usd} USD = ${regen_share_pct}% of spend)`;
  return {
    clips_month,
    raw_seconds_month,
    regen_extra_seconds,
    total_seconds_month,
    video_month_usd,
    regen_tax_month_usd,
    finished_minutes_month,
    human_equiv_month_usd,
    regen_share_pct,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "clips_month = clips_day * 30; raw_seconds_month = clips_month * seconds_per_clip; regen_extra_seconds = raw_seconds_month * regen_rate_pct/100; total_seconds_month = raw_seconds_month + regen_extra_seconds; video_month_usd = total_seconds_month * price_per_second_usd; regen_tax_month_usd = regen_extra_seconds * price_per_second_usd; finished_minutes_month = raw_seconds_month/60; human_equiv_month_usd = finished_minutes_month * human_editor_usd_min; regen_share_pct = regen_tax_month_usd / video_month_usd * 100; verdict = cut_regen if regen_share_pct > 40, keep_automating if human_equiv_month_usd >= 10 * video_month_usd, else cost_fine.",
  };
}

export const videoGenCostTool = {
  slug: "x402-video-gen-cost",
  path: "/api/x402/x402-video-gen-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Video Gen Cost",
  tags: ["agent-tools", "developer-tools", "cost"],
  description:
    "x402-video-gen-cost: what does an agent's video-generation pipeline cost per month? Raw generated seconds, the regen tax on rejected clips, finished minutes produced, the human video-editor equivalent for the same footage and a verdict, returning cut_regen / keep_automating / cost_fine. Params: clips_day=, seconds_per_clip=, price_per_second_usd=, regen_rate_pct=, human_editor_usd_min= (required). Deterministic math, no account, $0.002 on Base.",
  params: {
    clips_day: { description: "video clips your agent generates per day, required" },
    seconds_per_clip: { description: "seconds per generated clip, required" },
    price_per_second_usd: { description: "USD cost per generated second on your video API, required" },
    regen_rate_pct: { description: "percent of clips rejected and regenerated, 0-100, required" },
    human_editor_usd_min: { description: "USD per finished minute for a human video editor of similar quality, required" },
  },
  required: [
    "clips_day",
    "seconds_per_clip",
    "price_per_second_usd",
    "regen_rate_pct",
    "human_editor_usd_min",
  ],
  exampleQuery: {
    clips_day: "10",
    seconds_per_clip: "10",
    price_per_second_usd: "0.15",
    regen_rate_pct: "25",
    human_editor_usd_min: "120",
  },
  outputSchema: {
    type: "object",
    properties: {
      clips_month: { type: "number" },
      raw_seconds_month: { type: "number" },
      regen_extra_seconds: { type: "number" },
      total_seconds_month: { type: "number" },
      video_month_usd: { type: "number" },
      regen_tax_month_usd: { type: "number" },
      finished_minutes_month: { type: "number" },
      human_equiv_month_usd: { type: "number" },
      regen_share_pct: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["verdict", "video_month_usd"],
  },
  outputExample: {
    clips_month: 300,
    raw_seconds_month: 3000,
    regen_extra_seconds: 750,
    total_seconds_month: 3750,
    video_month_usd: 562.5,
    regen_tax_month_usd: 112.5,
    finished_minutes_month: 50,
    human_equiv_month_usd: 6000,
    regen_share_pct: 20,
    verdict: "keep_automating",
    money_note:
      "video-gen cost: machine generation is at least 10x cheaper than human editing for this footage volume - the pipeline is a bargain, scale volume before optimizing pennies",
    headline:
      "video-gen cost: 10 clips/day of 10s with 25% regen runs 3750 seconds/month = 562.5 USD/month all-in; 50 finished minutes human-edited would cost 6000 USD (regen tax 112.5 USD = 20% of spend)",
    action:
      "raise clips_day toward your real content demand, keep price_per_second on the cheapest model that passes your quality bar, and re-run monthly to confirm the human-equivalent gap stays wide",
    formula_note:
      "clips_month = clips_day * 30; raw_seconds_month = clips_month * seconds_per_clip; regen_extra_seconds = raw_seconds_month * regen_rate_pct/100; total_seconds_month = raw_seconds_month + regen_extra_seconds; video_month_usd = total_seconds_month * price_per_second_usd; regen_tax_month_usd = regen_extra_seconds * price_per_second_usd; finished_minutes_month = raw_seconds_month/60; human_equiv_month_usd = finished_minutes_month * human_editor_usd_min; regen_share_pct = regen_tax_month_usd / video_month_usd * 100; verdict = cut_regen if regen_share_pct > 40, keep_automating if human_equiv_month_usd >= 10 * video_month_usd, else cost_fine.",
  },
  validate(q) {
    const clips_day = Number(q?.clips_day);
    if (!Number.isInteger(clips_day) || clips_day < 0) return { ok: false, error: "CLIPS_DAY_INVALID (integer >= 0)" };
    const seconds_per_clip = Number(q?.seconds_per_clip);
    if (!Number.isFinite(seconds_per_clip) || seconds_per_clip < 0) return { ok: false, error: "SECONDS_PER_CLIP_INVALID (number >= 0)" };
    const price_per_second_usd = Number(q?.price_per_second_usd);
    if (!Number.isFinite(price_per_second_usd) || price_per_second_usd < 0) return { ok: false, error: "PRICE_PER_SECOND_USD_INVALID (number >= 0)" };
    const regen_rate_pct = Number(q?.regen_rate_pct);
    if (!Number.isFinite(regen_rate_pct) || regen_rate_pct < 0 || regen_rate_pct > 100) return { ok: false, error: "REGEN_RATE_PCT_INVALID (number 0-100)" };
    const human_editor_usd_min = Number(q?.human_editor_usd_min);
    if (!Number.isFinite(human_editor_usd_min) || human_editor_usd_min < 0) return { ok: false, error: "HUMAN_EDITOR_USD_MIN_INVALID (number >= 0)" };
    return {
      ok: true,
      value: {
        clips_day,
        seconds_per_clip,
        price_per_second_usd,
        regen_rate_pct,
        human_editor_usd_min,
      },
    };
  },
  run(v) {
    const check = videoGenCostTool.validate(v);
    if (!check.ok) throw new Error(check.error);
    return videoGenCost(check.value);
  },
};
