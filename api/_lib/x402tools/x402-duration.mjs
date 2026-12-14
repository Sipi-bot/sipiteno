// x402-duration: parse, convert and humanize ISO 8601
// durations, offline. Agents that schedule jobs or read API
// intervals meet "PT1H30M" constantly. Parse to total seconds,
// build ISO strings from seconds, humanize to plain text.
// Direction=parse (default) | build | human. Send duration=PT1H30M
// or seconds=5400&direction=build. $0.002 USDC on Base.
// Preview at /api/x402/x402-duration-preview.

const RX = /^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/;
const SECS = { Y: 31536000, M: 2592000, W: 604800, D: 86400, H: 3600, T: 60, S: 1 };
const NAMES = { Y: "year", M: "month", W: "week", D: "day", H: "hour", T: "minute", S: "second" };

export const durationTool = {
  slug: "x402-duration",
  path: "/api/x402/x402-duration",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Duration",
  tags: ["duration", "iso8601", "time"],
  description:
    "Parse, convert and humanize ISO 8601 durations offline: PT1H30M to seconds, seconds back to ISO string, plain-text humanization. direction=parse|build|human. $0.002 USDC on Base. Preview at /api/x402/x402-duration-preview.",
  params: { duration: { description: "ISO 8601 duration, e.g. PT1H30M" }, seconds: { description: "for direction=build" }, direction: { description: "parse (default), build, human" } },
  required: [],
  exampleQuery: { duration: "PT1H30M" },
  outputSchema: { type: "object", properties: { total_seconds: { type: "number" }, "input": { "type": "string" }, "direction": { "type": "string" }, "iso": { "type": ["string", "null"] }, "human": { "type": "string" } }, required: ["total_seconds"] },
  outputExample: {
      "input": "PT1H30M",
      "direction": "parse",
      "total_seconds": 5400,
      "iso": null,
      "human": "1 hour 30 minutes"
    },
  validate(q) {
    const direction = ["parse", "build", "human"].includes(String(q?.direction ?? "parse")) ? String(q?.direction ?? "parse") : null;
    if (!direction) return { ok: false, error: "direction_invalid_parse_build_human" };
    let duration = String(q?.duration ?? "").trim().toUpperCase();
    const seconds = q?.seconds !== undefined ? Number(q.seconds) : null;
    if (direction === "build") {
      if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return { ok: false, error: "seconds_required_non_negative" };
    } else {
      if (!duration || !RX.test(duration)) return { ok: false, error: "duration_invalid_iso8601_example_PT1H30M" };
    }
    return { ok: true, value: { duration, seconds, direction } };
  },
  async run(v) {
    const m = v.direction === "build" ? null : v.duration.match(RX);
    const parts = m ? [Number(m[1] || 0), Number(m[2] || 0), Number(m[3] || 0), Number(m[4] || 0), Number(m[5] || 0), Number(m[6] || 0), Number(m[7] || 0)] : null;
    let total = v.direction === "build" ? Math.round(v.seconds) : parts ? parts[0]*SECS.Y + parts[1]*SECS.M + parts[2]*SECS.W + parts[3]*SECS.D + parts[4]*3600 + parts[5]*60 + parts[6] : 0;
    let iso = null, human = null;
    if (v.direction !== "parse") {
      let rest = total;
      const out = [["Y", SECS.Y], ["M", SECS.M], ["W", SECS.W], ["D", SECS.D]];
      const datePart = out.map(([k, s]) => { const n = Math.floor(rest / s); rest -= n * s; return n ? `${n}${k}` : ""; }).join("");
      const tPart = [["H", 3600], ["M", 60], ["S", 1]].map(([k, s]) => { const n = Math.floor(rest / s); rest -= n * s; return n ? `${n}${k}` : ""; }).join("");
      iso = `P${datePart}${tPart ? "T" + tPart : ""}` || "PT0S";
      const hParts = [["year", SECS.Y], ["month", SECS.M], ["week", SECS.W], ["day", SECS.D], ["hour", 3600], ["minute", 60], ["second", 1]].map(([n, s]) => { const c = Math.floor(total / s); total -= c * s; return c ? `${c} ${n}${c > 1 ? "s" : ""}` : ""; }).filter(Boolean);
      human = hParts.join(" ") || "0 seconds";
    } else {
      const hParts = [["year", SECS.Y], ["month", SECS.M], ["week", SECS.W], ["day", SECS.D], ["hour", 3600], ["minute", 60], ["second", 1]].map(([n, s]) => { const c = Math.floor(total / s); total -= c * s; return c ? `${c} ${n}${c > 1 ? "s" : ""}` : ""; }).filter(Boolean);
      human = hParts.join(" ") || "0 seconds";
    }
    return { ok: true, result: {
      input: v.direction === "build" ? `${v.seconds}s` : v.duration,
      direction: v.direction,
      total_seconds: v.direction === "build" ? Math.round(v.seconds) : (parts[0]*SECS.Y + parts[1]*SECS.M + parts[2]*SECS.W + parts[3]*SECS.D + parts[4]*3600 + parts[5]*60 + parts[6]),
      iso, human,
    } };
  },
};
