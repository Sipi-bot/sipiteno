// x402-tts-cost: what does an agent's text-to-speech pipeline really cost per
// month? Raw characters synthesized, the retry tax (takes rejected and
// re-synthesized), audio minutes produced, the human voice-over equivalent for
// the same audio and a verdict, returning cut_regen / keep_automating / cost_fine.

const round2 = (n) => Math.round(n * 100) / 100;

function ttsCost(v) {
  const raw_chars_month = v.chars_day * 30;
  const retry_extra_chars = Math.round(raw_chars_month * v.retry_rate_pct / 100);
  const total_chars_month = raw_chars_month + retry_extra_chars;
  const tts_month_usd = round2(total_chars_month / 1000 * v.price_per_1k_chars_usd);
  const retry_tax_month_usd = round2(retry_extra_chars / 1000 * v.price_per_1k_chars_usd);
  const audio_minutes_month = v.chars_per_audio_minute > 0
    ? Math.round(raw_chars_month / v.chars_per_audio_minute)
    : 0;
  const human_equiv_month_usd = round2(audio_minutes_month * v.human_vo_usd_min);
  const retry_share_pct = tts_month_usd > 0
    ? Math.round((retry_tax_month_usd / tts_month_usd) * 1000) / 10
    : 0;
  let verdict;
  if (retry_share_pct > 40) verdict = "cut_regen";
  else if (tts_month_usd > 0 && human_equiv_month_usd >= 10 * tts_month_usd) verdict = "keep_automating";
  else verdict = "cost_fine";
  const copy = {
    cut_regen: {
      money_note:
        "tts cost: the retry tax is the biggest line item - rejected takes re-synthesized eat over 40% of the bill, so every script or voice-stability fix pays for itself immediately",
      action:
        "lock narration scripts before synthesis, pin voice settings, and only re-synthesize on hard failures, then re-run this tool to watch the retry share drop below 40%",
    },
    keep_automating: {
      money_note:
        "tts cost: machine speech is at least 10x cheaper than a human voice-over for this audio volume - the pipeline is a bargain, scale volume before optimizing pennies",
      action:
        "raise chars_day toward your real narration demand, keep price_per_1k_chars on the cheapest tier that passes your quality bar, and re-run monthly to confirm the human-equivalent gap stays wide",
    },
    cost_fine: {
      money_note:
        "tts cost: synthesis spend is small next to the human voice-over alternative - no lever is worth pulling yet, just keep the bill visible",
      action:
        "set a monthly budget cap on the TTS provider, alert at 2x this month's total, and re-run this tool if audio volume or the per-character price moves",
    },
  };
  const headline = `tts cost: ${v.chars_day} chars/day with ${v.retry_rate_pct}% retries runs ${total_chars_month} chars/month = ${tts_month_usd} USD/month all-in; ${audio_minutes_month} audio minutes human-voiced would cost ${human_equiv_month_usd} USD (retry tax ${retry_tax_month_usd} USD = ${retry_share_pct}% of spend)`;
  return {
    raw_chars_month,
    retry_extra_chars,
    total_chars_month,
    tts_month_usd,
    retry_tax_month_usd,
    audio_minutes_month,
    human_equiv_month_usd,
    retry_share_pct,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "raw_chars_month = chars_day * 30; retry_extra_chars = raw_chars_month * retry_rate_pct/100; total_chars_month = raw_chars_month + retry_extra_chars; tts_month_usd = total_chars_month/1000 * price_per_1k_chars_usd; retry_tax_month_usd = retry_extra_chars/1000 * price_per_1k_chars_usd; audio_minutes_month = raw_chars_month / chars_per_audio_minute; human_equiv_month_usd = audio_minutes_month * human_vo_usd_min; retry_share_pct = retry_tax_month_usd / tts_month_usd * 100; verdict = cut_regen if retry_share_pct > 40, keep_automating if human_equiv_month_usd >= 10 * tts_month_usd, else cost_fine.",
  };
}

export const ttsCostTool = {
  slug: "x402-tts-cost",
  path: "/api/x402/x402-tts-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno TTS Cost",
  tags: ["agent-tools", "developer-tools", "cost"],
  description:
    "x402-tts-cost: what does an agent's text-to-speech pipeline cost per month? Raw characters, the retry tax on rejected takes, audio minutes produced, the human voice-over equivalent for the same audio and a verdict, returning cut_regen / keep_automating / cost_fine. Params: chars_day=, price_per_1k_chars_usd=, retry_rate_pct=, chars_per_audio_minute=, human_vo_usd_min= (required). Deterministic math, no account, $0.002 on Base.",
  params: {
    chars_day: { description: "characters your agent synthesizes per day, required" },
    price_per_1k_chars_usd: { description: "USD cost per 1,000 characters on your TTS API, required" },
    retry_rate_pct: { description: "percent of audio rejected and re-synthesized, 0-100, required" },
    chars_per_audio_minute: { description: "characters of script per minute of finished audio (~1000), required" },
    human_vo_usd_min: { description: "USD per minute for a human voice-over of similar quality, required" },
  },
  required: [
    "chars_day",
    "price_per_1k_chars_usd",
    "retry_rate_pct",
    "chars_per_audio_minute",
    "human_vo_usd_min",
  ],
  exampleQuery: {
    chars_day: "20000",
    price_per_1k_chars_usd: "0.10",
    retry_rate_pct: "15",
    chars_per_audio_minute: "1000",
    human_vo_usd_min: "50",
  },
  outputSchema: {
    type: "object",
    properties: {
      raw_chars_month: { type: "number" },
      retry_extra_chars: { type: "number" },
      total_chars_month: { type: "number" },
      tts_month_usd: { type: "number" },
      retry_tax_month_usd: { type: "number" },
      audio_minutes_month: { type: "number" },
      human_equiv_month_usd: { type: "number" },
      retry_share_pct: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["verdict", "tts_month_usd"],
  },
  outputExample: {
    raw_chars_month: 600000,
    retry_extra_chars: 90000,
    total_chars_month: 690000,
    tts_month_usd: 69,
    retry_tax_month_usd: 9,
    audio_minutes_month: 600,
    human_equiv_month_usd: 30000,
    retry_share_pct: 13,
    verdict: "keep_automating",
    money_note:
      "tts cost: machine speech is at least 10x cheaper than a human voice-over for this audio volume - the pipeline is a bargain, scale volume before optimizing pennies",
    headline:
      "tts cost: 20000 chars/day with 15% retries runs 690000 chars/month = 69 USD/month all-in; 600 audio minutes human-voiced would cost 30000 USD (retry tax 9 USD = 13% of spend)",
    action:
      "raise chars_day toward your real narration demand, keep price_per_1k_chars on the cheapest tier that passes your quality bar, and re-run monthly to confirm the human-equivalent gap stays wide",
    formula_note:
      "raw_chars_month = chars_day * 30; retry_extra_chars = raw_chars_month * retry_rate_pct/100; total_chars_month = raw_chars_month + retry_extra_chars; tts_month_usd = total_chars_month/1000 * price_per_1k_chars_usd; retry_tax_month_usd = retry_extra_chars/1000 * price_per_1k_chars_usd; audio_minutes_month = raw_chars_month / chars_per_audio_minute; human_equiv_month_usd = audio_minutes_month * human_vo_usd_min; retry_share_pct = retry_tax_month_usd / tts_month_usd * 100; verdict = cut_regen if retry_share_pct > 40, keep_automating if human_equiv_month_usd >= 10 * tts_month_usd, else cost_fine.",
  },
  validate(q) {
    const chars_day = Number(q?.chars_day);
    if (!Number.isInteger(chars_day) || chars_day < 0) return { ok: false, error: "CHARS_DAY_INVALID (integer >= 0)" };
    const price_per_1k_chars_usd = Number(q?.price_per_1k_chars_usd);
    if (!Number.isFinite(price_per_1k_chars_usd) || price_per_1k_chars_usd < 0) return { ok: false, error: "PRICE_PER_1K_CHARS_USD_INVALID (number >= 0)" };
    const retry_rate_pct = Number(q?.retry_rate_pct);
    if (!Number.isFinite(retry_rate_pct) || retry_rate_pct < 0 || retry_rate_pct > 100) return { ok: false, error: "RETRY_RATE_PCT_INVALID (number 0-100)" };
    const chars_per_audio_minute = Number(q?.chars_per_audio_minute);
    if (!Number.isFinite(chars_per_audio_minute) || chars_per_audio_minute < 0) return { ok: false, error: "CHARS_PER_AUDIO_MINUTE_INVALID (number >= 0)" };
    const human_vo_usd_min = Number(q?.human_vo_usd_min);
    if (!Number.isFinite(human_vo_usd_min) || human_vo_usd_min < 0) return { ok: false, error: "HUMAN_VO_USD_MIN_INVALID (number >= 0)" };
    return {
      ok: true,
      value: {
        chars_day,
        price_per_1k_chars_usd,
        retry_rate_pct,
        chars_per_audio_minute,
        human_vo_usd_min,
      },
    };
  },
  run(v) {
    const check = ttsCostTool.validate(v);
    if (!check.ok) throw new Error(check.error);
    return ttsCost(check.value);
  },
};
