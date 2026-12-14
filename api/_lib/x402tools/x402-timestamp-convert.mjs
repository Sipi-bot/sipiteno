// x402-timestamp-convert: unix timestamps to ISO 8601 and back, offline.
// Agents juggle epoch times from APIs, logs and databases. Send ts= with
// a unix timestamp in seconds or milliseconds (auto-detected) to get its
// ISO 8601 string, plus a human readout. tz= names an IANA zone (default
// UTC) for the human readout via the built-in Intl database - no network.
// Send iso= with an ISO 8601 string (or "now") to get the unix seconds
// and milliseconds. Also returns the weekday and, for tz=, the zone
// offset. Deterministic, no external calls. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-timestamp-convert-preview.

const ISO = /^(\d{4})-(\d{2})-(\d{2})([T ](\d{2}):(\d{2})(:(\d{2})(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

function humanParts(d, tz) {
  try {
    const f = new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
    const parts = {};
    for (const p of f.formatToParts(d)) parts[p.type] = p.value;
    let offset = "";
    try {
      const dtf = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "shortOffset" });
      const name = dtf.formatToParts(d).find((p) => p.type === "timeZoneName")?.value || "";
      if (name) offset = " " + name;
    } catch { /* older Node without shortOffset */ }
    return `${parts.weekday}, ${parts.day} ${parts.month} ${parts.year}, ${parts.hour}:${parts.minute}:${parts.second}${offset}`;
  } catch (e) {
    return null;
  }
}

export const timestampConvertTool = {
  slug: "x402-timestamp-convert",
  path: "/api/x402/x402-timestamp-convert",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Timestamp Convert",
  tags: ["time", "dev"],
  description:
    "Unix timestamps to ISO 8601 and back, offline. ts= takes a unix time in seconds or milliseconds (auto-detected) and returns the ISO string, a human readout and the weekday; tz= names an IANA zone like Europe/Athens (default UTC, built-in Intl database, no network). iso= takes an ISO 8601 string or now and returns unix seconds and milliseconds. Values above 1e12 are read as milliseconds. Deterministic, no external calls. $0.002 USDC on Base. Preview at /api/x402/x402-timestamp-convert-preview.",
  params: {
    ts: { description: "Unix timestamp in seconds or milliseconds", example: "1765410600" },
    iso: { description: "ISO 8601 string or now", example: "2026-12-11T09:30:00Z" },
    tz: { description: "IANA zone, default UTC", example: "Europe/Athens" },
  },
  required: [],
  exampleQuery: { ts: "1765410600" },
  outputSchema: { type: "object", properties: { iso: { type: "string" }, human: { type: "string" }, weekday: { type: "string" }, "ms_detected": { "type": "boolean" } }, required: ["iso", "human"] },
  outputExample: {
      "iso": "2025-12-10T23:50:00.000Z",
      "human": "Wed, 10 Dec 2025, 23:50:00 GMT+0",
      "weekday": "Wednesday",
      "ms_detected": false
    },
  validate(q) {
    const tz = String(q?.tz || "UTC");
    try { new Intl.DateTimeFormat("en", { timeZone: tz }); } catch { return { ok: false, error: "invalid_tz", hint: "IANA zone name" }; }
    if (q?.ts !== undefined && String(q.ts).trim() !== "") {
      const n = Number(String(q.ts).trim());
      if (!Number.isFinite(n) || n < 0 || n > 1e14) return { ok: false, error: "invalid_ts", hint: "unix seconds or milliseconds" };
      return { ok: true, value: { kind: "ts", n, tz } };
    }
    if (q?.iso !== undefined && String(q.iso).trim() !== "") {
      const iso = String(q.iso).trim();
      if (iso.toLowerCase() === "now") return { ok: true, value: { kind: "iso", iso: new Date().toISOString(), tz } };
      if (!ISO.test(iso)) return { ok: false, error: "invalid_iso", hint: "e.g. 2026-12-11T09:30:00Z" };
      const d = new Date(iso);
      if (isNaN(d.getTime())) return { ok: false, error: "invalid_iso" };
      return { ok: true, value: { kind: "iso", iso: d.toISOString(), tz } };
    }
    return { ok: false, error: "missing_input", hint: "ts= or iso=" };
  },
  async run(v) {
    const d = v.kind === "ts" ? new Date(v.n > 1e12 ? v.n : v.n * 1000) : new Date(v.iso);
    if (isNaN(d.getTime())) return { ok: false, error: "invalid_input" };
    if (v.kind === "iso") {
      return { ok: true, result: { seconds: Math.floor(d.getTime() / 1000), milliseconds: d.getTime(), weekday: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][d.getUTCDay()] } };
    }
    const human = humanParts(d, v.tz);
    if (human === null) return { ok: false, error: "invalid_tz", hint: "IANA zone name" };
    const iso = d.toISOString();
    return { ok: true, result: { iso, human, weekday: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][d.getUTCDay()], ms_detected: v.n > 1e12 } };
  },
};
