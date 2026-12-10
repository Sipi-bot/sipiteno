// x402-duration: convert durations between ISO 8601, seconds and human text.
// Agents juggle timeouts, SLAs, video lengths and retry backoffs written
// three different ways: "PT1H30M", "5400", "1h 30m". Send input= and the
// tool normalizes to all three: iso (PT1H30M), seconds (5400) and human
// ("1h 30m", biggest unit first, zero units dropped, max unit years).
// Accepts ISO 8601 (P..Y..M..W..D T..H..M..S, fractional seconds ok),
// a bare number (seconds) or a loose string ("90m", "1h30m", "2d 4h",
// "45s 500ms"). Deterministic, no external calls. Charged $0.002 USDC
// on Base. Preview at /api/x402/x402-duration-preview.

const UNITS = [ ["y", 31557600], ["mo", 2592000], ["w", 604800], ["d", 86400], ["h", 3600], ["min", 60], ["s", 1] ];

export const durationTool = {
  slug: "x402-duration",
  path: "/api/x402/x402-duration",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Duration",
  tags: ["time", "dev", "numbers"],
  description:
    "Convert durations between ISO 8601, seconds and human text. Send input= in any of the three: ISO 8601 (PT1H30M, P2DT4H, fractional seconds ok), a bare number of seconds, or a loose string (\"90m\", \"1h30m\", \"2d 4h\", \"45s 500ms\"). Returns all three: iso, seconds and human (\"1h 30m\", biggest unit first, zero units dropped, months and years approximated). For timeouts, SLAs, backoffs and video lengths. Deterministic, no external calls. Charged immediately. $0.002 USDC on Base. Preview at /api/x402/x402-duration-preview.",
  params: {
    input: { description: "Duration in ISO 8601, seconds, or loose text", example: "PT1H30M" },
  },
  required: ["input"],
  exampleQuery: { input: "PT1H30M" },
  outputSchema: {
    type: "object",
    properties: { iso: { type: "string" }, seconds: { type: "number" }, human: { type: "string" } },
    required: ["iso", "seconds", "human"],
  },
  outputExample: { iso: "PT1H30M", seconds: 5400, human: "1h 30m" },
  validate(q) {
    const input = String(q?.input ?? "").trim();
    if (!input) return { ok: false, error: "missing_input", hint: "PT1H30M | 5400 | 1h 30m" };
    if (input.length > 100) return { ok: false, error: "too_long" };
    return { ok: true, value: { input } };
  },
  async run(v) {
    const src = v.input;
    let total = null;
    if (/^[\d.]+$/.test(src)) {
      total = parseFloat(src);
    } else if (/^p/i.test(src) && /t|\d[ymwdhs]/i.test(src.slice(1))) {
      const m = src.match(/^p(?:(\d+(?:\.\d+)?)y)?(?:(\d+(?:\.\d+)?)mo)?(?:(\d+(?:\.\d+)?)w)?(?:(\d+(?:\.\d+)?)d)?(?:t(?:(\d+(?:\.\d+)?)h)?(?:(\d+(?:\.\d+)?)m)?(?:(\d+(?:\.\d+)?)s)?)?$/i);
      if (!m) return { ok: false, error: "invalid_iso", hint: "PT1H30M" };
      const [y, mo, w, d, h, mi, s] = m.slice(1).map((x) => parseFloat(x || 0));
      total = y * 31557600 + mo * 2592000 + w * 604800 + d * 86400 + h * 3600 + mi * 60 + s;
    } else {
      const re = /(\d+(?:\.\d+)?)\s*(y|years?|mo(nths?)?|w|weeks?|d|days?|h|hrs?|hours?|m|mins?|minutes?|s|secs?|seconds?|ms|milliseconds?)\b/gi;
      let match, sum = 0, found = false;
      while ((match = re.exec(src)) !== null) {
        found = true;
        const num = parseFloat(match[1]);
        const u = match[2].toLowerCase();
        const mult = u.startsWith("y") ? 31557600 : u.startsWith("mo") || u.startsWith("month") ? 2592000 : u.startsWith("w") ? 604800 : u.startsWith("d") ? 86400 : u.startsWith("h") ? 3600 : u.startsWith("m") && u !== "ms" ? (u.startsWith("min") ? 60 : 60) : u === "ms" ? 0.001 : 1;
        sum += num * mult;
      }
      if (!found) return { ok: false, error: "unparsable", hint: "PT1H30M | 5400 | 1h 30m" };
      total = sum;
    }
    total = Math.round(total * 1000) / 1000;
    let rem = total;
    const parts = [];
    for (const [name, size] of UNITS) {
      const n = Math.floor(rem / size);
      if (n > 0) { parts.push(n + (name === "min" ? "m" : name === "s" ? "s" : name)); rem -= n * size; }
    }
    const ms = Math.round((rem % 1) * 1000);
    if (ms > 0) parts.push(ms + "ms");
    const human = parts.join(" ") || "0s";
    let iso = "P";
    const y = Math.floor(total / 31557600);
    if (y) iso += y + "Y";
    const mo = Math.floor((total % 31557600) / 2592000);
    if (mo) iso += mo + "M";
    const d = Math.floor((total % 2592000) / 86400);
    if (d) iso += d + "D";
    let time = total % 86400;
    const h = Math.floor(time / 3600);
    const mi = Math.floor((time % 3600) / 60);
    const s = Math.round((time % 60) * 1000) / 1000;
    const tPart = (h ? h + "H" : "") + (mi ? mi + "M" : "") + (s ? s + "S" : "");
    if (tPart) iso += "T" + tPart;
    return { ok: true, result: { iso: iso === "P" ? "PT0S" : iso, seconds: total, human } };
  },
};
