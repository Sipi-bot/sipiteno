// x402-extract-times: pull clock times out of text, offline.
// Meeting notes, logs and transcripts mention times in every
// shape: 14:05, 2:30pm, 9 AM. Send text= to get each time found
// normalized to 24-hour HH:MM, deduplicated, with the first-seen
// position and the raw form as written. tz= can shift every hit
// by a whole number of hours for a quick local check (e.g. tz=-2
// shows the list as if two hours earlier); plain matches stay
// unlabelled beyond the shift. No date logic, no network.
// Deterministic. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-times-preview.

export const extractTimesTool = {
  slug: "x402-extract-times",
  path: "/api/x402/x402-extract-times",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Times",
  tags: ["text", "dev"],
  description:
    "Pull clock times out of text, offline. Meeting notes, logs and transcripts mention times in every shape: 14:05, 2:30pm, 9 AM. text= returns each hit normalized to 24-hour HH:MM, deduplicated, with first-seen position and the raw form as written. tz= shifts every hit by whole hours for a quick local view (tz=-2 shows the list two hours earlier); the summary carries count and span. No date logic, no network. Deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-times-preview.",
  params: {
    text: { description: "Text to scan", example: "standup 14:05, sync 2:30pm, deploy 9 AM" },
    tz: { description: "Shift all times by N hours", example: "-2" },
  },
  required: [],
  exampleQuery: { text: "standup 14:05, sync 2:30pm, deploy 9 AM" },
  outputSchema: { type: "object", properties: { times: { type: "array" }, count: { type: "number" }, "span": { "type": "object" } }, required: ["times", "count"] },
  outputExample: {
      "times": [
        {
          "hhmm": "14:05",
          "raw": "14:05",
          "first_at": 8
        },
        {
          "hhmm": "14:30",
          "raw": "2:30pm",
          "first_at": 20
        },
        {
          "hhmm": "09:00",
          "raw": "9 AM",
          "first_at": 35
        }
      ],
      "count": 3,
      "span": {
        "from": "09:00",
        "to": "14:30"
      }
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 1000000) return { ok: false, error: "too_long" };
    let tz = 0;
    if (q?.tz !== undefined && String(q.tz).trim() !== "") {
      tz = Number(String(q.tz).trim());
      if (!Number.isFinite(tz) || !Number.isInteger(tz) || Math.abs(tz) > 24) return { ok: false, error: "invalid_tz", hint: "integer hours, -24..24" };
    }
    return { ok: true, value: { text, tz } };
  },
  async run(v) {
    const seen = new Map();
    const re = /\b(?:\d{1,2}:\d{2}(?:\s?(?:am|pm))?|\d{1,2}\s?(?:am|pm))\b/gi;
    for (const m of v.text.matchAll(re)) {
      const raw = m[0];
      if (seen.has(raw)) continue;
      let hhmm;
      const p24 = raw.match(/^(\d{1,2}):(\d{2})$/);
      const p12c = raw.match(/^(\d{1,2}):(\d{2})\s?(am|pm)$/i);
      const p12s = raw.match(/^(\d{1,2})\s?(am|pm)$/i);
      if (p24) {
        const h = Number(p24[1]);
        const mm = Number(p24[2]);
        if (h > 23 || mm > 59) continue;
        hhmm = String(h).padStart(2, "0") + ":" + String(mm).padStart(2, "0");
      } else if (p12c || p12s) {
        const mt = p12c || p12s;
        let h = Number(mt[1]);
        const mm = p12c ? mt[2] : "00";
        if (h < 1 || h > 12) continue;
        const suffix = mt[mt.length - 1].toLowerCase();
        if (suffix === "pm" && h !== 12) h += 12;
        if (suffix === "am" && h === 12) h = 0;
        hhmm = String(h).padStart(2, "0") + ":" + mm;
      } else continue;
      if (v.tz !== 0) {
        let t = Number(hhmm.slice(0, 2)) + v.tz;
        t = ((t % 24) + 24) % 24;
        hhmm = String(t).padStart(2, "0") + ":" + hhmm.slice(3);
      }
      seen.set(raw, { hhmm, raw, first_at: m.index });
    }
    const times = [...seen.values()];
    const sorted = times.map((x) => x.hhmm).sort();
    return { ok: true, result: {
      times,
      count: times.length,
      span: sorted.length > 1 ? { from: sorted[0], to: sorted[sorted.length - 1] } : null,
    } };
  },
};
