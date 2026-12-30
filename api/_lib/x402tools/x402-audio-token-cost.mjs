// x402-audio-token-cost: the economics of a voice-agent audio stream. OpenAI-style
// audio token rates bill 100 tokens per second of audio input and 200 tokens per
// second of audio output, so a 45s-in / 60s-out call bills 4500 + 12000 tokens and
// audio output usually dominates the bill. This tool prices the monthly voice bill
// from call volume and per-call seconds, compares it with a text-mode equivalent
// (speech at about 3.5 tokens per second, billed at text input/output rates),
// prices the savings, and verdicts: noise, out-heavy (cut audio-out seconds or
// speak only the final answer), text-first (transcribe in, answer in text), or
// voice-core (the voice bill is intrinsic, price the product accordingly).
// Deterministic. Offline arithmetic. Send calls_per_day=, avg_in_seconds=,
// avg_out_seconds=, audio_in_usd_per_mtok=, audio_out_usd_per_mtok=,
// text_in_usd_per_mtok=, text_out_usd_per_mtok=, days_per_month=. $0.002 USDC
// on Base. Preview at /api/x402/x402-audio-token-cost-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

// OpenAI-style audio token rates and a speech-to-text token density.
const AUDIO_TPS_IN = 100;
const AUDIO_TPS_OUT = 200;
const TEXT_TPS = 3.5;

export const audioTokenCostTool = {
  slug: "x402-audio-token-cost",
  path: "/api/x402/x402-audio-token-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Audio Token Cost",
  tags: ["apis", "economics", "ai-agents"],
  description:
    "x402-audio-token-cost Voice-agent audio bill economics: 100 tokens per second of audio input and 200 per second of output, so audio-out usually dominates a realtime voice bill. Prices the monthly bill from call volume and per-call seconds, compares a text-mode equivalent at speech density. Verdicts: noise / out-heavy / text-first / voice-core. Deterministic. Offline arithmetic. $0.002 on Base. Preview at /api/x402/x402-audio-token-cost-preview.",
  params: {
    calls_per_day: { description: "voice-agent calls per day, whole number" },
    avg_in_seconds: { description: "average audio-input seconds per call" },
    avg_out_seconds: { description: "average audio-output seconds per call" },
    audio_in_usd_per_mtok: { description: "audio input price per 1M tokens, USD" },
    audio_out_usd_per_mtok: { description: "audio output price per 1M tokens, USD" },
    text_in_usd_per_mtok: { description: "text input price per 1M tokens, USD (text-mode compare)" },
    text_out_usd_per_mtok: { description: "text output price per 1M tokens, USD (text-mode compare)" },
    days_per_month: { description: "calling days per month, whole number" },
  },
  required: ["calls_per_day", "avg_in_seconds", "avg_out_seconds", "audio_in_usd_per_mtok", "audio_out_usd_per_mtok", "text_in_usd_per_mtok", "text_out_usd_per_mtok", "days_per_month"],
  exampleQuery: { calls_per_day: "200", avg_in_seconds: "45", avg_out_seconds: "60", audio_in_usd_per_mtok: "32", audio_out_usd_per_mtok: "64", text_in_usd_per_mtok: "2.5", text_out_usd_per_mtok: "10", days_per_month: "30" },
  outputSchema: { type: "object", properties: { calls_month: { type: "number" }, in_tokens_per_call: { type: "number" }, out_tokens_per_call: { type: "number" }, in_tokens_month: { type: "number" }, out_tokens_month: { type: "number" }, voice_month_usd: { type: "number" }, voice_in_usd: { type: "number" }, voice_out_usd: { type: "number" }, text_month_usd: { type: "number" }, savings_usd: { type: "number" }, savings_share_pct: { type: "number" }, output_share_pct: { type: "number" }, per_call_usd: { type: "number" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } } },
  outputExample: {
    calls_month: 6000,
    in_tokens_per_call: 4500,
    out_tokens_per_call: 12000,
    in_tokens_month: 27000000,
    out_tokens_month: 72000000,
    voice_month_usd: 5472,
    voice_in_usd: 864,
    voice_out_usd: 4608,
    text_month_usd: 14.97,
    savings_usd: 5457.03,
    savings_share_pct: 99.7264,
    output_share_pct: 84.2105,
    per_call_usd: 0.912,
    money_note: "200 calls x 30 days = 6000 calls; audio in 4500 tok + out 12000 tok per call (100/200 tok per second, 3.5 tok per second of speech for text mode); voice bill $5472/mo (in $864 + out $4608); text-mode equivalent $14.97/mo",
    headline: "out-heavy: audio output is 84.2105% of the $5472/mo voice bill; cutting per-call audio-out seconds is the first lever",
    action: "cap audio-out seconds or stream text and speak only the final answer: the same traffic in text mode bills $14.97/mo instead of $5472/mo, a $65484.36/yr swing",
  },
  validate(q) {
    const out = {};
    for (const k of ["calls_per_day", "avg_in_seconds", "avg_out_seconds", "audio_in_usd_per_mtok", "audio_out_usd_per_mtok", "text_in_usd_per_mtok", "text_out_usd_per_mtok", "days_per_month"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.calls_per_day) || out.calls_per_day < 1) return { ok: false, error: "calls_per_day_invalid" };
    if (out.avg_in_seconds < 1 || out.avg_in_seconds > 3600) return { ok: false, error: "avg_in_seconds_invalid" };
    if (out.avg_out_seconds < 1 || out.avg_out_seconds > 3600) return { ok: false, error: "avg_out_seconds_invalid" };
    if (out.audio_in_usd_per_mtok <= 0) return { ok: false, error: "audio_in_usd_per_mtok_invalid" };
    if (out.audio_out_usd_per_mtok <= 0) return { ok: false, error: "audio_out_usd_per_mtok_invalid" };
    if (out.text_in_usd_per_mtok <= 0) return { ok: false, error: "text_in_usd_per_mtok_invalid" };
    if (out.text_out_usd_per_mtok <= 0) return { ok: false, error: "text_out_usd_per_mtok_invalid" };
    if (!Number.isInteger(out.days_per_month) || out.days_per_month < 1 || out.days_per_month > 31) return { ok: false, error: "days_per_month_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const inTokPerCall = v.avg_in_seconds * AUDIO_TPS_IN;
    const outTokPerCall = v.avg_out_seconds * AUDIO_TPS_OUT;
    const callsMonth = v.calls_per_day * v.days_per_month;
    const inTokMonth = callsMonth * inTokPerCall;
    const outTokMonth = callsMonth * outTokPerCall;
    const voiceInUsd = r4((inTokMonth / 1e6) * v.audio_in_usd_per_mtok);
    const voiceOutUsd = r4((outTokMonth / 1e6) * v.audio_out_usd_per_mtok);
    const voiceUsd = r4(voiceInUsd + voiceOutUsd);
    const textInTokPerCall = Math.ceil(v.avg_in_seconds * TEXT_TPS);
    const textOutTokPerCall = Math.ceil(v.avg_out_seconds * TEXT_TPS);
    const textUsd = r4(((callsMonth * textInTokPerCall) / 1e6) * v.text_in_usd_per_mtok + ((callsMonth * textOutTokPerCall) / 1e6) * v.text_out_usd_per_mtok);
    const savingsUsd = r4(Math.max(0, voiceUsd - textUsd));
    const savingsSharePct = voiceUsd > 0 ? r4((savingsUsd / voiceUsd) * 100) : 0;
    const outSharePct = voiceUsd > 0 ? r4((voiceOutUsd / voiceUsd) * 100) : 0;
    const perCallUsd = r4(voiceUsd / callsMonth);
    let headline, action;
    if (voiceUsd < 10) {
      headline = `noise: $${voiceUsd}/mo for ${callsMonth} voice calls (${r4(perCallUsd * 1000)} milli-USD per call)`;
      action = `under $10/mo the audio stream is not worth optimizing; revisit if call volume, seconds per call or the audio token price grows`;
    } else if (outSharePct >= 60) {
      headline = `out-heavy: audio output is ${outSharePct}% of the $${voiceUsd}/mo voice bill; cutting per-call audio-out seconds is the first lever`;
      action = `cap audio-out seconds or stream text and speak only the final answer: the same traffic in text mode bills $${textUsd}/mo instead of $${voiceUsd}/mo, a $${r2(savingsUsd * 12)}/yr swing`;
    } else if (savingsSharePct >= 50) {
      headline = `text-first: the voice bill is $${voiceUsd}/mo and the text-mode equivalent is $${textUsd}/mo (${savingsSharePct}% saved)`;
      action = `transcribe the caller once, answer in text, and speak only when the flow truly needs a voice: $${savingsUsd}/mo stays in the budget`;
    } else {
      headline = `voice-core: $${voiceUsd}/mo voice bill with text mode saving only ${savingsSharePct}% (${r4(voiceUsd - savingsUsd)} of the bill is genuinely audio)`;
      action = `the voice cost is intrinsic to the product, so price the subscription against $${r4(voiceUsd * 12)}/yr of audio spend instead of shaving seconds`;
    }
    return { ok: true, result: {
      calls_month: callsMonth,
      in_tokens_per_call: inTokPerCall,
      out_tokens_per_call: outTokPerCall,
      in_tokens_month: inTokMonth,
      out_tokens_month: outTokMonth,
      voice_month_usd: voiceUsd,
      voice_in_usd: voiceInUsd,
      voice_out_usd: voiceOutUsd,
      text_month_usd: textUsd,
      savings_usd: savingsUsd,
      savings_share_pct: savingsSharePct,
      output_share_pct: outSharePct,
      per_call_usd: perCallUsd,
      money_note: `${v.calls_per_day} calls x ${v.days_per_month} days = ${callsMonth} calls; audio in ${inTokPerCall} tok + out ${outTokPerCall} tok per call (100/200 tok per second, 3.5 tok per second of speech for text mode); voice bill $${voiceUsd}/mo (in $${voiceInUsd} + out $${voiceOutUsd}); text-mode equivalent $${textUsd}/mo`,
      headline,
      action,
    } };
  },
};
