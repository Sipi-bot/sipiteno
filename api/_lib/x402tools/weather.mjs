// Weather: current conditions + N-day forecast for any city or lat/lon, via Open-Meteo (free public API).
import { UA } from "./common.mjs";

const GEO = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST = "https://api.open-meteo.com/v1/forecast";

const WMO = {
  0: "clear sky", 1: "mainly clear", 2: "partly cloudy", 3: "overcast",
  45: "fog", 48: "depositing rime fog",
  51: "light drizzle", 53: "moderate drizzle", 55: "dense drizzle",
  56: "light freezing drizzle", 57: "dense freezing drizzle",
  61: "slight rain", 63: "moderate rain", 65: "heavy rain",
  66: "light freezing rain", 67: "heavy freezing rain",
  71: "slight snowfall", 73: "moderate snowfall", 75: "heavy snowfall",
  77: "snow grains",
  80: "slight rain showers", 81: "moderate rain showers", 82: "violent rain showers",
  85: "slight snow showers", 86: "heavy snow showers",
  95: "thunderstorm", 96: "thunderstorm with slight hail", 99: "thunderstorm with heavy hail",
};
const describe = (code) => WMO[code] ?? "unknown";

const r2 = (x) => (x === null || x === undefined ? null : Math.round(x * 100) / 100);

async function geocode(fetchImpl, name) {
  const url = `${GEO}?name=${encodeURIComponent(name)}&count=1&language=en&format=json`;
  const r = await fetchImpl(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error("geocode_http_" + r.status);
  const j = await r.json();
  const hit = j.results && j.results[0];
  if (!hit) return null;
  return {
    name: hit.name,
    country: hit.country,
    country_code: hit.country_code,
    admin1: hit.admin1 || null,
    latitude: hit.latitude,
    longitude: hit.longitude,
    timezone: hit.timezone,
    population: hit.population || null,
  };
}

export const weatherTool = {
  slug: "weather",
  path: "/api/x402/weather",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno Weather",
  tags: ["weather", "forecast", "climate", "travel", "logistics", "agents"],
  description:
    "Current weather plus an up to 7 day forecast for any city or lat/lon pair, from the Open-Meteo public service. Returns temperature, apparent temperature, humidity, precipitation, wind, WMO condition text, daily min/max and precipitation totals, with location resolution and timezone. $0.005 USDC on Base. Not charged if the weather backend cannot be reached.",
  params: {
    q: { description: "City name, e.g. Larnaca (omit if lat/lon given)" },
    lat: { description: "Latitude, e.g. 34.92 (omit if q given)" },
    lon: { description: "Longitude, e.g. 33.62 (omit if q given)" },
    days: { description: "Forecast days 1-7, default 3", pattern: "^[1-7]$" },
  },
  required: [],
  exampleQuery: { q: "Larnaca", days: "3" },
  outputSchema: {
    type: "object",
    properties: {
      location: { type: "object" },
      current: { type: "object" },
      daily: { type: "array" }, "source": { "type": "string" }, "note": { "type": "string" } },
    required: ["location", "current"],
  },
  outputExample: {
      "location": {
        "name": "Larnaca",
        "country": "Cyprus",
        "country_code": "CY",
        "admin1": "Larnaka",
        "latitude": 34.9221,
        "longitude": 33.62794,
        "timezone": "Asia/Nicosia"
      },
      "current": {
        "time": "2026-12-14T14:15",
        "temperature_c": 15.9,
        "apparent_c": 13.8,
        "humidity_pct": 72,
        "precipitation_mm": 0,
        "wind_kmh": 15.6,
        "weather_code": 3,
        "condition": "overcast"
      },
      "daily": [
        {
          "date": "2026-12-14",
          "temp_max_c": 16.3,
          "temp_min_c": 11.4,
          "precipitation_mm": 6.5,
          "weather_code": 80,
          "condition": "slight rain showers"
        },
        {
          "date": "2026-12-15",
          "temp_max_c": 16.9,
          "temp_min_c": 10.8,
          "precipitation_mm": 0,
          "weather_code": 3,
          "condition": "overcast"
        },
        {
          "date": "2026-12-16",
          "temp_max_c": 14.6,
          "temp_min_c": 10.9,
          "precipitation_mm": 4.1,
          "weather_code": 80,
          "condition": "slight rain showers"
        }
      ],
      "source": "Open-Meteo",
      "note": "Open-Meteo data under CC-BY 4.0; forecast accuracy decreases after ~3 days."
    },
  validate(q) {
    const days = q.days ? Number(q.days) : 3;
    if (!Number.isInteger(days) || days < 1 || days > 7) return { ok: false, error: "invalid_days", hint: "1-7" };
    if (q.lat && q.lon) {
      const lat = Number(q.lat), lon = Number(q.lon);
      if (!Number.isFinite(lat) || lat < -90 || lat > 90) return { ok: false, error: "invalid_lat", hint: "-90..90" };
      if (!Number.isFinite(lon) || lon < -180 || lon > 180) return { ok: false, error: "invalid_lon", hint: "-180..180" };
      return { ok: true, value: { lat, lon, days, q: null } };
    }
    const name = String(q.q || "").trim();
    if (name.length < 2 || name.length > 100) return { ok: false, error: "missing_or_invalid_query", hint: "q=Larnaca or lat=&lon=" };
    return { ok: true, value: { lat: null, lon: null, days, q: name } };
  },
  async run({ lat, lon, days, q }, { fetch: fetchImpl }) {
    let loc;
    if (lat !== null) {
      loc = { name: "custom coordinates", country: null, country_code: null, admin1: null, latitude: lat, longitude: lon, timezone: null, population: null };
    } else {
      let place;
      try { place = await geocode(fetchImpl, q); } catch (e) {
        return { ok: false, status: 502, error: "geocoding_unreachable", note: "the geocoding backend could not be read, so no payment was taken", details: String(e.message || e).slice(0, 100) };
      }
      if (!place) return { ok: false, status: 404, error: "location_not_found", note: "no payment was taken", details: `no match for "${q}"` };
      loc = place;
    }
    const url =
      `${FORECAST}?latitude=${loc.latitude}&longitude=${loc.longitude}` +
      `&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m` +
      `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,weather_code` +
      `&forecast_days=${days}&timezone=auto`;
    let j;
    try {
      const r = await fetchImpl(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(10000) });
      if (!r.ok) throw new Error("forecast_http_" + r.status);
      j = await r.json();
    } catch (e) {
      return { ok: false, status: 502, error: "weather_unreachable", note: "the weather backend could not be read, so no payment was taken", details: String(e.message || e).slice(0, 100) };
    }
    if (!j.current) return { ok: false, status: 502, error: "weather_parse_failed", note: "no payment was taken" };
    const cur = j.current;
    const daily = (j.daily && j.daily.time || []).map((t, i) => ({
      date: t,
      temp_max_c: r2(j.daily.temperature_2m_max[i]),
      temp_min_c: r2(j.daily.temperature_2m_min[i]),
      precipitation_mm: r2(j.daily.precipitation_sum[i]),
      weather_code: j.daily.weather_code[i],
      condition: describe(j.daily.weather_code[i]),
    }));
    return {
      ok: true,
      result: {
        location: {
          name: loc.name, country: loc.country, country_code: loc.country_code,
          admin1: loc.admin1, latitude: loc.latitude, longitude: loc.longitude,
          timezone: j.timezone || loc.timezone,
        },
        current: {
          time: cur.time,
          temperature_c: r2(cur.temperature_2m),
          apparent_c: r2(cur.apparent_temperature),
          humidity_pct: cur.relative_humidity_2m,
          precipitation_mm: r2(cur.precipitation),
          wind_kmh: r2(cur.wind_speed_10m),
          weather_code: cur.weather_code,
          condition: describe(cur.weather_code),
        },
        daily,
        source: "Open-Meteo",
        note: "Open-Meteo data under CC-BY 4.0; forecast accuracy decreases after ~3 days.",
      },
    };
  },
};
