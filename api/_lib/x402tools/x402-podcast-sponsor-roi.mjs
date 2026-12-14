// x402-podcast-sponsor-roi: before an agent budgeting growth spend signs a
// podcast sponsorship, price it like the ad CPM math it is - monthly cost from
// listens and CPM, attributed signups from conversion rate, minus the share of
// listeners who never use the promo code (leak), then true CAC vs listener LTV.
// One call answers "should this deal be signed, renegotiated, or passed":
// sponsor_fits / negotiate_rate / pass_sponsor. Pure math, no network.
// $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export function sponsorVerdict(cac, ltv_usd) {
  if (cac < ltv_usd / 3) return "sponsor_fits";
  if (cac < ltv_usd) return "negotiate_rate";
  return "pass_sponsor";
}

export function podcastSponsorRoi({ listens_per_episode, cpm_usd, episodes_per_month, conversion_rate_pct, ltv_usd, promo_code_leak_pct } = {}) {
  const listens = Number(listens_per_episode);
  const cpm = Number(cpm_usd);
  const episodes = Number(episodes_per_month) || 4;
  const conversionNum = Number(conversion_rate_pct);
  const conversion = Number.isFinite(conversionNum) ? conversionNum : 0.5;
  const ltv = Number(ltv_usd) || 180;
  const leak = Number(promo_code_leak_pct) || 0;

  const impressions = listens * episodes;
  const monthly_cost = r2((impressions * cpm) / 1000);
  const attributed_signups = r4((impressions * conversion) / 100);
  const leaked_signups = r4((attributed_signups * leak) / 100);
  const true_signups = r4(attributed_signups - leaked_signups);
  const cac = true_signups > 0 ? r2(monthly_cost / true_signups) : 0;
  const fits = true_signups > 0 && sponsorVerdict(cac, ltv) === "sponsor_fits";
  const verdict = true_signups > 0 ? sponsorVerdict(cac, ltv) : "pass_sponsor";

  const copy = {
    sponsor_fits: {
      money_note: "podcast sponsor roi: even after promo-code leak the true CAC sits under a third of listener LTV - the CPM is cheap against what a converted listener is worth, so the math says sign",
      headline: `sponsor_fits: ${impressions.toLocaleString("en-US")} impressions cost ${monthly_cost.toFixed(2)} USD/month, ${true_signups} true signups after ${leak}% promo leak - CAC ${cac.toFixed(2)} USD vs LTV ${ltv.toFixed(2)} USD (under ltv/3)`,
      action: "sign at the quoted CPM; re-run with the show's real promo-code redemption rate if you can measure it, since leak is the one number hosts usually overstate",
    },
    negotiate_rate: {
      money_note: "podcast sponsor roi: the deal still pays back inside listener LTV but eats over a third of it per signup - the rate card is the problem, not the audience, so push the CPM or ask for mid-roll placement",
      headline: `negotiate_rate: ${impressions.toLocaleString("en-US")} impressions cost ${monthly_cost.toFixed(2)} USD/month, ${true_signups} true signups after ${leak}% promo leak - CAC ${cac.toFixed(2)} USD vs LTV ${ltv.toFixed(2)} USD (payback but over ltv/3)`,
      action: "counter with a lower CPM, a multi-episode discount, or a CPA-style floor before signing; re-run at the negotiated rate to confirm it crosses under ltv/3",
    },
    pass_sponsor: {
      money_note: true_signups <= 0
        ? "podcast sponsor roi: at this conversion rate zero true signups survive the promo-code leak, so CAC cannot even be computed - do not sign against claimed listens alone"
        : "podcast sponsor roi: true CAC meets or exceeds full listener LTV at this CPM - the show cannot pay for itself even with perfect retention, so pass",
      headline: true_signups <= 0
        ? `pass_sponsor: ${impressions.toLocaleString("en-US")} impressions cost ${monthly_cost.toFixed(2)} USD/month but 0 true signups survive the ${leak}% promo leak at ${conversion}% conversion - CAC undefined vs LTV ${ltv.toFixed(2)} USD`
        : `pass_sponsor: ${impressions.toLocaleString("en-US")} impressions cost ${monthly_cost.toFixed(2)} USD/month, ${true_signups} true signups after ${leak}% promo leak - CAC ${cac.toFixed(2)} USD vs LTV ${ltv.toFixed(2)} USD (cac >= ltv)`,
      action: "pass this show or demand performance pricing; re-run only if the host drops the CPM enough that true CAC lands under ltv/3",
    },
  };

  const chosen = verdict === "sponsor_fits" || fits ? copy.sponsor_fits : copy[verdict];

  return {
    monthly_cost,
    impressions,
    attributed_signups,
    leaked_signups,
    true_signups,
    cac,
    verdict,
    money_note: chosen.money_note,
    headline: chosen.headline,
    action: chosen.action,
  };
}

// --- tool object ---

export const podcastSponsorRoiTool = {
  slug: "x402-podcast-sponsor-roi",
  path: "/api/x402/x402-podcast-sponsor-roi",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Podcast Sponsor ROI",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-podcast-sponsor-roi prices a podcast sponsorship before signing: monthly CPM cost, attributed signups, promo-code leak adjustment, true CAC vs listener LTV. Verdict sponsor_fits / negotiate_rate / pass_sponsor. Pure math, no network. $0.002 on Base. Params: listens_per_episode= (required), cpm_usd= (required), episodes_per_month=, conversion_rate_pct=, ltv_usd=, promo_code_leak_pct=.",
  params: {
    listens_per_episode: { description: "average listens per episode, required, integer >= 1" },
    cpm_usd: { description: "host's quoted cost per 1000 listens in USD, required, > 0" },
    episodes_per_month: { description: "sponsored episodes per month, default 4" },
    conversion_rate_pct: { description: "listen-to-signup conversion rate in %, default 0.5" },
    ltv_usd: { description: "average listener/customer lifetime value in USD, default 180" },
    promo_code_leak_pct: { description: "share of signups that never use the promo code (unattributed) in %, default 15" },
  },
  required: ["listens_per_episode", "cpm_usd"],
  exampleQuery: {
    listens_per_episode: "12000",
    cpm_usd: "22",
    episodes_per_month: "4",
    conversion_rate_pct: "0.5",
    ltv_usd: "180",
    promo_code_leak_pct: "15",
  },
  outputSchema: {
    type: "object",
    properties: {
      monthly_cost: { type: "number" },
      impressions: { type: "number" },
      attributed_signups: { type: "number" },
      leaked_signups: { type: "number" },
      true_signups: { type: "number" },
      cac: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["monthly_cost", "impressions", "attributed_signups", "leaked_signups", "true_signups", "cac", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "monthly_cost": 1056,
      "impressions": 48000,
      "attributed_signups": 240,
      "leaked_signups": 36,
      "true_signups": 204,
      "cac": 5.18,
      "verdict": "sponsor_fits",
      "money_note": "podcast sponsor roi: even after promo-code leak the true CAC sits under a third of listener LTV - the CPM is cheap against what a converted listener is worth, so the math says sign",
      "headline": "sponsor_fits: 48,000 impressions cost 1056.00 USD/month, 204 true signups after 15% promo leak - CAC 5.18 USD vs LTV 180.00 USD (under ltv/3)",
      "action": "sign at the quoted CPM; re-run with the show's real promo-code redemption rate if you can measure it, since leak is the one number hosts usually overstate"
    },
  validate(q) {
    if (q?.listens_per_episode === undefined || String(q.listens_per_episode).trim() === "") return { ok: false, error: "LISTENS_PER_EPISODE_REQUIRED" };
    const listens = Number(q.listens_per_episode);
    if (!Number.isInteger(listens) || listens < 1) return { ok: false, error: "LISTENS_PER_EPISODE_INVALID (INTEGER >= 1)" };
    if (q?.cpm_usd === undefined || String(q.cpm_usd).trim() === "") return { ok: false, error: "CPM_USD_REQUIRED" };
    const cpm = Number(q.cpm_usd);
    if (!Number.isFinite(cpm) || cpm <= 0) return { ok: false, error: "CPM_USD_INVALID (POSITIVE NUMBER)" };
    const episodesRaw = q.episodes_per_month;
    if (episodesRaw !== undefined && String(episodesRaw).trim() !== "") {
      const episodes = Number(episodesRaw);
      if (!Number.isInteger(episodes) || episodes < 1) return { ok: false, error: "EPISODES_PER_MONTH_INVALID (INTEGER >= 1)" };
    }
    const conversionRaw = q.conversion_rate_pct;
    if (conversionRaw !== undefined && String(conversionRaw).trim() !== "") {
      const conversion = Number(conversionRaw);
      if (!Number.isFinite(conversion) || conversion < 0) return { ok: false, error: "CONVERSION_RATE_PCT_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const ltvRaw = q.ltv_usd;
    if (ltvRaw !== undefined && String(ltvRaw).trim() !== "") {
      const ltv = Number(ltvRaw);
      if (!Number.isFinite(ltv) || ltv <= 0) return { ok: false, error: "LTV_USD_INVALID (POSITIVE NUMBER)" };
    }
    const leakRaw = q.promo_code_leak_pct;
    if (leakRaw !== undefined && String(leakRaw).trim() !== "") {
      const leak = Number(leakRaw);
      if (!Number.isFinite(leak) || leak < 0 || leak > 100) return { ok: false, error: "PROMO_CODE_LEAK_PCT_INVALID (NUMBER 0..100)" };
    }
    return { ok: true, value: {
      listens_per_episode: listens,
      cpm_usd: cpm,
      episodes_per_month: episodesRaw === undefined || String(episodesRaw).trim() === "" ? 4 : Number(episodesRaw),
      conversion_rate_pct: conversionRaw === undefined || String(conversionRaw).trim() === "" ? 0.5 : Number(conversionRaw),
      ltv_usd: ltvRaw === undefined || String(ltvRaw).trim() === "" ? 180 : Number(ltvRaw),
      promo_code_leak_pct: leakRaw === undefined || String(leakRaw).trim() === "" ? 15 : Number(leakRaw),
    } };
  },
  async run(v) {
    return podcastSponsorRoi(v);
  },
};

export default podcastSponsorRoiTool;
