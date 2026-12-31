// x402-fx: currency conversion via the keyless Frankfurter
// API (ECB reference rates). Agents doing invoicing, pricing
// and finance automation need reliable conversion without
// scraping crypto-mixed feeds. We convert any amount between
// 30+ fiat currencies and can list supported ones. Charged
// $0.002 USDC on Base. Preview at /api/x402/x402-fx-preview.

export const fxTool = {
  slug: "x402-fx",
  path: "/api/x402/x402-fx",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno FX",
  tags: ["finance", "currency", "invoicing"],
  description:
    "Currency conversion, keyless via Frankfurter (ECB reference rates): convert an amount between 30+ fiat currencies, or list supported codes. Send from=USD&to=EUR&amount=100. Ideal for invoicing and pricing. $0.002 USDC on Base. Preview at /api/x402/x402-fx-preview.",
  params: {
    from: { description: "source currency code, e.g. USD" },
    to: { description: "target currency code, e.g. EUR" },
    amount: { description: "amount to convert, default 1" },
    list: { description: "send list=1 to get supported codes" },
  },
  required: ["from", "to"],
  exampleQuery: { from: "USD", to: "EUR", amount: "100" },
  outputSchema: { type: "object", properties: { converted: { type: "number" }, "from": { "type": "string" }, "to": { "type": "string" }, "amount": { "type": "number" }, "rate": { "type": "number" }, "date": { "type": "string" }, "source": { "type": "string" } }, required: ["converted"] },
  outputExample: {
      "from": "USD",
      "to": "EUR",
      "amount": 100,
      "rate": 0.92421,
      "converted": 92.421,
      "date": "2026-12-11",
      "source": "frankfurter-ecb"
    },
  validate(q) {
    if (q?.list) return { ok: true, value: { mode: "list" } };
    const from = String(q?.from ?? "").trim().toUpperCase();
    const to = String(q?.to ?? "").trim().toUpperCase();
    const amount = Number(q?.amount ?? 1);
    if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) return { ok: false, error: "bad_currency", hint: "3-letter ISO codes" };
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1e15) return { ok: false, error: "bad_amount" };
    return { ok: true, value: { mode: "convert", from, to, amount } };
  },
  async run(v) {
    try {
      if (v.mode === "list") {
        const res = await fetch("https://api.frankfurter.app/currencies", { headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(5000) });
        if (!res.ok) return { ok: false, status: 502, error: "frankfurter_http_" + res.status };
        const cur = await res.json();
        return { ok: true, result: { currencies: cur, count: Object.keys(cur).length } };
      }
      const res = await fetch(`https://api.frankfurter.app/latest?from=${v.from}&to=${v.to}`, { headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(5000) });
      if (!res.ok) return { ok: false, status: 502, error: "frankfurter_http_" + res.status };
      const d = await res.json();
      const rate = d.rates?.[v.to];
      if (rate === undefined) return { ok: false, status: 400, error: "unsupported_pair", body: { from: v.from, to: v.to } };
      return { ok: true, result: { from: v.from, to: v.to, amount: v.amount, rate, converted: Math.round(v.amount * rate * 1e6) / 1e6, date: d.date, source: "frankfurter-ecb" } };
    } catch (e) { return { ok: false, status: 502, error: "frankfurter_unreachable" }; }
  },
};
