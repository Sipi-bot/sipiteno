// x402-ai-act-disclosure-fit: on 2 December 2026 two more EU AI Act
// provisions started to apply - machine-readable marking for generative
// systems already on the market and new transparency obligations. Sellers
// of AI-powered APIs and agent services that reach EU users now carry
// concrete disclosure duties: machine-readable markers on AI output,
// disclosure that content is AI-generated, and human-oversight evidence.
// This tool turns those obligations into a scoped checklist for one
// service: in or out of scope, which obligations bite, and the cheapest
// compliant path. News -> product lane from the December 2026
// agentic-economy sweep. Deterministic checklist, no account, $0.002
// on Base.

const round2 = (n) => Math.round(n * 100) / 100;

function aiActDisclosureFit(v) {
  const in_scope = v.serves_eu_users === "yes" && v.ai_generated_content === "yes";
  const is_consumer = v.direct_to_consumer === "yes";
  const oversight = v.human_review_pct;

  if (!in_scope) {
    return {
      in_scope: false,
      verdict: v.serves_eu_users === "no" ? "not_in_scope_no_eu_users" : "not_in_scope_no_ai_content",
      obligations: [],
      compliance_cost_usd_month: 0,
      money_note:
        v.serves_eu_users === "no"
          ? "AI Act disclosure: you serve no EU users, so the 2 December 2026 marking and transparency duties do not bite your service - keep geo-evidence in case that changes"
          : "AI Act disclosure: your output is not AI-generated, so the marking duty does not apply - re-check if you add generative features",
      headline: `AI Act disclosure: service is out of scope (${v.serves_eu_users === "no" ? "no EU users" : "no AI-generated content"}) - zero compliance drag`,
      action: v.serves_eu_users === "no"
        ? "keep EU traffic evidence per month, re-run this tool before listing your tool on EU-facing catalogs"
        : "re-run this tool the moment you ship any generative output field",
      formula_note:
        "in_scope = serves_eu_users == yes and ai_generated_content == yes; out-of-scope -> zero obligations. In scope: machine-readable marking always required since 2 Dec 2026; user-facing disclosure required when direct_to_consumer == yes; human review strengthens the oversight file (weight scales with human_review_pct); compliance_cost_usd_month = 120 + 0.5 * human_review_pct for consumer services, 80 + 0.5 * human_review_pct otherwise.",
    };
  }

  const obligations = [
    "embed machine-readable markers on every AI-generated response (metadata or watermark) - in force since 2 Dec 2026",
    "keep generation logs linking each output to its model, version and prompt for audit",
  ];
  let compliance_cost_usd_month;
  let verdict;
  if (is_consumer) {
    obligations.push("disclose AI generation to end users in the product surface, not just in docs");
    obligations.push("publish a human-oversight statement with your review rate and escalation path");
    compliance_cost_usd_month = round2(120 + 0.5 * oversight);
    verdict = oversight >= 50 ? "consumer_full_with_oversight" : "consumer_full_gaps";
  } else {
    obligations.push("disclose AI generation in your API docs and manifest so buyers can meet their own duties");
    compliance_cost_usd_month = round2(80 + 0.5 * oversight);
    verdict = oversight >= 50 ? "b2b_full_with_oversight" : "b2b_marking_priority";
  }
  const money_note = oversight >= 50
    ? `AI Act disclosure: marking plus disclosure duties apply and your ${oversight}% human review rate is your strongest compliance asset - file it as oversight evidence and price the compliance drag ($${compliance_cost_usd_month}/mo) into your per-call price`
    : `AI Act disclosure: marking and disclosure duties apply but your ${oversight}% human review rate is thin - lifting review to 50% is the cheapest way to harden your oversight file and de-risk EU sales`;
  const headline = `AI Act disclosure: in scope (EU users + AI content, ${is_consumer ? "consumer" : "B2B"}, review ${oversight}%) - ${obligations.length} obligations, est. $${compliance_cost_usd_month}/mo compliance drag - verdict ${verdict}`;
  return {
    in_scope: true,
    verdict,
    obligations,
    compliance_cost_usd_month,
    money_note,
    headline,
    action: oversight >= 50
      ? "document the marking pipeline once, reference it in your manifest, and charge for compliance as a feature on EU-heavy sales"
      : "raise human review toward 50% on AI output before scaling EU-facing distribution, then re-run this tool",
    formula_note:
      "in_scope = serves_eu_users == yes and ai_generated_content == yes; out-of-scope -> zero obligations. In scope: machine-readable marking always required since 2 Dec 2026; user-facing disclosure required when direct_to_consumer == yes; human review strengthens the oversight file (weight scales with human_review_pct); compliance_cost_usd_month = 120 + 0.5 * human_review_pct for consumer services, 80 + 0.5 * human_review_pct otherwise.",
  };
}

export const aiActDisclosureFitTool = {
  slug: "x402-ai-act-disclosure-fit",
  path: "/api/x402/x402-ai-act-disclosure-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 AI Act Disclosure Fit",
  tags: ["x402", "payments", "apis"],
  description:
    "x402-ai-act-disclosure-fit: since 2 Dec 2026 the EU AI Act requires machine-readable marking on generative output plus transparency duties - AI API sellers reaching EU users carry real obligations. Send serves_eu_users=yes|no, ai_generated_content=yes|no, direct_to_consumer=yes|no, human_review_pct= to get in/out-of-scope, the obligation checklist, estimated monthly compliance drag, and the cheapest compliant path. Deterministic checklist, no account, $0.002 on Base.",
  params: {
    serves_eu_users: { description: "does the service reach EU users, yes|no, required" },
    ai_generated_content: { description: "does the service output AI-generated content, yes|no, required" },
    direct_to_consumer: { description: "consumer-facing product or B2B API, yes|no, required" },
    human_review_pct: { description: "share of AI output with human review before delivery, percent, required" },
  },
  required: ["serves_eu_users", "ai_generated_content", "direct_to_consumer", "human_review_pct"],
  exampleQuery: {
    serves_eu_users: "yes",
    ai_generated_content: "yes",
    direct_to_consumer: "no",
    human_review_pct: "35",
  },
  outputSchema: {
    type: "object",
    properties: {
      in_scope: { type: "boolean" },
      verdict: { type: "string" },
      obligations: { type: "array", items: { type: "string" } },
      compliance_cost_usd_month: { type: "number" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["in_scope", "verdict", "obligations", "compliance_cost_usd_month", "money_note", "headline", "action", "formula_note"],
  },
  outputExample: {
    in_scope: true,
    verdict: "b2b_marking_priority",
    obligations: [
      "embed machine-readable markers on every AI-generated response (metadata or watermark) - in force since 2 Dec 2026",
      "keep generation logs linking each output to its model, version and prompt for audit",
      "disclose AI generation in your API docs and manifest so buyers can meet their own duties",
    ],
    compliance_cost_usd_month: 97.5,
    money_note:
      "AI Act disclosure: marking and disclosure duties apply but your 35% human review rate is thin - lifting review to 50% is the cheapest way to harden your oversight file and de-risk EU sales",
    headline:
      "AI Act disclosure: in scope (EU users + AI content, B2B, review 35%) - 3 obligations, est. $97.5/mo compliance drag - verdict b2b_marking_priority",
    action:
      "raise human review toward 50% on AI output before scaling EU-facing distribution, then re-run this tool",
    formula_note:
      "in_scope = serves_eu_users == yes and ai_generated_content == yes; out-of-scope -> zero obligations. In scope: machine-readable marking always required since 2 Dec 2026; user-facing disclosure required when direct_to_consumer == yes; human review strengthens the oversight file (weight scales with human_review_pct); compliance_cost_usd_month = 120 + 0.5 * human_review_pct for consumer services, 80 + 0.5 * human_review_pct otherwise.",
  },
  validate(q) {
    const yn = (k) => {
      const raw = q?.[k];
      if (raw === undefined || raw === "") return { ok: false, error: `missing_${k}`, hint: `send ${k}=yes or ${k}=no` };
      const s = String(raw).toLowerCase();
      if (s !== "yes" && s !== "no") return { ok: false, error: `bad_${k}`, hint: `${k} must be yes or no` };
      return { ok: true, n: s };
    };
    const eu = yn("serves_eu_users");
    if (!eu.ok) return eu;
    const ai = yn("ai_generated_content");
    if (!ai.ok) return ai;
    const dtc = yn("direct_to_consumer");
    if (!dtc.ok) return dtc;
    const raw = q?.human_review_pct;
    const hr = Number(raw);
    if (raw === undefined || raw === "" || !Number.isFinite(hr)) return { ok: false, error: "missing_human_review_pct", hint: "send human_review_pct= as a number" };
    if (hr < 0 || hr > 100) return { ok: false, error: "bad_human_review_pct", hint: "human_review_pct must be 0-100" };
    return {
      ok: true,
      value: {
        serves_eu_users: eu.n,
        ai_generated_content: ai.n,
        direct_to_consumer: dtc.n,
        human_review_pct: hr,
      },
    };
  },
  run(v) {
    return aiActDisclosureFit(v);
  },
};
