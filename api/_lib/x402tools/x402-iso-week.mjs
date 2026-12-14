// x402-iso-week: ISO-8601 week numbers, offline.
// Reports and sprint plans need week numbers, and guessing them
// from the calendar is how off-by-one bugs happen. Send date=
// (YYYY-MM-DD) to get the ISO-8601 week number and week-year,
// plus the Monday and Sunday of that week. Send week= and year=
// instead to get the date range of that week back. Week 1 is the
// week with the year's first Thursday, per the standard.
// Deterministic, no network, no locale dependence.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-iso-week-preview.

export const isoWeekTool = {
  slug: "x402-iso-week",
  path: "/api/x402/x402-iso-week",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 ISO Week",
  tags: ["data", "dev"],
  description:
    "ISO-8601 week numbers, offline. Guessing week numbers from a calendar is how off-by-one bugs happen. date= takes YYYY-MM-DD and returns the ISO week number and week-year, plus the Monday and Sunday of that week. week= plus year= goes the other way and returns the date range of that week. Week 1 is the week holding the year's first Thursday, per the standard. Deterministic, no network, no locale dependence. $0.002 USDC on Base. Preview at /api/x402/x402-iso-week-preview.",
  params: {
    date: { description: "Date, YYYY-MM-DD", example: "2026-12-11" },
    week: { description: "ISO week number", example: "3" },
    year: { description: "Year, for week lookup", example: "2027" },
  },
  required: [],
  exampleQuery: { date: "2026-12-11" },
  outputSchema: { type: "object", properties: { iso_week: { type: "number" }, week_year: { type: "number" }, "monday": { "type": "string" }, "sunday": { "type": "string" } }, required: ["iso_week", "week_year"] },
  outputExample: {
      "iso_week": 50,
      "week_year": 2026,
      "monday": "2026-12-07",
      "sunday": "2026-12-13"
    },
  validate(q) {
    const date = String(q?.date ?? "").trim();
    const week = String(q?.week ?? "").trim();
    const year = String(q?.year ?? "").trim();
    const mkDate = (y, m, d) => new Date(Date.UTC(y, m - 1, d));
    if (date) {
      const m = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (!m) return { ok: false, error: "invalid_date", hint: "YYYY-MM-DD" };
      const d = mkDate(Number(m[1]), Number(m[2]), Number(m[3]));
      if (d.getUTCMonth() !== Number(m[2]) - 1) return { ok: false, error: "invalid_date", hint: "no such day" };
      return { ok: true, value: { mode: "date", d } };
    }
    if (week || year) {
      if (!/^\d{1,2}$/.test(week) || Number(week) < 1 || Number(week) > 53) return { ok: false, error: "invalid_week", hint: "1-53" };
      if (!/^\d{4}$/.test(year)) return { ok: false, error: "invalid_year", hint: "YYYY" };
      return { ok: true, value: { mode: "week", w: Number(week), y: Number(year) } };
    }
    return { ok: false, error: "missing_input", hint: "date= or week=+year=" };
  },
  async run(v) {
    const iso = (d) => d.toISOString().slice(0, 10);
    const weekBounds = (w, y) => {
      const jan4 = new Date(Date.UTC(y, 0, 4));
      const dow = jan4.getUTCDay() || 7;
      const monday = new Date(jan4);
      monday.setUTCDate(jan4.getUTCDate() - dow + 1 + (w - 1) * 7);
      const sunday = new Date(monday);
      sunday.setUTCDate(monday.getUTCDate() + 6);
      return { monday: iso(monday), sunday: iso(sunday) };
    };
    if (v.mode === "week") {
      const { monday, sunday } = weekBounds(v.w, v.y);
      return { ok: true, result: { iso_week: v.w, week_year: v.y, monday, sunday } };
    }
    const d = v.d;
    const dow = d.getUTCDay() || 7;
    const thursday = new Date(d);
    thursday.setUTCDate(d.getUTCDate() - dow + 4);
    const jan4 = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 4));
    const j4dow = jan4.getUTCDay() || 7;
    const week1monday = new Date(jan4);
    week1monday.setUTCDate(jan4.getUTCDate() - j4dow + 1);
    const isoWeek = Math.round((thursday - week1monday) / 604800000) + 1;
    const monday = new Date(d);
    monday.setUTCDate(d.getUTCDate() - dow + 1);
    const sunday = new Date(monday);
    sunday.setUTCDate(monday.getUTCDate() + 6);
    return { ok: true, result: { iso_week: isoWeek, week_year: thursday.getUTCFullYear(), monday: iso(monday), sunday: iso(sunday) } };
  },
};
