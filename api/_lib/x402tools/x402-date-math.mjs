// x402-date-math: calendar arithmetic agents keep getting wrong.
// Add or subtract days/months/years from a date, count days and business
// days between two dates, get the ISO week number and quarter, and parse
// dates in common formats (ISO 8601, 2026-12-09, 09/12/2026, December 9
// 2026). Handles month-end edge cases (Jan 31 + 1 month = Feb 28/29),
// weekends skipped for business days, no external calls. Charged $0.002
// USDC on Base. Preview at /api/x402/x402-date-math-preview.

function parseDate(s) {
  const str = String(s).trim();
  let m = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  m = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return new Date(Date.UTC(+m[3], +m[1] - 1, +m[2]));
  m = str.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (m) return new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
  const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  m = str.toLowerCase().match(/^(\d{1,2})\s+([a-z]+)\s+(\d{4})$/) || str.toLowerCase().match(/^([a-z]+)\s+(\d{1,2}),?\s+(\d{4})$/);
  if (m) {
    const dayFirst = /^\d/.test(str.trim());
    const mo = months.indexOf((dayFirst ? m[2] : m[1]).slice(0, 3));
    const day = dayFirst ? +m[1] : +m[2];
    if (mo >= 0) return new Date(Date.UTC(+m[3], mo, day));
  }
  const t = Date.parse(str);
  return isNaN(t) ? null : new Date(t);
}

export const dateMathTool = {
  slug: "x402-date-math",
  path: "/api/x402/x402-date-math",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Date Math",
  tags: ["dates", "math", "text", "formatting"],
  description:
    "Calendar arithmetic in one call: add=+30d | +3m | +1y shifts a date (month-end clamped, Jan 31 + 1m = Feb 28/29); between=A|B counts calendar and business days (weekends skipped); meta on any date returns ISO week, quarter, weekday and days-in-month. Parses ISO 8601, 2026-12-09, 12/09/2026, 09.12.2026, December 9 2026. Deterministic, no external calls. Charged immediately. $0.002 USDC on Base. Preview at /api/x402/x402-date-math-preview.",
  params: {
    date: { description: "Date to shift or inspect", example: "2026-01-31" },
    add: { description: "Shift like +30d | +3m | +1y | -14d", example: "+1m" },
    between: { description: "Second date for days between (alternative to add)", example: "2026-12-24" },
    meta: { description: "true to include ISO week, quarter, weekday, days-in-month", example: "true" },
  },
  required: ["date"],
  exampleQuery: { date: "2026-01-31", add: "+1m", meta: "true" },
  outputSchema: {
    type: "object",
    properties: { result: { type: "string" }, days_between: { type: "number" }, "input": { "type": "string" }, "clamped": { "type": "boolean" }, "add": { "type": "array" }, "meta": { "type": "object" } },
    required: [],
  },
  outputExample: {
      "input": "2026-01-31",
      "clamped": true,
      "add": [
        "+1m",
        "+",
        "1",
        "m"
      ],
      "result": "2026-02-28",
      "meta": {
        "iso_week": 5,
        "quarter": 1,
        "weekday": "Saturday",
        "days_in_month": 31,
        "leap_year": false
      }
    },
  validate(q) {
    const date = parseDate(q?.date);
    if (!date) return { ok: false, error: "invalid_date", hint: "ISO, 12/09/2026, 09.12.2026 or December 9 2026" };
    const between = q?.between ? parseDate(q.between) : null;
    if (q?.between && !between) return { ok: false, error: "invalid_between" };
    const add = String(q?.add || "").match(/^([+-])(\d{1,5})([dmy])$/i);
    if (q?.add && !add) return { ok: false, error: "invalid_add", hint: "+30d | +3m | +1y | -14d" };
    if (!q?.add && !q?.between && String(q?.meta ?? "").toLowerCase() !== "true") return { ok: false, error: "need_action", hint: "add, between, or meta=true" };
    return { ok: true, value: { date, add, between, meta: String(q?.meta ?? "").toLowerCase() === "true" } };
  },
  async run(v) {
    const iso = (d) => d.toISOString().slice(0, 10);
    const result = { input: iso(v.date) };
    if (v.add) {
      const [, sign, num, unit] = v.add;
      const n = (sign === "-" ? -1 : 1) * +num;
      const d = new Date(v.date);
      if (unit.toLowerCase() === "d") { d.setUTCDate(d.getUTCDate() + n); }
      else {
        const day = d.getUTCDate();
        d.setUTCDate(1);
        if (unit.toLowerCase() === "m") d.setUTCMonth(d.getUTCMonth() + n);
        else d.setUTCFullYear(d.getUTCFullYear() + n);
        const dim = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
        result.clamped = dim < day;
        d.setUTCDate(Math.min(day, dim));
      }
      result.add = v.add;
      result.result = iso(d);
    }
    if (v.between) {
      let cal = Math.round((v.between - v.date) / 86400000);
      let biz = 0;
      const step = new Date(Math.min(v.date, v.between));
      const end = new Date(Math.max(v.date, v.between));
      while (step < end) {
        const wd = step.getUTCDay();
        if (wd !== 0 && wd !== 6) biz++;
        step.setUTCDate(step.getUTCDate() + 1);
      }
      result.between = iso(v.between);
      result.days_between = cal;
      result.business_days_between = biz;
    }
    if (v.meta) {
      const d = v.date;
      const start = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
      const thursday = new Date(d);
      thursday.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + 3);
      const jan4 = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 4));
      const week = 1 + Math.round(((thursday - jan4) / 86400000 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
      const daysInMonth = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
      result.meta = {
        iso_week: week,
        quarter: Math.floor(d.getUTCMonth() / 3) + 1,
        weekday: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][(d.getUTCDay() + 6) % 7],
        days_in_month: daysInMonth,
        leap_year: (d.getUTCFullYear() % 4 === 0 && d.getUTCFullYear() % 100 !== 0) || d.getUTCFullYear() % 400 === 0,
      };
    }
    return { ok: true, result };
  },
};
