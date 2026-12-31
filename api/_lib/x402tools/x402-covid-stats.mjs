// x402-covid-stats: COVID-19 statistics via the keyless
// disease.sh API. Agents answering health-data questions or
// building dashboards want numbers without scraping. We
// return global totals or per-country totals with per-million
// rates and today deltas. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-covid-stats-preview.

export const covidStatsTool = {
  slug: "x402-covid-stats",
  path: "/api/x402/x402-covid-stats",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Covid Stats",
  tags: ["health", "data", "dashboards"],
  description:
    "COVID-19 statistics, keyless via disease.sh: global totals (cases, deaths, recoveries, today deltas, per-million rates) or per country. Send country=Poland, or nothing for global. $0.002 USDC on Base. Preview at /api/x402/x402-covid-stats-preview.",
  params: {
    country: { description: "optional country name, e.g. Poland" },
  },
  required: [],
  exampleQuery: {},
  outputSchema: { type: "object", properties: { cases: { type: "integer" }, "scope": { "type": "string" }, "country": { "type": ["string", "null"] }, "today_cases": { "type": "number" }, "deaths": { "type": "number" }, "today_deaths": { "type": "number" }, "recovered": { "type": "number" }, "active": { "type": "number" }, "critical": { "type": "number" }, "cases_per_million": { "type": "number" }, "deaths_per_million": { "type": "number" }, "population": { "type": "number" }, "updated": { "type": "number" } }, required: ["cases"] },
  outputExample: {
      "scope": "global",
      "country": null,
      "cases": 704753890,
      "today_cases": 0,
      "deaths": 7010681,
      "today_deaths": 0,
      "recovered": 675619811,
      "active": 22123398,
      "critical": 34794,
      "cases_per_million": 90413,
      "deaths_per_million": 899.4,
      "population": 7944935131,
      "updated": 1797250677211
    },
  validate(q) {
    const c = q?.country ? String(q.country).trim() : null;
    if (c && (c.length < 2 || c.length > 60)) return { ok: false, error: "bad_country" };
    return { ok: true, value: { country: c } };
  },
  async run(v) {
    try {
      const url = v.country
        ? `https://disease.sh/v3/covid-19/countries/${encodeURIComponent(v.country)}`
        : "https://disease.sh/v3/covid-19/all";
      const res = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(5000) });
      if (res.status === 404) return { ok: false, status: 404, error: "country_not_found", body: { country: v.country } };
      if (!res.ok) return { ok: false, status: 502, error: "disease_sh_http_" + res.status };
      const d = await res.json();
      return {
        ok: true,
        result: {
          scope: v.country || "global",
          country: d.country || null,
          cases: d.cases, today_cases: d.todayCases, deaths: d.deaths, today_deaths: d.todayDeaths,
          recovered: d.recovered, active: d.active, critical: d.critical,
          cases_per_million: d.casesPerOneMillion, deaths_per_million: d.deathsPerOneMillion,
          population: d.population, updated: d.updated,
        },
      };
    } catch (e) { return { ok: false, status: 502, error: "disease_sh_unreachable" }; }
  },
};
