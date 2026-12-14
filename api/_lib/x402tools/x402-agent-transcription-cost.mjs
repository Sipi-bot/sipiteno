// x402-agent-transcription-cost: Deepgram/Whisper-bill-shock analog for
// agentic economy - what does speech-to-text cost the agent loop? Audio
// minutes x per-minute price with re-transcription waste and human review
// labor, returning cache_transcripts / review_broader / transcription_healthy
// verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function transcriptionCost(v) {
  const api_cost_usd = round2(v.audio_minutes * v.price_per_minute_usd);
  const wasted_usd = round2(v.audio_minutes * (v.redundancy_pct / 100) * v.price_per_minute_usd);
  const review_hours = round2((v.audio_minutes * (v.human_review_minutes_pct / 100)) / 60);
  const review_cost_usd = round2(review_hours * v.hourly_rate_usd);
  const total_monthly_usd = round2(api_cost_usd + wasted_usd + review_cost_usd);
  let verdict;
  if (review_cost_usd > 400) verdict = "review_broader";
  else if (v.redundancy_pct > 25) verdict = "cache_transcripts";
  else verdict = "transcription_healthy";
  const copy = {
    review_broader: {
      money_note: "transcription: human review hours cost more than the API - people are re-listening to audio machines already transcribed",
      action: "review only low-confidence segments flagged by the model instead of whole recordings",
    },
    cache_transcripts: {
      money_note: "transcription: more than a quarter of audio minutes are re-transcribed duplicates - the cache is the cheapest feature you are not using",
      action: "hash audio files and reuse stored transcripts before paying for the same minute twice",
    },
    transcription_healthy: {
      money_note: "transcription: cost per audio minute is healthy at this volume",
      action: "no action needed; re-check when audio minutes grow an order of magnitude",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month across ${v.audio_minutes} audio minutes (${wasted_usd.toFixed(2)} wasted on re-transcription, ${review_cost_usd.toFixed(2)} review labor)`;
  return {
    api_cost_usd,
    wasted_usd,
    review_hours,
    review_cost_usd,
    total_monthly_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const transcriptionCostTool = {
  slug: "x402-agent-transcription-cost",
  path: "/api/x402/x402-agent-transcription-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Transcription Cost",
  tags: ["agent-tools", "infra", "cost"],
  description:
    "x402-agent-transcription-cost: what does speech-to-text cost the agent loop? Audio minutes x per-minute price with re-transcription waste and human review labor, returning cache_transcripts / review_broader / transcription_healthy. Params: audio_minutes=, price_per_minute_usd= (required), redundancy_pct=, human_review_minutes_pct=, hourly_rate_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    audio_minutes: { description: "audio minutes transcribed per month, required" },
    price_per_minute_usd: { description: "STT price per audio minute, required" },
    redundancy_pct: { description: "percent of audio re-transcribed 0-100, default 15" },
    human_review_minutes_pct: { description: "percent of minutes human-reviewed 0-100, default 0" },
    hourly_rate_usd: { description: "reviewer hourly rate, default 40" },
  },
  required: ["audio_minutes", "price_per_minute_usd"],
  exampleQuery: {
    audio_minutes: "9000",
    price_per_minute_usd: "0.0043",
    redundancy_pct: "15",
    human_review_minutes_pct: "10",
    hourly_rate_usd: "40",
  },
  outputSchema: { type: "object", properties: { api_cost_usd: { type: "number" }, wasted_usd: { type: "number" }, review_hours: { type: "number" }, review_cost_usd: { type: "number" }, total_monthly_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd"] },
  outputExample: {
    api_cost_usd: 38.7,
    wasted_usd: 5.81,
    review_hours: 15,
    review_cost_usd: 600,
    total_monthly_usd: 644.51,
    verdict: "review_broader",
    money_note: "transcription: human review hours cost more than the API - people are re-listening to audio machines already transcribed",
    headline: "review_broader: 644.51 USD/month across 9000 audio minutes (5.81 wasted on re-transcription, 600.00 review labor)",
    action: "review only low-confidence segments flagged by the model instead of whole recordings",
  },
  validate(q) {
    const audio_minutes = Number(q?.audio_minutes);
    if (!Number.isFinite(audio_minutes) || audio_minutes < 1) return { ok: false, error: "AUDIO_MINUTES_INVALID (number >= 1)" };
    const price_per_minute_usd = Number(q.price_per_minute_usd);
    if (!Number.isFinite(price_per_minute_usd) || price_per_minute_usd <= 0) return { ok: false, error: "PRICE_PER_MINUTE_USD_INVALID (positive number)" };
    const redundancy_pct = q.redundancy_pct !== undefined && q.redundancy_pct !== "" ? Number(q.redundancy_pct) : 15;
    if (!Number.isFinite(redundancy_pct) || redundancy_pct < 0 || redundancy_pct > 100) return { ok: false, error: "REDUNDANCY_PCT_INVALID (number 0-100)" };
    const human_review_minutes_pct = q.human_review_minutes_pct !== undefined && q.human_review_minutes_pct !== "" ? Number(q.human_review_minutes_pct) : 0;
    if (!Number.isFinite(human_review_minutes_pct) || human_review_minutes_pct < 0 || human_review_minutes_pct > 100) return { ok: false, error: "HUMAN_REVIEW_MINUTES_PCT_INVALID (number 0-100)" };
    const hourly_rate_usd = q.hourly_rate_usd !== undefined && q.hourly_rate_usd !== "" ? Number(q.hourly_rate_usd) : 40;
    if (!Number.isFinite(hourly_rate_usd) || hourly_rate_usd <= 0) return { ok: false, error: "HOURLY_RATE_USD_INVALID (positive number)" };
    return { ok: true, value: { audio_minutes, price_per_minute_usd, redundancy_pct, human_review_minutes_pct, hourly_rate_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return transcriptionCost(w.value);
  },
};

export default transcriptionCostTool;
