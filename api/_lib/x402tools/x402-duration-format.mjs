// x402-duration-format: seconds in, human duration out.
// Agents format durations everywhere: SLA reports, job logs, countdowns,
// "expires in" strings. Raw seconds are unreadable; every tool rolls its
// own formatter and they all disagree. Send seconds (or milliseconds, or an
// ISO-8601 duration) and I return a consistent breakdown: human string
// ("2h 15m 30s"), ISO-8601 ("PT2H15M30S"), spoken form ("2 hours, 15
// minutes"), and total components. Reverse mode too: a human or ISO string
// back to seconds. Deterministic, no external calls. Charged $0.002 USDC on
// Base. Preview at /api/x402/x402-duration-format-preview.

export const durationTool = {
  slug: "x402-duration-format",
  path: "/api/x402/x402-duration-format",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Duration Format",
  tags: ["time", "formatting", "text", "dev"],
  description:
    "Format durations consistently. Send seconds (or ms=true for milliseconds, or value as ISO-8601 like PT2H15M30S) and get a human string (2h 15m 30s), ISO-8601 (PT2H15M30S), spoken form (2 hours, 15 minutes) and components. mode=parse goes the reverse way: a human or ISO duration string back to seconds. Deterministic, no external calls. Charged immediately. $0.002 USDC on Base. Preview at /api/x402/x402-duration-format-preview.",
  params: {
    value: { description: "Seconds (number), or a duration string like 2h 15m / PT2H15M30S", example: "8130" },
    ms: { description: "true if value is milliseconds", example: "false" },
    mode: { description: "format (default) or parse", example: "format" },
  },
  required: ["value"],
  exampleQuery: { value: "8130" },
  outputSchema: {
    type: "object",
    properties: { human: { type: "string" }, iso: { type: "string" }, "spoken": { "type": "string" }, "components": { "type": "object" }, "total_seconds": { "type": "number" }, "warnings": { "type": "array" } },
    required: ["human", "iso"],
  },
  outputExample: {
      "human": "2h 15m 30s",
      "iso": "PT2H15M30S",
      "spoken": "2 hours, 15 minutes, 30 seconds",
      "components": {
        "d": 0,
        "h": 2,
        "m": 15,
        "s": 30
      },
      "total_seconds": 8130,
      "warnings": []
    },
  validate(q) {
    const value = String(q?.value || "").trim();
    const ms = String(q?.ms || "false").toLowerCase() === "true";
    const mode = String(q?.mode || "format").toLowerCase();
    if (!value) return { ok: false, error: "missing_value" };
    if (value.length > 200) return { ok: false, error: "too_long" };
    if (!["format", "parse"].includes(mode)) return { ok: false, error: "invalid_mode", hint: "format or parse" };
    return { ok: true, value: { value, ms, mode } };
  },
  async run(v) {
    const warnings = [];
    const UNITS = [["d", 86400], ["h", 3600], ["m", 60], ["s", 1]];
    let seconds = null;
    if (v.mode === "parse" || isNaN(Number(v.value))) {
      const s = v.value.trim();
      const iso = s.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?)?$/i);
      if (iso) {
        seconds = (Number(iso[1] || 0)) * 86400 + (Number(iso[2] || 0)) * 3600 + (Number(iso[3] || 0)) * 60 + (Number(iso[4] || 0));
      } else {
        const human = s.match(/^(?:(\d+(?:\.\d+)?)\s*(?:days?|d))?\s*(?:(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h))?\s*(?:(\d+(?:\.\d+)?)\s*(?:minutes?|mins?|m))?\s*(?:(\d+(?:\.\d+)?)\s*(?:seconds?|secs?|s))?$/i);
        if (human && (human[1] || human[2] || human[3] || human[4])) {
          seconds = (Number(human[1] || 0)) * 86400 + (Number(human[2] || 0)) * 3600 + (Number(human[3] || 0)) * 60 + (Number(human[4] || 0));
        }
      }
      if (seconds === null) return { ok: true, result: { error: "unparseable", hint: "use seconds, 2h 15m style, or ISO-8601 (PT2H15M30S)", warnings: ["could not parse duration string"] } };
    } else {
      seconds = Number(v.value) * (v.ms ? 0.001 : 1);
    }
    if (seconds < 0) { seconds = -seconds; warnings.push("negative duration made positive"); }
    const neg = Number(v.value) < 0 && v.mode !== "parse" ? "-" : "";
    let rest = seconds;
    const comps = {};
    for (const [name, mult] of UNITS) { comps[name] = Math.floor(rest / mult); rest -= comps[name] * mult; }
    const parts = UNITS.map(([name]) => comps[name]).filter((n, i) => n > 0 || partsOf(comps, i));
    function partsOf(c, idx) { return UNITS.slice(0, idx).some(([n]) => c[n] > 0) && idx < UNITS.length - 1; }
    const human = parts.length ? neg + UNITS.map(([name], i) => (comps[name] > 0 ? comps[name] + name : "")).filter(Boolean).join(" ") : "0s";
    const isoParts = [comps.d && comps.d + "D", (comps.h || comps.m || comps.s) && "T", comps.h && comps.h + "H", comps.m && comps.m + "M", comps.s && comps.s + "S"].filter(Boolean);
    const iso = neg + "P" + (isoParts.join("") || "T0S");
    const spoken = UNITS.map(([name], i) => { const full = { d: "day", h: "hour", m: "minute", s: "second" }[name]; return comps[name] > 0 ? comps[name] + " " + full + (comps[name] === 1 ? "" : "s") : ""; }).filter(Boolean).join(", ") || "0 seconds";
    return { ok: true, result: { human, iso, spoken, components: comps, total_seconds: Number(seconds.toFixed(3)), warnings } };
  },
};
