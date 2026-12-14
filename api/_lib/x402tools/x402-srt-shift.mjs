// x402-srt-shift: shift SRT subtitle timestamps forward or
// backward to fix desynced subs, offline. Anyone pairing
// subtitles with a different video cut needs a time offset.
// Send srt= the SRT text and offset= a signed number of
// seconds (positive delays subs, negative pulls them earlier;
// fractions like 1.5 work). Timestamps are clamped at zero.
// Returns the full shifted SRT. Deterministic, no network.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-srt-shift-preview.

export const srtShiftTool = {
  slug: "x402-srt-shift",
  path: "/api/x402/x402-srt-shift",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 SRT Shift",
  tags: ["text", "media"],
  description:
    "Shift SRT subtitle timestamps forward or backward to fix desynced subs, offline. Anyone pairing subtitles with a different video cut needs a time offset. Send srt= the SRT text and offset= a signed number of seconds (positive delays subs, negative pulls them earlier; fractions work). Timestamps are clamped at zero. Returns the full shifted SRT. Deterministic, no network. $0.002 USDC on Base. Preview at /api/x402/x402-srt-shift-preview.",
  params: {
    srt: { description: "SRT subtitle text", example: "1\n00:00:01,000 --> 00:00:03,000\nHi" },
    offset: { description: "Seconds to shift, signed", example: "1.5" },
  },
  required: ["srt", "offset"],
  exampleQuery: { srt: "1\n00:00:01,000 --> 00:00:03,000\nHi", offset: "1.5" },
  outputSchema: { type: "object", properties: { srt: { type: "string" }, "shifted_ms": { "type": "number" } }, required: ["srt"] },
  outputExample: {
      "srt": "1\n00:00:02,500 --> 00:00:04,500\nHi",
      "shifted_ms": 1500
    },
  validate(q) {
    const srt = String(q?.srt ?? "");
    if (!srt.trim()) return { ok: false, error: "missing_srt" };
    if (!/-->/.test(srt)) return { ok: false, error: "not_srt" };
    if (srt.length > 200000) return { ok: false, error: "too_long" };
    const offset = Number(q?.offset);
    if (!Number.isFinite(offset)) return { ok: false, error: "bad_offset" };
    return { ok: true, value: { srt, offset } };
  },
  async run(v) {
    const fmt = (ms) => {
      ms = Math.max(0, Math.round(ms));
      const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), s = Math.floor((ms % 60000) / 1000), x = ms % 1000;
      return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(x).padStart(3, "0")}`;
    };
    const shiftMs = Math.round(v.offset * 1000);
    const lines = v.srt.replace(/\r/g, "").split("\n");
    const re = /(\d{2}):(\d{2}):(\d{2}),(\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2}),(\d{3})/;
    const out = lines.map((line) => {
      const m = re.exec(line);
      if (!m) return line;
      const start = (+m[1]) * 3600000 + (+m[2]) * 60000 + (+m[3]) * 1000 + (+m[4]) + shiftMs;
      const end = (+m[5]) * 3600000 + (+m[6]) * 60000 + (+m[7]) * 1000 + (+m[8]) + shiftMs;
      return `${fmt(start)} --> ${fmt(end)}`;
    });
    return { ok: true, result: { srt: out.join("\n"), shifted_ms: shiftMs } };
  },
};
