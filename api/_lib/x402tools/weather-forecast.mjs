import { providerReader } from "./provider-retry.mjs";
// Weather Forecast: 7-day city forecast worldwide, keyless Open-Meteo (geocoding + daily).
// Charged only when a city resolved and the forecast returned.

const DAYS_MAX = 7;
const WMO = { 0: "clear sky", 1: "mainly clear", 2: "partly cloudy", 3: "overcast", 45: "fog", 48: "depositing rime fog", 51: "light drizzle", 53: "moderate drizzle", 55: "dense drizzle", 61: "light rain", 63: "moderate rain", 65: "heavy rain", 66: "freezing rain", 67: "heavy freezing rain", 71: "light snow", 73: "moderate snow", 75: "heavy snow", 77: "snow grains", 80: "light showers", 81: "moderate showers", 82: "violent showers", 85: "light snow showers", 86: "heavy snow showers", 95: "thunderstorm", 96: "thunderstorm with hail", 99: "heavy thunderstorm with hail" };

export const weatherForecastTool = {
  slug: "weather-forecast",
  path: "/api/x402/weather-forecast",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno Weather Forecast",
  tags: ["weather", "forecast", "7-day", "city", "worldwide", "travel", "agents"],
  description:
    "7-day weather forecast for any city worldwide: daily highs and lows, precipitation, wind and a plain-language condition per day, plus a notable-weather flag for agents (thunderstorm, snow, heavy rain, extreme heat or cold). Keyless upstream, charged only when the city resolves and a complete forecast is returned. $0.005 USDC on Base.",
  params: {
    city: { description: "City name, e.g. 'Kyiv', 'Lisbon', 'New York'" },
    days: { description: "1-7 forecast days, default 7" },
  },
  required: ["city"],
  exampleQuery: { city: "Lisbon" },
  outputSchema: {
    type: "object",
    properties: { city: { type: "string" }, days: { type: "array" }, notable: { type: ["string", "array", "null"] }, "lat": { "type": "number" }, "lon": { "type": "number" }, "source": { "type": "string" }, "note": { "type": "string" } },
    required: ["days"],
  },
  outputExample: {
      "city": "Lisbon, Lisbon District, Portugal",
      "lat": 38.72509,
      "lon": -9.1498,
      "notable": null,
      "days": [
        {
          "date": "2026-12-14",
          "high_c": 15.3,
          "low_c": 6.8,
          "precip_mm": 0,
          "wind_kmh": 6.7,
          "condition": "mainly clear"
        },
        {
          "date": "2026-12-15",
          "high_c": 15.2,
          "low_c": 8.3,
          "precip_mm": 0,
          "wind_kmh": 7.2,
          "condition": "partly cloudy"
        },
        {
          "date": "2026-12-16",
          "high_c": 15.8,
          "low_c": 9.5,
          "precip_mm": 7.2,
          "wind_kmh": 22.2,
          "condition": "light showers"
        },
        {
          "date": "2026-12-17",
          "high_c": 15,
          "low_c": 8.8,
          "precip_mm": 1.2,
          "wind_kmh": 19.1,
          "condition": "light rain"
        },
        {
          "date": "2026-12-18",
          "high_c": 16.7,
          "low_c": 11.9,
          "precip_mm": 2.1,
          "wind_kmh": 20,
          "condition": "light rain"
        },
        {
          "date": "2026-12-19",
          "high_c": 17.6,
          "low_c": 11.9,
          "precip_mm": 0,
          "wind_kmh": 27.1,
          "condition": "overcast"
        },
        {
          "date": "2026-12-20",
          "high_c": 14.3,
          "low_c": 11.3,
          "precip_mm": 0.6,
          "wind_kmh": 28.8,
          "condition": "overcast"
        }
      ],
      "source": "Open-Meteo",
      "note": "notable lists thunderstorms, heavy rain or snow, extreme heat or cold and strong wind if any appear in the window. Charged only when a complete forecast is returned."
    },
  validate(q) {
    const city = String(q.city ?? "").trim();
    if (city.length < 2 || city.length > 100) return { ok: false, error: "invalid_city", hint: "city name, 2-100 chars" };
    const days = Math.min(Math.max(parseInt(q.days, 10) || 7, 1), DAYS_MAX);
    return { ok: true, value: { city, days } };
  },
  async run(v, { fetch: fetchImpl } = {}) {
    const doFetch = fetchImpl || globalThis.fetch;
    const reader = providerReader(doFetch, { fallbackMs: 300 });
    const getJson = async (url, label) => {
      const out = await reader(url);
      if (out.ok) return out;
      return { ok: false, error: label + "_" + (out.kind === "http" ? out.status : "unreachable") };
    };

    if (!v || typeof v !== "object" || typeof v.days !== "number") {
      const c = this.validate(v && typeof v === "object" ? v : {});
      if (!c.ok) return { ok: false, status: 400, error: c.error, hint: c.hint, note: "no payment was taken" };
      v = c.value;
    }
    const { city, days } = v;
    const g = await getJson("https://geocoding-api.open-meteo.com/v1/search?name=" + encodeURIComponent(city) + "&count=1&language=en&format=json", "geocoding");
    if (!g.ok) return { ok: false, status: 502, error: g.error, note: "no payment was taken" };
    const gd = g.data;
    if (!gd || typeof gd !== "object" || Array.isArray(gd) || (gd.results != null && !Array.isArray(gd.results))) return { ok: false, status: 502, error: "geocoding_invalid", note: "no payment was taken" };
    const hit = (gd.results || [])[0];
    if (!hit) return { ok: false, status: 404, error: "city_not_found", note: "no payment was taken", hint: "try a simpler city name" };
    if (!Number.isFinite(hit.latitude) || !Number.isFinite(hit.longitude) || Math.abs(hit.latitude) > 90 || Math.abs(hit.longitude) > 180 || typeof hit.name !== "string" || !hit.name.trim()) return { ok: false, status: 502, error: "geocoding_invalid", note: "no payment was taken" };
    const f = await getJson("https://api.open-meteo.com/v1/forecast?latitude=" + hit.latitude + "&longitude=" + hit.longitude + "&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max,weather_code&forecast_days=" + days + "&timezone=auto", "openmeteo");
    if (!f.ok) return { ok: false, status: 502, error: f.error, note: "no payment was taken" };
    const fd = f.data;
    if (!fd || !fd.daily || !Array.isArray(fd.daily.time) || fd.daily.time.length === 0) return { ok: false, status: 502, error: "openmeteo_empty", note: "no payment was taken" };
    const daily = fd.daily;
    const fields = ["temperature_2m_max", "temperature_2m_min", "precipitation_sum", "wind_speed_10m_max", "weather_code"];
    const complete = daily.time.length === days
      && daily.time.every(t => typeof t === "string" && /^\d{4}-\d{2}-\d{2}$/.test(t) && Number.isFinite(Date.parse(t)))
      && new Set(daily.time).size === days
      && fields.every(k => Array.isArray(daily[k]) && daily[k].length === days && daily[k].every(x => typeof x === "number" && Number.isFinite(x)));
    if (!complete) return { ok: false, status: 502, error: "openmeteo_incomplete", note: "no payment was taken" };
    if (daily.temperature_2m_max.some((x, i) => x < daily.temperature_2m_min[i]) || daily.precipitation_sum.some(x => x < 0) || daily.wind_speed_10m_max.some(x => x < 0)) return { ok: false, status: 502, error: "openmeteo_incomplete", note: "no payment was taken" };
    const d = fd.daily || {};
    const rows = (d.time || []).map((t, i) => {
      const code = d.weather_code?.[i];
      return {
        date: t,
        high_c: d.temperature_2m_max?.[i],
        low_c: d.temperature_2m_min?.[i],
        precip_mm: d.precipitation_sum?.[i],
        wind_kmh: d.wind_speed_10m_max?.[i],
        condition: WMO[code] || `code ${code}`,
      };
    });
    const notable = [];
    for (const r of rows) {
      const c = r.condition || "";
      if (/thunderstorm/.test(c)) notable.push(`${r.date}: ${c}`);
      else if (/heavy (rain|snow|freezing|thunder)/.test(c)) notable.push(`${r.date}: ${c}`);
      else if ((r.precip_mm || 0) >= 20) notable.push(`${r.date}: heavy precipitation ${r.precip_mm} mm`);
      if ((r.high_c ?? 0) >= 38) notable.push(`${r.date}: extreme heat ${r.high_c}C`);
      if ((r.low_c ?? 99) <= -15) notable.push(`${r.date}: extreme cold ${r.low_c}C`);
      if ((r.wind_kmh || 0) >= 75) notable.push(`${r.date}: strong wind ${r.wind_kmh} km/h`);
    }
    return {
      ok: true,
      result: {
        city: [hit.name, hit.admin1, hit.country].filter(Boolean).join(", "),
        lat: hit.latitude, lon: hit.longitude,
        notable: notable.length ? notable : null,
        days: rows,
        source: "Open-Meteo",
        note: "notable lists thunderstorms, heavy rain or snow, extreme heat or cold and strong wind if any appear in the window. Charged only when a complete forecast is returned.",
      },
    };
  },
};
