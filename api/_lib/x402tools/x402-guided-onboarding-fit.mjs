// x402-guided-onboarding-fit: should a seller walk every new agent buyer
// through onboarding (concierge calls, guided setup) or ship self-serve docs?
// Guided labor cost versus the activation value it adds and a verdict,
// returning go_guided / hybrid_tier / go_self_serve.

const round2 = (n) => Math.round(n * 100) / 100;

function guidedOnboardingFit(v) {
  const guided_cost_usd = round2(v.signups_month * v.guided_minutes_per_signup / 60 * v.ops_usd_hour);
  const extra_activations = Math.round(v.signups_month * v.activation_uplift_pct / 100);
  const extra_value_usd = round2(extra_activations * v.value_per_activation_usd);
  let verdict;
  if (extra_value_usd > 2 * guided_cost_usd) verdict = "go_guided";
  else if (guided_cost_usd > extra_value_usd) verdict = "go_self_serve";
  else verdict = "hybrid_tier";
  const copy = {
    go_guided: {
      money_note:
        "guided onboarding fit: the activation value a human walk-through adds runs at least twice its labor cost - concierge onboarding prints money at your volume",
      action:
        "offer guided onboarding to every new agent buyer, script it tight so minutes per signup fall, and re-run this tool monthly as signups scale",
    },
    hybrid_tier: {
      money_note:
        "guided onboarding fit: guided cost and activation value land within 2x of each other - guide the buyers who matter, let the rest self-serve",
      action:
        "gate guided onboarding to high-intent or high-value signups, publish strong self-serve docs for everyone else, and re-run this tool with real activation data",
    },
    go_self_serve: {
      money_note:
        "guided onboarding fit: the walk-through labor costs more than the activation value it adds - at your volume, humans in onboarding are a tax on growth",
      action:
        "invest in self-serve docs and sandbox playbooks instead, keep guided calls as a paid concierge upsell, and re-run this tool when signups or activation values shift",
    },
  };
  const headline = `guided onboarding fit: walking ${v.signups_month} signups/month through onboarding costs ${guided_cost_usd} USD in labor; a ${v.activation_uplift_pct}% activation uplift adds ${extra_value_usd} USD in activation value`;
  return {
    guided_cost_usd,
    extra_activations,
    extra_value_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "guided_cost_usd = signups_month * guided_minutes_per_signup/60 * ops_usd_hour; extra_activations = round(signups_month * activation_uplift_pct/100); extra_value_usd = extra_activations * value_per_activation_usd; verdict = go_guided if extra_value_usd > 2*guided_cost_usd, go_self_serve if guided_cost_usd > extra_value_usd, else hybrid_tier.",
  };
}

export const guidedOnboardingFitTool = {
  slug: "x402-guided-onboarding-fit",
  path: "/api/x402/x402-guided-onboarding-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Guided Onboarding Fit",
  tags: ["developer-tools", "growth", "cost"],
  description:
    "x402-guided-onboarding-fit: should a seller walk every new agent buyer through onboarding or ship self-serve docs? Guided labor cost versus the activation value it adds and a verdict, returning go_guided / hybrid_tier / go_self_serve. Params: signups_month=, guided_minutes_per_signup=, ops_usd_hour=, activation_uplift_pct=, value_per_activation_usd= (required). Deterministic math, no account, $0.002 on Base.",
  params: {
    signups_month: { description: "new agent buyer signups per month, integer, required" },
    guided_minutes_per_signup: { description: "minutes of guided setup per signup, required" },
    ops_usd_hour: { description: "USD hourly cost of the team running onboarding, required" },
    activation_uplift_pct: { description: "extra activations guided onboarding produces versus self-serve, 0-100, required" },
    value_per_activation_usd: { description: "USD monthly value of one activated buyer, required" },
  },
  required: [
    "signups_month",
    "guided_minutes_per_signup",
    "ops_usd_hour",
    "activation_uplift_pct",
    "value_per_activation_usd",
  ],
  exampleQuery: {
    signups_month: "150",
    guided_minutes_per_signup: "45",
    ops_usd_hour: "40",
    activation_uplift_pct: "40",
    value_per_activation_usd: "25",
  },
  outputSchema: {
    type: "object",
    properties: {
      guided_cost_usd: { type: "number" },
      extra_activations: { type: "number" },
      extra_value_usd: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["verdict", "extra_value_usd"],
  },
  outputExample: {
    guided_cost_usd: 4500,
    extra_activations: 60,
    extra_value_usd: 1500,
    verdict: "go_self_serve",
    money_note:
      "guided onboarding fit: the walk-through labor costs more than the activation value it adds - at your volume, humans in onboarding are a tax on growth",
    headline:
      "guided onboarding fit: walking 150 signups/month through onboarding costs 4500 USD in labor; a 40% activation uplift adds 1500 USD in activation value",
    action:
      "invest in self-serve docs and sandbox playbooks instead, keep guided calls as a paid concierge upsell, and re-run this tool when signups or activation values shift",
    formula_note:
      "guided_cost_usd = signups_month * guided_minutes_per_signup/60 * ops_usd_hour; extra_activations = round(signups_month * activation_uplift_pct/100); extra_value_usd = extra_activations * value_per_activation_usd; verdict = go_guided if extra_value_usd > 2*guided_cost_usd, go_self_serve if guided_cost_usd > extra_value_usd, else hybrid_tier.",
  },
  validate(q) {
    const signups_month = Number(q?.signups_month);
    if (!Number.isInteger(signups_month) || signups_month < 0) return { ok: false, error: "SIGNUPS_MONTH_INVALID (integer >= 0)" };
    const guided_minutes_per_signup = Number(q?.guided_minutes_per_signup);
    if (!Number.isFinite(guided_minutes_per_signup) || guided_minutes_per_signup < 0) return { ok: false, error: "GUIDED_MINUTES_PER_SIGNUP_INVALID (number >= 0)" };
    const ops_usd_hour = Number(q?.ops_usd_hour);
    if (!Number.isFinite(ops_usd_hour) || ops_usd_hour < 0) return { ok: false, error: "OPS_USD_HOUR_INVALID (number >= 0)" };
    const activation_uplift_pct = Number(q?.activation_uplift_pct);
    if (!Number.isFinite(activation_uplift_pct) || activation_uplift_pct < 0 || activation_uplift_pct > 100) return { ok: false, error: "ACTIVATION_UPLIFT_PCT_INVALID (number 0-100)" };
    const value_per_activation_usd = Number(q?.value_per_activation_usd);
    if (!Number.isFinite(value_per_activation_usd) || value_per_activation_usd < 0) return { ok: false, error: "VALUE_PER_ACTIVATION_USD_INVALID (number >= 0)" };
    return {
      ok: true,
      value: {
        signups_month,
        guided_minutes_per_signup,
        ops_usd_hour,
        activation_uplift_pct,
        value_per_activation_usd,
      },
    };
  },
  run(v) {
    const check = guidedOnboardingFitTool.validate(v);
    if (!check.ok) throw new Error(check.error);
    return guidedOnboardingFit(check.value);
  },
};
