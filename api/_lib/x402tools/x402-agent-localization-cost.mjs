// x402-agent-localization-cost: DeepL/Smartling-bill-shock analog for agentic
// economy - what does localizing an agent product into N languages cost?
// Words x languages x per-word rate plus human review share, with
// negotiate_tier / phase_rollout / localization_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function localizationCost(v) {
  const base_cost_usd = round2(v.word_count * v.languages * v.per_word_cost_usd);
  const review_cost_usd = round2(v.word_count * v.languages * (v.review_pct / 100) * v.review_rate_usd);
  const total_cost_usd = round2(base_cost_usd + review_cost_usd);
  const per_language_usd = round2(total_cost_usd / v.languages);
  let verdict;
  if (v.languages >= 10) verdict = "negotiate_tier";
  else if (total_cost_usd > 5000) verdict = "phase_rollout";
  else verdict = "localization_healthy";
  const copy = {
    negotiate_tier: {
      money_note: "localization: at this language count you qualify for volume tiers - list per-word pricing is leaving real money on the table",
      action: "negotiate a volume tier or pooled MT+review package; per-language cost drops steeply past 10 languages",
    },
    phase_rollout: {
      money_note: "localization: the full rollout cost is five figures of money before the first localized customer pays you back",
      action: "launch the two highest-demand languages first and fund the rest from their revenue",
    },
    localization_healthy: {
      money_note: "localization: cost is a rounding error next to one month of engineering time - just ship it",
      action: "no action needed; re-check when word count doubles or you add languages",
    },
  };
  const headline = `${verdict}: ${total_cost_usd.toFixed(2)} USD for ${v.languages} languages (${per_language_usd.toFixed(2)} USD/language)`;
  return {
    base_cost_usd,
    review_cost_usd,
    total_cost_usd,
    per_language_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const localizationCostTool = {
  slug: "x402-agent-localization-cost",
  path: "/api/x402/x402-agent-localization-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Localization Cost",
  tags: ["agent-tools", "growth", "cost"],
  description:
    "x402-agent-localization-cost: what does localizing an agent product into N languages cost? Words x languages x per-word MT rate plus a human-review share, returning per-language USD and negotiate_tier / phase_rollout / localization_healthy. Params: word_count=, languages= (required), per_word_cost_usd=, review_pct=, review_rate_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    word_count: { description: "source words to localize, required" },
    languages: { description: "target language count, required" },
    per_word_cost_usd: { description: "per-word machine translation cost, default 0.06" },
    review_pct: { description: "percent of words sent to human review 0-100, default 0" },
    review_rate_usd: { description: "per-word human review rate, default 0.03" },
  },
  required: ["word_count", "languages"],
  exampleQuery: {
    word_count: "8200",
    languages: "12",
    per_word_cost_usd: "0.055",
    review_pct: "25",
    review_rate_usd: "0.03",
  },
  outputSchema: { type: "object", properties: { base_cost_usd: { type: "number" }, review_cost_usd: { type: "number" }, total_cost_usd: { type: "number" }, per_language_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_cost_usd", "per_language_usd"] },
  outputExample: {
    base_cost_usd: 5412,
    review_cost_usd: 738,
    total_cost_usd: 6150,
    per_language_usd: 512.5,
    verdict: "negotiate_tier",
    money_note: "localization: at this language count you qualify for volume tiers - list per-word pricing is leaving real money on the table",
    headline: "negotiate_tier: 6150.00 USD for 12 languages (512.50 USD/language)",
    action: "negotiate a volume tier or pooled MT+review package; per-language cost drops steeply past 10 languages",
  },
  validate(q) {
    const word_count = Number(q?.word_count);
    if (!Number.isInteger(word_count) || word_count < 1) return { ok: false, error: "WORD_COUNT_INVALID (integer >= 1)" };
    const languages = Number(q.languages);
    if (!Number.isInteger(languages) || languages < 1 || languages > 100) return { ok: false, error: "LANGUAGES_INVALID (integer 1-100)" };
    const per_word_cost_usd = q.per_word_cost_usd !== undefined && q.per_word_cost_usd !== "" ? Number(q.per_word_cost_usd) : 0.06;
    if (!Number.isFinite(per_word_cost_usd) || per_word_cost_usd <= 0) return { ok: false, error: "PER_WORD_COST_USD_INVALID (positive number)" };
    const review_pct = q.review_pct !== undefined && q.review_pct !== "" ? Number(q.review_pct) : 0;
    if (!Number.isFinite(review_pct) || review_pct < 0 || review_pct > 100) return { ok: false, error: "REVIEW_PCT_INVALID (number 0-100)" };
    const review_rate_usd = q.review_rate_usd !== undefined && q.review_rate_usd !== "" ? Number(q.review_rate_usd) : 0.03;
    if (!Number.isFinite(review_rate_usd) || review_rate_usd < 0) return { ok: false, error: "REVIEW_RATE_USD_INVALID (number >= 0)" };
    return { ok: true, value: { word_count, languages, per_word_cost_usd, review_pct, review_rate_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return localizationCost(w.value);
  },
};

export default localizationCostTool;
