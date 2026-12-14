// x402-nps: net promoter score from survey counts, plus the mix behind it
// and the exact move that lifts you into the next band. Score = percent
// promoters minus percent detractors, from -100 to +100. Under 0 means
// more customers would warn people away than recommend you: churn is
// winning, fix the product before spending on growth. Offline arithmetic.
// Send promoters=, passives=, detractors=. $0.002 USDC on Base. Preview at
// /api/x402/x402-nps-preview.

const r2 = (x) => Math.round(x * 100) / 100;

export const npsTool = {
  slug: "x402-nps",
  path: "/api/x402/x402-nps",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno NPS",
  tags: ["saas", "customer", "retention"],
  description: "Net promoter score from raw survey counts: promoters minus detractors as a percent of all answers, from -100 to +100, with the promoter, passive, and detractor mix, a verdict band (70+ world-class, 50-69 excellent, 30-49 good, 0-29 needs work, under 0 churn is winning), the exact number of detractors you would need to move to passives or promoters to reach the next band up, and what to do at this score. Works with any survey size. $0.002 USDC on Base. Preview at /api/x402/x402-nps-preview.",
  params: {
    promoters: { description: "survey answers scoring 9 or 10, whole number" },
    passives: { description: "survey answers scoring 7 or 8, whole number" },
    detractors: { description: "survey answers scoring 0 to 6, whole number" },
  },
  required: ["promoters", "passives", "detractors"],
  exampleQuery: { promoters: "60", passives: "80", detractors: "40" },
  outputSchema: { type: "object", properties: { nps: { type: "number" }, "band": { "type": "string" }, "mix_pct": { "type": "object" }, "ratio_promoters_to_detractors": { "type": "number" }, "detractors_to_move_for_next_band": { "type": "number" }, "next_band_threshold": { "type": "number" }, "sample_size": { "type": "number" }, "money_note": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "nps": 11.11,
      "band": "needs work",
      "mix_pct": {
        "promoters": 33.33,
        "passives": 44.44,
        "detractors": 22.22
      },
      "ratio_promoters_to_detractors": 1.5,
      "detractors_to_move_for_next_band": 34,
      "next_band_threshold": 30,
      "sample_size": 180,
      "money_note": "NPS 11.11: 33.33% promoters vs 22.22% detractors of 180 answers",
      "action": "needs work: a score of 11.11 means word of mouth is roughly neutral, so growth depends on paid channels while your product quietly leaks trust; move detractors to passives by fixing the top complaint (see the exact count above), and ask your happiest users for referrals to compound the good half of the mix"
    },
  validate(q) {
    const out = {};
    for (const k of ["promoters", "passives", "detractors"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0 || !Number.isInteger(v)) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (out.promoters + out.passives + out.detractors === 0) return { ok: false, error: "total_zero" };
    if (out.promoters + out.passives + out.detractors > 1000000) return { ok: false, error: "total_too_large" };
    return { ok: true, value: out };
  },
  async run(v) {
    const total = v.promoters + v.passives + v.detractors;
    const pctP = r2((v.promoters / total) * 100);
    const pctD = r2((v.detractors / total) * 100);
    const pctN = r2((v.passives / total) * 100);
    const nps = r2(pctP - pctD);
    const bands = [
      [70, "world-class"], [50, "excellent"], [30, "good"], [0, "needs work"],
    ];
    let band = "churn is winning";
    let nextThreshold = null;
    for (const [t, name] of bands) {
      if (nps >= t) { band = name; break; }
      nextThreshold = t;
    }
    // detractors-to-passives needed to reach next band: NPS = (P*100 - (D-k)*100)/total >= t
    let detractorsToMove = null;
    if (nextThreshold !== null) {
      const need = Math.ceil(((nextThreshold * total) / 100 - v.promoters + v.detractors));
      detractorsToMove = Math.max(0, need);
    }
    let action;
    if (nps < 0) {
      action = `churn is winning: more customers would warn people away (${pctD}% detractors) than recommend you (${pctP}% promoters); do not buy growth now, every new customer walks into a leaky bucket, so interview the detractors this week, find the one broken promise behind most complaints, and fix it before spending another dollar on marketing`;
    } else if (nps < 30) {
      action = `needs work: a score of ${nps} means word of mouth is roughly neutral, so growth depends on paid channels while your product quietly leaks trust; move detractors to passives by fixing the top complaint (see the exact count above), and ask your happiest users for referrals to compound the good half of the mix`;
    } else if (nps < 50) {
      action = `good but not compounding: at ${nps} some customers recommend you but most stay silent; the lever is the passive middle (${pctN}% of answers), they like you but would not fight for you: ship one obvious improvement they ask for and ask them directly for reviews and referrals, because passives convert to promoters far cheaper than new customers convert at all`;
    } else if (nps < 70) {
      action = `excellent: at ${nps} your customers sell for you; formalize it, a referral program, case studies, testimonials on the pricing page, and keep the survey running monthly so a dip shows up before churn does; next milestone is the world-class line at 70, and you are ${r2(70 - nps)} points away`;
    } else {
      action = `world-class: at ${nps} you are above almost every company measured; protect it, raise prices with confidence because promoters tolerate price increases far better, and use this score as a sales asset on your site; the risk now is scale breaking what made you loved, so keep surveying every cohort, not just early adopters`;
    }
    return { ok: true, result: {
      nps,
      band,
      mix_pct: { promoters: pctP, passives: pctN, detractors: pctD },
      ratio_promoters_to_detractors: v.detractors > 0 ? r2(v.promoters / v.detractors) : null,
      detractors_to_move_for_next_band: detractorsToMove,
      next_band_threshold: nextThreshold,
      sample_size: total,
      money_note: `NPS ${nps}: ${pctP}% promoters vs ${pctD}% detractors of ${total} answers`,
      action,
    } };
  },
};
