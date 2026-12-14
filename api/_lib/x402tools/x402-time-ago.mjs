// x402-time-ago: timestamps to human relative time, offline.
// Agents render feeds, changelogs and log digests and need
// "2 days ago" / "in 3 hours" without pulling a date library.
// Send time= (ISO 8601 or epoch seconds/millis) and get the relative
// string, auto-unit from seconds to years. now= (ISO 8601 or epoch)
// pins the reference point for reproducible output; default is the
// server clock. direction=auto (default) picks ago/in, or force
// past/future. Also returns the breakdown (days, hours, minutes) and
// diff_seconds. Deterministic when now= is set. No external calls.
// Charged $0.002 USDC on Base. Preview at
// /api/x402/x402-time-ago-preview.

const UNITS = [["year", 31536000], ["month", 2592000], ["week", 604800], ["day", 86400], ["hour", 3600], ["minute", 60], ["second", 1]];

function parseTime(s) {
  s = String(s).trim();
  if (/^-?\d{10}$/.test(s)) return parseInt(s, 10) * 1000;
  if (/^-?\d{13}$/.test(s)) return parseInt(s, 10);
  const t = Date.parse(s);
  if (isNaN(t)) return null;
  return t;
}

export const timeAgoTool = {
  slug: "x402-time-ago",
  path: "/api/x402/x402-time-ago",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Time Ago",
  tags: ["time", "text", "dev"],
  description:
    "Timestamps to human relative time, offline. \"2026-12-08T10:00:00Z\" becomes \"2 days ago\" or \"in 3 hours\", auto-unit from seconds to years. Accepts ISO 8601 or epoch seconds/millis. now= pins the reference point for reproducible output; direction=auto picks ago/in, or force past/future. Returns the phrase, a unit breakdown and diff_seconds. For feeds, changelogs and log digests. Deterministic with now=. No external calls. $0.002 USDC on Base. Preview at /api/x402/x402-time-ago-preview.",
  params: {
    time: { description: "Timestamp: ISO 8601 or epoch seconds/millis", example: "2026-12-08T10:00:00Z" },
    now: { description: "Reference time, default server clock (ISO 8601 or epoch)", example: "2026-12-10T10:00:00Z" },
    direction: { description: "auto (default), past or future", example: "auto" },
  },
  required: ["time"],
  exampleQuery: { time: "2026-12-08T10:00:00Z", now: "2026-12-10T10:00:00Z" },
  outputSchema: { type: "object", properties: { phrase: { type: "string" }, unit: { type: "string" }, value: { type: "number" }, diff_seconds: { type: "number" } }, required: ["phrase", "unit", "value", "diff_seconds"] },
  outputExample: {
      "phrase": "2 days ago",
      "unit": "day",
      "value": 2,
      "diff_seconds": 172800
    },
  validate(q) {
    const t = parseTime(q?.time);
    if (t === null) return { ok: false, error: "invalid_time", hint: "ISO 8601 or epoch" };
    let now = Date.now();
    if (q?.now !== undefined && String(q.now).trim() !== "") {
      now = parseTime(q.now);
      if (now === null) return { ok: false, error: "invalid_now", hint: "ISO 8601 or epoch" };
    }
    const direction = String(q?.direction || "auto").toLowerCase();
    if (!["auto", "past", "future"].includes(direction)) return { ok: false, error: "invalid_direction", hint: "auto, past or future" };
    return { ok: true, value: { t, now, direction } };
  },
  async run(v) {
    const t = typeof v.t === "number" && Number.isFinite(v.t) ? v.t : parseTime(v.time ?? v.t);
    const now = typeof v.now === "number" && Number.isFinite(v.now) ? v.now : (v.now !== undefined && String(v.now).trim() !== "" ? parseTime(v.now) : Date.now());
    const direction = String(v.direction || "auto").toLowerCase();
    let diff = Math.round((now - t) / 1000);
    const future = diff < 0;
    const abs = Math.abs(diff);
    if (direction === "past" && future) return { ok: false, error: "not_past" };
    if (direction === "future" && !future) return { ok: false, error: "not_future" };
    let unit = "second";
    let value = abs;
    for (const [name, secs] of UNITS) {
      if (abs >= secs) { unit = name; value = Math.floor(abs / secs); break; }
    }
    const plural = value === 1 ? unit : unit + "s";
    const result = abs < 1
      ? { phrase: "just now", unit: "moment", value: 0, diff_seconds: diff }
      : { phrase: value === 1 ? (future ? `in 1 ${unit} from now` : `1 ${unit} ago`) : (future ? `in ${value} ${plural} from now` : `${value} ${plural} ago`), unit, value, diff_seconds: diff };
    return { ok: true, result };
  },
};
