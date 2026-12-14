// x402-influencer-seeding-roi: before a founder budgets influencer marketing they
// face two contracts - gift product to a list of micro-influencers and hope a
// fraction post organically, or pay per guaranteed post. Seeding cost is cheap
// per unit but only ugc_rate_pct of the list posts; paid posts cost real money
// per unit of reach. One call answers "which side of the line is this list on":
// seed_first / seed_strategic / pay_direct. Pure math, no network. $0.002 USDC
// on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export function seedingVerdict(cac_seed, cac_paid_post) {
  if (cac_seed < cac_paid_post / 2) return "seed_first";
  if (cac_seed >= cac_paid_post) return "pay_direct";
  return "seed_strategic";
}

export function influencerSeedingRoi({ influencers_seeded, unit_cost_usd, ugc_rate_pct, ugc_impressions_avg, conversion_per_1k_impressions, paid_post_cost_usd, ltv_usd } = {}) {
  const influencers = Number(influencers_seeded);
  const unit = Number(unit_cost_usd) || 45;
  const rate = Number(ugc_rate_pct) || 20;
  const imprAvg = Number(ugc_impressions_avg) || 4000;
  const conv1k = Number(conversion_per_1k_impressions) || 1.2;
  const paid = Number(paid_post_cost_usd) || 800;
  const ltv = Number(ltv_usd) || 120;

  const seeding_cost = r2(influencers * unit);
  const expected_ugc_posts = r2((influencers * rate) / 100);
  const impressions = r2(expected_ugc_posts * imprAvg);
  const expected_conversions = r4((impressions / 1000) * conv1k);
  // a paid post is modeled to earn the same impressions and conversion rate as
  // an organic ugc post, so its CAC is the post fee over one post's conversions
  const per_post_conversions = r4((imprAvg / 1000) * conv1k);
  const cac_paid_post = per_post_conversions > 0 ? r4(paid / per_post_conversions) : Infinity;
  const cac_seed = expected_conversions > 0 ? r4(seeding_cost / expected_conversions) : cac_paid_post;
  const verdict = seedingVerdict(cac_seed, cac_paid_post);

  const copy = {
    seed_first: {
      money_note: "influencer seeding roi: each seeded customer costs under half a paid-post acquisition - gifting units is rounding-error money next to paid post fees, so seed the list first",
      headline: `seed_first: seeding ${influencers} influencers costs ${seeding_cost.toFixed(2)} USD for ${expected_conversions} expected customers (CAC ${cac_seed} USD) vs ${cac_paid_post} USD per paid-post customer at ${ltv} USD LTV`,
      action: "seed the full list now and track ugc posts per parcel; re-run with your measured ugc rate once the first wave posts",
    },
    seed_strategic: {
      money_note: "influencer seeding roi: seeding still beats paying per post outright but the gap is not 2x - seed the most likely creators and keep paid posts for proven names",
      headline: `seed_strategic: seeding ${influencers} influencers costs ${seeding_cost.toFixed(2)} USD for ${expected_conversions} expected customers (CAC ${cac_seed} USD) vs ${cac_paid_post} USD per paid-post customer at ${ltv} USD LTV`,
      action: "seed the top half of the list first and hold paid posts until the ugc rate confirms; re-run with a higher ugc rate estimate for the vetted subset",
    },
    pay_direct: {
      money_note: "influencer seeding roi: gifted units plus a low ugc rate push the seeded CAC to or above a paid post - paying for guaranteed posts is the cheaper contract here",
      headline: `pay_direct: seeding ${influencers} influencers costs ${seeding_cost.toFixed(2)} USD for ${expected_conversions} expected customers (CAC ${cac_seed} USD) vs ${cac_paid_post} USD per paid-post customer at ${ltv} USD LTV`,
      action: "book the paid posts; revisit seeding only if unit cost drops or the ugc rate rises above the breakeven rate",
    },
  };

  return {
    seeding_cost,
    expected_ugc_posts,
    impressions,
    expected_conversions,
    cac_seed,
    cac_paid_post,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const influencerSeedingRoiTool = {
  slug: "x402-influencer-seeding-roi",
  path: "/api/x402/x402-influencer-seeding-roi",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Influencer Seeding ROI",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-influencer-seeding-roi prices product seeding vs paid influencer posts: gift unit_cost_usd to influencers_seeded creators, ugc_rate_pct post organically at ugc_impressions_avg impressions each, converting at conversion_per_1k_impressions per 1k. Returns seeding_cost, expected_ugc_posts, impressions, expected_conversions, cac_seed, cac_paid_post, seed_first / seed_strategic / pay_direct. Pure math, no network. $0.002 on Base. Params: influencers_seeded= (required).",
  params: {
    influencers_seeded: { description: "influencers gifted product, required, integer >= 1" },
    unit_cost_usd: { description: "cost per gifted unit incl shipping in USD, default 45" },
    ugc_rate_pct: { description: "share of seeded influencers expected to post, percent, default 20" },
    ugc_impressions_avg: { description: "average impressions per organic post, default 4000" },
    conversion_per_1k_impressions: { description: "conversions per 1000 impressions, default 1.2" },
    paid_post_cost_usd: { description: "fee per paid influencer post in USD, default 800" },
    ltv_usd: { description: "customer lifetime value in USD, default 120" },
  },
  required: ["influencers_seeded"],
  exampleQuery: {
    influencers_seeded: "60",
    unit_cost_usd: "45",
    ugc_rate_pct: "20",
    ugc_impressions_avg: "4000",
    conversion_per_1k_impressions: "1.2",
    paid_post_cost_usd: "800",
    ltv_usd: "120",
  },
  outputSchema: {
    type: "object",
    properties: {
      seeding_cost: { type: "number" },
      expected_ugc_posts: { type: "number" },
      impressions: { type: "number" },
      expected_conversions: { type: "number" },
      cac_seed: { type: "number" },
      cac_paid_post: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["seeding_cost", "expected_ugc_posts", "impressions", "expected_conversions", "cac_seed", "cac_paid_post", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "seeding_cost": 2700,
      "expected_ugc_posts": 12,
      "impressions": 48000,
      "expected_conversions": 57.6,
      "cac_seed": 46.875,
      "cac_paid_post": 166.6667,
      "verdict": "seed_first",
      "money_note": "influencer seeding roi: each seeded customer costs under half a paid-post acquisition - gifting units is rounding-error money next to paid post fees, so seed the list first",
      "headline": "seed_first: seeding 60 influencers costs 2700.00 USD for 57.6 expected customers (CAC 46.875 USD) vs 166.6667 USD per paid-post customer at 120 USD LTV",
      "action": "seed the full list now and track ugc posts per parcel; re-run with your measured ugc rate once the first wave posts"
    },
  validate(q) {
    if (q?.influencers_seeded === undefined || String(q.influencers_seeded).trim() === "") return { ok: false, error: "INFLUENCERS_SEEDED_REQUIRED" };
    const influencers = Number(q.influencers_seeded);
    if (!Number.isInteger(influencers) || influencers < 1) return { ok: false, error: "INFLUENCERS_SEEDED_INVALID (INTEGER >= 1)" };
    const unitRaw = q.unit_cost_usd;
    if (unitRaw !== undefined && String(unitRaw).trim() !== "") {
      const unit = Number(unitRaw);
      if (!Number.isFinite(unit) || unit <= 0) return { ok: false, error: "UNIT_COST_USD_INVALID (POSITIVE NUMBER)" };
    }
    const rateRaw = q.ugc_rate_pct;
    if (rateRaw !== undefined && String(rateRaw).trim() !== "") {
      const rate = Number(rateRaw);
      if (!Number.isFinite(rate) || rate <= 0 || rate > 100) return { ok: false, error: "UGC_RATE_PCT_INVALID (NUMBER > 0 AND <= 100)" };
    }
    const imprRaw = q.ugc_impressions_avg;
    if (imprRaw !== undefined && String(imprRaw).trim() !== "") {
      const impr = Number(imprRaw);
      if (!Number.isFinite(impr) || impr <= 0) return { ok: false, error: "UGC_IMPRESSIONS_AVG_INVALID (POSITIVE NUMBER)" };
    }
    const convRaw = q.conversion_per_1k_impressions;
    if (convRaw !== undefined && String(convRaw).trim() !== "") {
      const conv = Number(convRaw);
      if (!Number.isFinite(conv) || conv <= 0) return { ok: false, error: "CONVERSION_PER_1K_IMPRESSIONS_INVALID (POSITIVE NUMBER)" };
    }
    const paidRaw = q.paid_post_cost_usd;
    if (paidRaw !== undefined && String(paidRaw).trim() !== "") {
      const paid = Number(paidRaw);
      if (!Number.isFinite(paid) || paid <= 0) return { ok: false, error: "PAID_POST_COST_USD_INVALID (POSITIVE NUMBER)" };
    }
    const ltvRaw = q.ltv_usd;
    if (ltvRaw !== undefined && String(ltvRaw).trim() !== "") {
      const ltv = Number(ltvRaw);
      if (!Number.isFinite(ltv) || ltv <= 0) return { ok: false, error: "LTV_USD_INVALID (POSITIVE NUMBER)" };
    }
    return { ok: true, value: {
      influencers_seeded: influencers,
      unit_cost_usd: unitRaw === undefined || String(unitRaw).trim() === "" ? 45 : Number(unitRaw),
      ugc_rate_pct: rateRaw === undefined || String(rateRaw).trim() === "" ? 20 : Number(rateRaw),
      ugc_impressions_avg: imprRaw === undefined || String(imprRaw).trim() === "" ? 4000 : Number(imprRaw),
      conversion_per_1k_impressions: convRaw === undefined || String(convRaw).trim() === "" ? 1.2 : Number(convRaw),
      paid_post_cost_usd: paidRaw === undefined || String(paidRaw).trim() === "" ? 800 : Number(paidRaw),
      ltv_usd: ltvRaw === undefined || String(ltvRaw).trim() === "" ? 120 : Number(ltvRaw),
    } };
  },
  async run(v) {
    return influencerSeedingRoi(v);
  },
};

export default influencerSeedingRoiTool;
