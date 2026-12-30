// x402-video-token-cost: the economics of a video-analysis agent's input stream.
// Vision APIs bill video as sampled frames: the model ingests frames at the
// sampling fps (1 fps is the common default) and each frame bills like an image
// input (about 283 tokens per frame at low detail), so a 4-minute clip sampled at
// 1 fps bills about 68k tokens before the prompt. This tool prices the monthly
// video-input bill from watch minutes and sampling settings, prices the savings
// from halving the sampling fps, and verdicts: video_noise (under $1/mo, keep
// settings), downsample_fps (cut fps by half for a straight 50% cut), or
// shorten_watch (fps already lean, trim the minutes watched instead). An optional
// prev_monthly_bill_usd adds a delta for agents re-running the check after a
// settings change. Deterministic. Offline arithmetic. Send video_minutes_per_day=,
// calls_per_day=, fps=, tokens_per_frame=, usd_per_mtok=, days_per_month=.
// $0.002 USDC on Base. Preview at /api/x402/x402-video-token-cost-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export const videoTokenCostTool = {
  slug: "x402-video-token-cost",
  path: "/api/x402/x402-video-token-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Video Token Cost",
  tags: ["apis", "economics", "ai-agents"],
  description:
    "x402-video-token-cost Video-input token bill economics: vision APIs bill video as sampled frames (about 283 tokens per frame at 1 fps), so long clips silently dominate a multimodal agent's input bill. Prices the monthly bill from watch minutes and sampling, prices the halve-the-fps cut, verdicts video_noise / downsample_fps / shorten_watch. Deterministic. Offline arithmetic. $0.002 on Base. Preview at /api/x402/x402-video-token-cost-preview.",
  params: {
    video_minutes_per_day: { description: "total video minutes watched per day" },
    calls_per_day: { description: "separate video-analysis calls per day, whole number" },
    fps: { description: "frames sampled per second (1 is the common default)" },
    tokens_per_frame: { description: "tokens billed per frame (283 is the low-detail default)" },
    usd_per_mtok: { description: "input price per 1M tokens, USD" },
    days_per_month: { description: "watching days per month, whole number" },
    prev_monthly_bill_usd: { description: "optional: last monthly bill to add a delta line" },
  },
  required: ["video_minutes_per_day", "calls_per_day", "fps", "tokens_per_frame", "usd_per_mtok", "days_per_month"],
  exampleQuery: { video_minutes_per_day: "120", calls_per_day: "30", fps: "1", tokens_per_frame: "283", usd_per_mtok: "2.5", days_per_month: "30" },
  outputSchema: { type: "object", properties: { calls_month: { type: "number" }, seconds_per_video: { type: "number" }, frames_per_video: { type: "number" }, tokens_per_video: { type: "number" }, tokens_per_month: { type: "number" }, monthly_bill_usd: { type: "number" }, suggested_fps: { type: "number" }, savings_usd: { type: "number" }, savings_share_pct: { type: "number" }, per_call_usd: { type: "number" }, prev_monthly_bill_usd: { type: "number" }, delta_usd: { type: "number" }, delta_pct: { type: "number" }, trend: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } } },
  outputExample: {
    calls_month: 900,
    seconds_per_video: 240,
    frames_per_video: 240,
    tokens_per_video: 67920,
    tokens_per_month: 61128000,
    monthly_bill_usd: 152.82,
    suggested_fps: 0.5,
    savings_usd: 76.41,
    savings_share_pct: 50,
    per_call_usd: 0.1698,
    money_note: "30 videos/day x 30 days = 900 calls; 240 seconds per video sampled at 1 fps x 283 tokens = 67920 tokens per call; 61128000 tokens/mo bills $152.82 at $2.5 per 1M input tokens",
    headline: "downsample_fps: $152.82/mo video-input bill; halving sampling to 0.5 fps cuts it $76.41 (50%)",
    action: "drop sampling to 0.5 fps (or cap clip length): the same watch volume bills $76.41/mo, a $916.92/yr swing",
  },
  validate(q) {
    const out = {};
    for (const k of ["video_minutes_per_day", "calls_per_day", "fps", "tokens_per_frame", "usd_per_mtok", "days_per_month"]) {
      if (q?.[k] === undefined || String(q[k]).trim() === "") return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (out.video_minutes_per_day <= 0 || out.video_minutes_per_day > 1440) return { ok: false, error: "video_minutes_per_day_invalid" };
    if (!Number.isInteger(out.calls_per_day) || out.calls_per_day < 1) return { ok: false, error: "calls_per_day_invalid" };
    if (out.fps < 0.1 || out.fps > 10) return { ok: false, error: "fps_invalid" };
    if (out.tokens_per_frame <= 0 || out.tokens_per_frame > 5000) return { ok: false, error: "tokens_per_frame_invalid" };
    if (out.usd_per_mtok <= 0) return { ok: false, error: "usd_per_mtok_invalid" };
    if (!Number.isInteger(out.days_per_month) || out.days_per_month < 1 || out.days_per_month > 31) return { ok: false, error: "days_per_month_invalid" };
    if (q?.prev_monthly_bill_usd !== undefined && String(q.prev_monthly_bill_usd).trim() !== "") {
      const p = Number(q.prev_monthly_bill_usd);
      if (!Number.isFinite(p) || p < 0) return { ok: false, error: "prev_monthly_bill_usd_invalid" };
      out.prev_monthly_bill_usd = p;
    }
    return { ok: true, value: out };
  },
  async run(v) {
    const secondsPerDay = v.video_minutes_per_day * 60;
    const secondsPerVideo = r4(secondsPerDay / v.calls_per_day);
    const callsMonth = v.calls_per_day * v.days_per_month;
    const framesPerVideo = Math.round(secondsPerVideo * v.fps);
    const tokensPerVideo = framesPerVideo * v.tokens_per_frame;
    const tokensMonth = Math.round(secondsPerDay * v.fps * v.tokens_per_frame * v.days_per_month);
    const monthlyBill = r4((tokensMonth / 1e6) * v.usd_per_mtok);
    let suggestedFps = v.fps, savings = 0, share = 0, headline, action;
    if (monthlyBill < 1) {
      headline = `video_noise: $${monthlyBill}/mo video-input bill across ${callsMonth} calls (${r4(r4(monthlyBill / callsMonth) * 1000)} milli-USD per call)`;
      action = `under $1/mo the frame stream is not worth optimizing; revisit if watch minutes, fps or the per-frame token price grows`;
    } else if (v.fps > 0.5) {
      suggestedFps = r4(v.fps / 2);
      const billHalf = r4(monthlyBill / 2);
      savings = r4(monthlyBill - billHalf);
      share = 50;
      headline = `downsample_fps: $${monthlyBill}/mo video-input bill; halving sampling to ${suggestedFps} fps cuts it $${savings} (50%)`;
      action = `drop sampling to ${suggestedFps} fps (or cap clip length): the same watch volume bills $${billHalf}/mo, a $${r2(savings * 12)}/yr swing`;
    } else {
      savings = r4(monthlyBill * 0.3);
      share = 30;
      headline = `shorten_watch: sampling is already lean at ${v.fps} fps; the $${monthlyBill}/mo bill scales with the ${v.video_minutes_per_day} minutes watched`;
      action = `trim watch volume (archive old footage, cap clip length): a 30% cut of watched minutes saves about $${savings}/mo, a $${r2(savings * 12)}/yr swing`;
    }
    const result = {
      calls_month: callsMonth,
      seconds_per_video: secondsPerVideo,
      frames_per_video: framesPerVideo,
      tokens_per_video: tokensPerVideo,
      tokens_per_month: tokensMonth,
      monthly_bill_usd: monthlyBill,
      suggested_fps: suggestedFps,
      savings_usd: savings,
      savings_share_pct: share,
      per_call_usd: r4(monthlyBill / callsMonth),
      money_note: `${v.calls_per_day} videos/day x ${v.days_per_month} days = ${callsMonth} calls; ${secondsPerVideo} seconds per video sampled at ${v.fps} fps x ${v.tokens_per_frame} tokens = ${tokensPerVideo} tokens per call; ${tokensMonth} tokens/mo bills $${monthlyBill} at $${v.usd_per_mtok} per 1M input tokens`,
      headline,
      action,
    };
    if (v.prev_monthly_bill_usd !== undefined) {
      const delta = r4(monthlyBill - v.prev_monthly_bill_usd);
      const deltaAbs = Math.abs(delta);
      result.prev_monthly_bill_usd = v.prev_monthly_bill_usd;
      result.delta_usd = delta;
      result.delta_pct = v.prev_monthly_bill_usd > 0 ? r4((delta / v.prev_monthly_bill_usd) * 100) : 0;
      result.trend = deltaAbs < 0.01 ? "flat" : delta > 0 ? "worsening" : "improving";
    }
    return { ok: true, result };
  },
};
