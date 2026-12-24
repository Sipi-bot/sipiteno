// FX Rate: ECB euro foreign exchange reference rates, cross rates between any two ECB currencies.
import { UA } from "./common.mjs";

const DAILY = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";
const HIST90 = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml";
const cache = new Map(); // url -> {t, days}
export function parseEcb(xml) {
  const days = {};
  const dayRe = /<Cube time=['"](\d{4}-\d{2}-\d{2})['"]>([\s\S]*?)<\/Cube>/g;
  let m;
  while ((m = dayRe.exec(xml))) {
    const rates = { EUR: 1 };
    const cr = /<Cube currency=['"]([A-Z]{3})['"] rate=['"]([0-9.]+)['"]/g;
    let c;
    while ((c = cr.exec(m[2]))) rates[c[1]] = Number(c[2]);
    days[m[1]] = rates;
  }
  return days;
}
async function load(fetchImpl, url) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.t < 3600e3) return hit.days;
  const r = await fetchImpl(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error("ecb_http_" + r.status);
  const days = parseEcb(await r.text());
  if (!Object.keys(days).length) throw new Error("ecb_parse_failed");
  cache.set(url, { t: Date.now(), days });
  return days;
}
export function convert(days, from, to, amount, date) {
  const dates = Object.keys(days).sort();
  let d = date;
  if (d) {
    if (!days[d]) { const prev = dates.filter((x) => x <= d).pop(); if (!prev) return { error: "date_not_available" }; d = prev; }
  } else d = dates[dates.length - 1];
  const r = days[d];
  if (!(from in r)) return { error: "unsupported_currency:" + from, currencies: Object.keys(r).sort() };
  if (!(to in r)) return { error: "unsupported_currency:" + to, currencies: Object.keys(r).sort() };
  const rate = r[to] / r[from];
  return { rate_date: d, rate, converted: amount * rate, inverse_rate: 1 / rate, currencies: Object.keys(r).sort() };
}
const r6 = (x) => Math.round(x * 1e6) / 1e6;

export const fxRateTool = {
  slug: "fx-rate",
  path: "/api/x402/fx-rate",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno FX Rate (ECB)",
  tags: ["fx", "currency", "exchange-rate", "ecb", "invoicing", "finance"],
  description:
    "Convert an amount between any two of 30 currencies using the European Central Bank's official euro reference rates (cross rate via EUR). Params: from, to (aliases: base/source, target/quote), optional amount (default 1) and date (YYYY-MM-DD within last 90 days). Returns rate, inverse rate, converted amount and ECB publication date. Reference rates, not tradable quotes. $0.002 USDC (Base, BSC, or MPP Tempo). Not charged if the ECB feed cannot be read.",
  params: {
    from: { description: "3-letter currency code, e.g. USD. Aliases: base, source.", pattern: "^[A-Za-z]{3}$" },
    to: { description: "3-letter currency code, e.g. EUR. Aliases: target, quote.", pattern: "^[A-Za-z]{3}$" },
    amount: { description: "Amount to convert, default 1" },
    date: { description: "Optional YYYY-MM-DD within the last 90 days", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
  },
  required: ["from", "to"],
  paramAliases: { base: "from", source: "from", target: "to", quote: "to" },
  exampleQuery: { from: "USD", to: "EUR", amount: "100" },
  outputSchema: {
    type: "object",
    properties: { from: { type: "string" }, to: { type: "string" }, amount: { type: "number" }, rate: { type: "number" }, converted: { type: "number" }, rate_date: { type: "string" }, "inverse_rate": { "type": "number" }, "requested_date": { "type": ["string", "null"] }, "source": { "type": "string" }, "note": { "type": "string" } },
    required: ["from", "to", "rate", "converted", "rate_date"],
  },
  outputExample: {
      "from": "USD",
      "to": "EUR",
      "amount": 100,
      "rate": 0.924214,
      "inverse_rate": 1.082,
      "converted": 92.421442,
      "rate_date": "2026-12-11",
      "requested_date": null,
      "source": "European Central Bank euro foreign exchange reference rates",
      "note": "Reference rates published about 16:00 CET on working days; not tradable quotes."
    },
  validate(q) {
    const from = String(q.from || q.base || q.source || "").toUpperCase();
    const to = String(q.to || q.target || q.quote || "").toUpperCase();
    if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) return { ok: false, error: "invalid_currency", hint: "from=USD&to=EUR" };
    const amount = q.amount === undefined || q.amount === "" ? 1 : Number(q.amount);
    if (!Number.isFinite(amount) || amount < 0 || amount > 1e15) return { ok: false, error: "invalid_amount", hint: "amount must be a non-negative number" };
    const date = q.date ? String(q.date) : null;
    if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)))) return { ok: false, error: "invalid_date", hint: "YYYY-MM-DD" };
    return { ok: true, value: { from, to, amount, date } };
  },
  async run({ from, to, amount, date }, { fetch: fetchImpl }) {
    let days;
    try { days = await load(fetchImpl, date ? HIST90 : DAILY); } catch (e) {
      return { ok: false, status: 502, error: "ecb_unreachable", note: "the ECB feed could not be read, so no payment was taken", details: String(e.message || e).slice(0, 100) };
    }
    const c = convert(days, from, to, amount, date);
    if (c.error) return { ok: false, status: c.error.startsWith("unsupported") ? 422 : 404, error: c.error, note: "no payment was taken", details: c.currencies };
    return { ok: true, result: { from, to, amount, rate: r6(c.rate), inverse_rate: r6(c.inverse_rate), converted: r6(c.converted), rate_date: c.rate_date, requested_date: date, source: "European Central Bank euro foreign exchange reference rates", note: "Reference rates published about 16:00 CET on working days; not tradable quotes." } };
  },
};
