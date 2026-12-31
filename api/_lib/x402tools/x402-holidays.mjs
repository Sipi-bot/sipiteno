// x402-holidays: public holidays by country and year via
// the keyless Nager.Date API. Agents scheduling meetings,
// invoicing across borders or localizing content need real
// holiday calendars, not guesses. We return the full list
// with dates, local and English names, plus upcoming-only
// mode. Charged $0.002 USDC on Base. Preview at
// /api/x402/x402-holidays-preview.

export const holidaysTool = {
  slug: "x402-holidays",
  path: "/api/x402/x402-holidays",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Holidays",
  tags: ["calendar", "scheduling", "localization"],
  description:
    "Public holidays by country and year, keyless via Nager.Date: full calendar with dates, local and English names, types. Send country=PL&year=2026, add upcoming=1 for future only. 100+ countries. $0.002 USDC on Base. Preview at /api/x402/x402-holidays-preview.",
  params: {
    country: { description: "2-letter country code, e.g. PL" },
    year: { description: "year, default current" },
    upcoming: { description: "send upcoming=1 to filter future holidays" },
  },
  required: ["country"],
  exampleQuery: { country: "PL", year: "2026" },
  outputSchema: { type: "object", properties: { holidays: { type: "array" }, "country": { "type": "string" }, "year": { "type": "number" }, "count": { "type": "number" } }, required: ["holidays"] },
  outputExample: {
      "country": "PL",
      "year": 2026,
      "count": 14,
      "holidays": [
        {
          "date": "2026-01-01",
          "name": "New Year's Day",
          "local_name": "Nowy Rok",
          "global": true,
          "types": [
            "Public"
          ]
        },
        {
          "date": "2026-01-06",
          "name": "Epiphany",
          "local_name": "Święto Trzech Króli",
          "global": true,
          "types": [
            "Public"
          ]
        },
        {
          "date": "2026-04-05",
          "name": "Easter Sunday",
          "local_name": "Wielkanoc",
          "global": true,
          "types": [
            "Public"
          ]
        },
        {
          "date": "2026-04-06",
          "name": "Easter Monday",
          "local_name": "Drugi Dzień Wielkanocy",
          "global": true,
          "types": [
            "Public"
          ]
        },
        {
          "date": "2026-05-01",
          "name": "May Day",
          "local_name": "Święto Pracy",
          "global": true,
          "types": [
            "Public"
          ]
        },
        {
          "date": "2026-05-03",
          "name": "Constitution Day",
          "local_name": "Święto Konstytucji 3 Maja",
          "global": true,
          "types": [
            "Public"
          ]
        },
        {
          "date": "2026-05-24",
          "name": "Pentecost",
          "local_name": "Zielone Świątki",
          "global": true,
          "types": [
            "Public"
          ]
        },
        {
          "date": "2026-06-04",
          "name": "Corpus Christi",
          "local_name": "Boże Ciało",
          "global": true,
          "types": [
            "Public"
          ]
        },
        {
          "date": "2026-08-15",
          "name": "Assumption Day",
          "local_name": "Wniebowzięcie Najświętszej Maryi Panny",
          "global": true,
          "types": [
            "Public"
          ]
        },
        {
          "date": "2026-11-01",
          "name": "All Saints' Day",
          "local_name": "Wszystkich Świętych",
          "global": true,
          "types": [
            "Public"
          ]
        },
        {
          "date": "2026-11-11",
          "name": "Independence Day",
          "local_name": "Narodowe Święto Niepodległości",
          "global": true,
          "types": [
            "Public"
          ]
        },
        {
          "date": "2026-12-24",
          "name": "Christmas Eve",
          "local_name": "Wigilia Bożego Narodzenia",
          "global": true,
          "types": [
            "Public"
          ]
        },
        {
          "date": "2026-12-25",
          "name": "Christmas Day",
          "local_name": "Boże Narodzenie",
          "global": true,
          "types": [
            "Public"
          ]
        },
        {
          "date": "2026-12-26",
          "name": "St. Stephen's Day",
          "local_name": "Drugi Dzień Bożego Narodzenia",
          "global": true,
          "types": [
            "Public"
          ]
        }
      ]
    },
  validate(q) {
    const c = String(q?.country ?? "").trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(c)) return { ok: false, error: "bad_country", hint: "2-letter ISO code" };
    const y = Number(q?.year) || new Date().getUTCFullYear();
    if (y < 1975 || y > 2075) return { ok: false, error: "bad_year" };
    return { ok: true, value: { country: c, year: y, upcoming: !!q?.upcoming } };
  },
  async run(v) {
    try {
      const res = await fetch(`https://date.nager.at/api/v3/PublicHolidays/${v.year}/${v.country}`, { headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(5000) });
      if (res.status === 404) return { ok: false, status: 404, error: "country_or_year_unsupported", body: { country: v.country, year: v.year } };
      if (!res.ok) return { ok: false, status: 502, error: "nager_http_" + res.status };
      let arr = await res.json();
      if (v.upcoming) {
        const today = new Date().toISOString().slice(0, 10);
        arr = arr.filter((h) => h.date >= today);
      }
      return {
        ok: true,
        result: {
          country: v.country, year: v.year, count: arr.length,
          holidays: arr.map((h) => ({ date: h.date, name: h.name, local_name: h.localName, global: h.global, types: h.types })),
        },
      };
    } catch (e) { return { ok: false, status: 502, error: "nager_unreachable" }; }
  },
};
