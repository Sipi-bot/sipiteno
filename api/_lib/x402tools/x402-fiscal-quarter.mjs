// x402-fiscal-quarter: map dates to fiscal quarters, offline.
// Finance teams live on fiscal years that rarely start in January:
// April, July, October. Send date= plus fy_start= (the month your
// fiscal year begins, 1-12, default 1 for calendar) and get the
// fiscal year, quarter label like FY2027-Q1, and the quarter's
// start and end dates. Send q=, fy= and fy_start= to go the other
// way and get the date range of any fiscal quarter. Deterministic,
// no network, handles the fiscal-year offset correctly across
// the New Year boundary.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-fiscal-quarter-preview.

export const fiscalQuarterTool = {
  slug: "x402-fiscal-quarter",
  path: "/api/x402/x402-fiscal-quarter",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Fiscal Quarter",
  tags: ["data", "finance"],
  description:
    "Map dates to fiscal quarters, offline. Fiscal years rarely start in January: April, July, October. date= plus fy_start= (the month the fiscal year begins, 1-12, default 1) returns the fiscal year, a label like FY2027-Q1, and the quarter's start and end dates. q= plus fy= goes the other way and returns any fiscal quarter's date range. The fiscal-year offset is handled across the New Year boundary. Deterministic, no network. $0.002 USDC on Base. Preview at /api/x402/x402-fiscal-quarter-preview.",
  params: {
    date: { description: "Date, YYYY-MM-DD", example: "2026-12-11" },
    fy_start: { description: "Fiscal year start month, 1-12", example: "4" },
    q: { description: "Quarter 1-4", example: "2" },
    fy: { description: "Fiscal year, for range lookup", example: "2027" },
  },
  required: [],
  exampleQuery: { date: "2026-12-11", fy_start: "4" },
  outputSchema: { type: "object", properties: { label: { type: "string" }, quarter: { type: "number" }, "fiscal_year": { "type": "number" }, "start": { "type": "string" }, "end": { "type": "string" } }, required: ["label", "quarter"] },
  outputExample: {
      "fiscal_year": 2026,
      "quarter": 3,
      "label": "FY2026-Q3",
      "start": "2026-10-01",
      "end": "2026-12-31"
    },
  validate(q) {
    const date = String(q?.date ?? "").trim();
    const fs = String(q?.fy_start ?? "1").trim();
    const quarter = String(q?.q ?? "").trim();
    const fy = String(q?.fy ?? "").trim();
    if (!/^\d{1,2}$/.test(fs) || Number(fs) < 1 || Number(fs) > 12) return { ok: false, error: "invalid_fy_start", hint: "month 1-12" };
    const fyStart = Number(fs);
    if (date) {
      const m = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (!m) return { ok: false, error: "invalid_date", hint: "YYYY-MM-DD" };
      const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
      if (d.getUTCMonth() !== Number(m[2]) - 1) return { ok: false, error: "invalid_date", hint: "no such day" };
      return { ok: true, value: { mode: "date", d, fyStart } };
    }
    if (quarter || fy) {
      if (!/^[1-4]$/.test(quarter)) return { ok: false, error: "invalid_quarter", hint: "1-4" };
      if (!/^\d{4}$/.test(fy)) return { ok: false, error: "invalid_fy", hint: "YYYY" };
      return { ok: true, value: { mode: "range", q: Number(quarter), fy: Number(fy), fyStart } };
    }
    return { ok: false, error: "missing_input", hint: "date= or q=+fy=" };
  },
  async run(v) {
    const iso = (d) => d.toISOString().slice(0, 10);
    const bounds = (fy, quarter, fyStart) => {
      const startMonth = fyStart + (quarter - 1) * 3;
      const startYear = fy + Math.floor((startMonth - 1) / 12);
      const sm = ((startMonth - 1) % 12) + 1;
      const em = ((sm + 2 - 1) % 12) + 1;
      const ey = startYear + (sm + 2 > 12 ? 1 : 0);
      const start = new Date(Date.UTC(startYear, sm - 1, 1));
      const end = new Date(Date.UTC(ey, em, 0));
      return { start: iso(start), end: iso(end) };
    };
    if (v.mode === "range") {
      const { start, end } = bounds(v.fy, v.q, v.fyStart);
      return { ok: true, result: { fiscal_year: v.fy, quarter: v.q, label: `FY${v.fy}-Q${v.q}`, start, end } };
    }
    const y = v.d.getUTCFullYear();
    const m = v.d.getUTCMonth() + 1;
    let fiscalYear, quarter;
    if (m >= v.fyStart) {
      fiscalYear = y;
      quarter = Math.floor((m - v.fyStart) / 3) + 1;
    } else {
      fiscalYear = y - 1;
      quarter = Math.floor((m + 12 - v.fyStart) / 3) + 1;
    }
    const { start, end } = bounds(fiscalYear, quarter, v.fyStart);
    return { ok: true, result: { fiscal_year: fiscalYear, quarter, label: `FY${fiscalYear}-Q${quarter}`, start, end } };
  },
};
