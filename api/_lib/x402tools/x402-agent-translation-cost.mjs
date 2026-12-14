// x402-agent-translation-cost: DeepL/GCT-chars-bill-shock analog for agentic
// economy - what does machine translation cost per character and how much is
// spent re-translating repeated strings? Chars x price with translation-memory
// savings, returning cache_repeated / split_providers / translation_healthy.

const round2 = (n) => Math.round(n * 100) / 100;

function translationCost(v) {
  const total_monthly_usd = round2((v.chars_per_month / 1000000) * v.price_per_million_chars_usd);
  const cached_savings_usd = round2(total_monthly_usd * (v.repeat_pct / 100));
  const per_million_effective_usd = round2(total_monthly_usd / (v.chars_per_month / 1000000));
  let verdict;
  if (v.repeat_pct >= 40) verdict = "cache_repeated";
  else if (total_monthly_usd > 1000) verdict = "split_providers";
  else verdict = "translation_healthy";
  const copy = {
    cache_repeated: {
      money_note: "translation: nearly half the characters are repeats - a translation memory would cut the bill almost in half",
      action: "enable translation-memory caching for repeated strings before sending any new batch",
    },
    split_providers: {
      money_note: "translation: the bill passed a thousand a month - one vendor rate cap is the whole ceiling",
      action: "route overflow months to a second vendor and negotiate the volume tier at renewal",
    },
    translation_healthy: {
      money_note: "translation: cost per character and repeat share are under control",
      action: "no action needed; re-check when volume doubles",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month for ${(v.chars_per_month / 1000000).toFixed(1)}M chars (${cached_savings_usd.toFixed(2)} recoverable from ${v.repeat_pct} percent repeats)`;
  return {
    total_monthly_usd,
    cached_savings_usd,
    per_million_effective_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const translationCostTool = {
  slug: "x402-agent-translation-cost",
  path: "/api/x402/x402-agent-translation-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Translation Cost",
  tags: ["agent-tools", "localization", "cost"],
  description:
    "x402-agent-translation-cost: what does machine translation cost per character and how much goes to re-translating repeats? Chars x price with translation-memory savings, returning cache_repeated / split_providers / translation_healthy. Params: chars_per_month= (required), price_per_million_chars_usd=, repeat_pct=. Deterministic math, no account, $0.002 on Base.",
  params: {
    chars_per_month: { description: "characters translated per month, required" },
    price_per_million_chars_usd: { description: "price per million characters, default 25" },
    repeat_pct: { description: "percent repeated strings 0-100, default 45" },
  },
  required: ["chars_per_month"],
  exampleQuery: { chars_per_month: "2000000", price_per_million_chars_usd: "25", repeat_pct: "45" },
  outputSchema: { type: "object", properties: { total_monthly_usd: { type: "number" }, cached_savings_usd: { type: "number" }, per_million_effective_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd", "cached_savings_usd"] },
  outputExample: {
    total_monthly_usd: 50,
    cached_savings_usd: 22.5,
    per_million_effective_usd: 25,
    verdict: "cache_repeated",
    money_note: "translation: nearly half the characters are repeats - a translation memory would cut the bill almost in half",
    headline: "cache_repeated: 50.00 USD/month for 2.0M chars (22.50 recoverable from 45 percent repeats)",
    action: "enable translation-memory caching for repeated strings before sending any new batch",
  },
  validate(q) {
    const chars_per_month = Number(q?.chars_per_month);
    if (!Number.isInteger(chars_per_month) || chars_per_month < 1) return { ok: false, error: "CHARS_PER_MONTH_INVALID (integer >= 1)" };
    const price_per_million_chars_usd = q.price_per_million_chars_usd !== undefined && q.price_per_million_chars_usd !== "" ? Number(q.price_per_million_chars_usd) : 25;
    if (!Number.isFinite(price_per_million_chars_usd) || price_per_million_chars_usd <= 0) return { ok: false, error: "PRICE_PER_MILLION_CHARS_USD_INVALID (positive number)" };
    const repeat_pct = q.repeat_pct !== undefined && q.repeat_pct !== "" ? Number(q.repeat_pct) : 45;
    if (!Number.isFinite(repeat_pct) || repeat_pct < 0 || repeat_pct > 100) return { ok: false, error: "REPEAT_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { chars_per_month, price_per_million_chars_usd, repeat_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return translationCost(w.value);
  },
};

export default translationCostTool;
