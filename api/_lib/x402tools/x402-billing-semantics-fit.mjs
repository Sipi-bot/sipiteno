// x402-billing-semantics-fit: which billing semantic fits your paid tool?
// News (2026-12-17, Treg, open-source "OpenRouter for agent tools"): a per-call
// billing engine splits cost semantics into per_call (charged on request),
// per_success (charged only on a delivered result, miss is free) and
// per_result (charged per returned row), with a reserve/settle/release state
// machine and a rule that status codes not the caller's fault (401, 402, 403,
// 405, 407, 408, 429) are never charged. Context (2026-12-16, Protocolis on
// ZeroClick): a web-task storefront that charges $0.10 only for a finished,
// page-verified task and $0 on failure - agents buy outcomes, not attempts.
// This tool grades which billing semantic a seller should charge with.
// Deterministic, offline, no network.
// News -> product lane from the 17 Dec 2026 agentic-economy sweep (sweep g).

const NEWS_ANCHORS = "news anchor (Treg, 2026-12-17): an open-source per-call billing engine for agent tools with per_call, per_success and per_result semantics, reserve/settle/release and a never-charge rule for caller-faultless status codes (401, 402, 403, 405, 407, 408, 429); context (Protocolis on ZeroClick, 2026-12-16): agents pay $0.10 only for a finished page-verified web task and $0 when it fails - agents buy outcomes, not attempts";

function billingSemanticsFit(v) {
  const flaky = v.failure_rate_pct >= 15;
  const variable = v.result_size_varies === 1;
  const verifiable = v.outcome_verifiable === 1;

  const checks = [
    {
      check: "outcome_verifiability",
      pass: verifiable,
      note: verifiable
        ? "success is machine-verifiable (a delivered row, a confirmed answer, a finished task) - the precondition for per_success billing"
        : "success is not machine-verifiable - you cannot promise miss-is-free without a way to prove a miss",
    },
    {
      check: "failure_rate_pressure",
      pass: !flaky,
      note: flaky
        ? `${v.failure_rate_pct}% failures - per_call billing transfers your failure cost to agents, and agent buyers reject or blacklist sellers whose bills include failures (Treg never forwards caller-faultless errors)`
        : `${v.failure_rate_pct}% failures - per_call billing is defensible because callers rarely pay for dead calls at this rate`,
    },
    {
      check: "result_size_shape",
      pass: variable,
      note: variable
        ? "result size varies call to call - per_result (per row, per record) matches cost to value"
        : "result size is fixed per call - per_result adds metering complexity with no fairness gain",
    },
    {
      check: "outcome_economy_fit",
      pass: verifiable || !flaky,
      note: verifiable || !flaky
        ? "your service shape supports a semantic agents trust"
        : "neither verifiable outcomes nor low failures - agents have no basis to trust any bill you issue",
    },
  ];

  let verdict, money_note, action;
  if (verifiable && flaky) {
    verdict = "per_success_charging";
    money_note = `${v.failure_rate_pct}% failures with verifiable outcomes - per_success (Treg's miss-is-free semantic, and Protocolis's $0-on-fail task pricing) is the only bill agents accept at this failure rate, and it converts reliability risk into a price premium you can charge on successes`;
    action = "charge only machine-verified successes, keep 4xx caller-fault errors chargeable, and publish the success definition in your listing so agents can budget in finished results";
  } else if (variable) {
    verdict = "per_result_charging";
    money_note = "result size varies - per_result (charged per returned row or record) matches what agents pay to what they get, the fairest semantic for variable outputs and the easiest to defend in listings";
    action = "price per delivered unit, cap the maximum charge per call in the 402 challenge, and never charge rows your own pipeline dropped";
  } else {
    verdict = "per_call_charging";
    money_note = `deterministic output and only ${v.failure_rate_pct}% failures - per_call is the simplest bill to reason about, and with this failure rate agents lose little accepting it`;
    action = "keep flat per-call pricing, document exactly what one call returns, and route caller-faultless failures (429, timeouts, upstream 5xx) through free retries instead of refunds";
  }

  const headline = `billing semantics: failures ${v.failure_rate_pct}%, variable ${variable ? "yes" : "no"}, verifiable ${verifiable ? "yes" : "no"} - verdict ${verdict}`;

  return {
    failure_rate_pct: v.failure_rate_pct,
    result_size_varies: variable,
    outcome_verifiable: verifiable,
    checks,
    verdict,
    money_note,
    action,
    headline,
    formula_note: `${NEWS_ANCHORS}. verdict priority: per_success_charging (verifiable outcomes and failure rate >= 15), per_result_charging (result size varies), per_call_charging (deterministic, low failures).`,
  };
}

export const x402BillingSemanticsFitTool = {
  slug: "x402-billing-semantics-fit",
  path: "/api/x402/x402-billing-semantics-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Billing Semantics Fit",
  tags: ["x402", "pricing", "apis"],
  description: "Use when you need to pick a billing semantic for a paid tool - Treg's engine (2026-12-17) splits tool billing into per_call, per_success and per_result and never charges caller-faultless errors; Protocolis bills $0.10 only for a finished verified task. Failure rate, result variability and outcome verifiability decide the accepted bill. Send failure_rate_pct=, result_size_varies=, outcome_verifiable= to x402-billing-semantics-fit. $0.002 on Base.",
  params: {
    failure_rate_pct: { description: "share of calls that fail or return nothing useful, percent, number, required" },
    result_size_varies: { description: "1 if the amount of returned data varies call to call, else 0, required" },
    outcome_verifiable: { description: "1 if success is machine-verifiable (delivered row, confirmed answer), else 0, required" },
  },
  required: ["failure_rate_pct", "result_size_varies", "outcome_verifiable"],
  exampleQuery: {
    failure_rate_pct: "22",
    result_size_varies: "0",
    outcome_verifiable: "1",
  },
  outputSchema: {
    type: "object",
    properties: {
      failure_rate_pct: { type: "number" },
      result_size_varies: { type: "boolean" },
      outcome_verifiable: { type: "boolean" },
      checks: { type: "array", items: { type: "object" } },
      verdict: { type: "string" },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["failure_rate_pct", "result_size_varies", "outcome_verifiable", "checks", "verdict", "money_note", "action", "headline", "formula_note"],
  },
  outputExample: {
    failure_rate_pct: 22,
    result_size_varies: false,
    outcome_verifiable: true,
    checks: [
      { check: "outcome_verifiability", pass: true, note: "success is machine-verifiable (a delivered row, a confirmed answer, a finished task) - the precondition for per_success billing" },
      { check: "failure_rate_pressure", pass: false, note: "22% failures - per_call billing transfers your failure cost to agents, and agent buyers reject or blacklist sellers whose bills include failures (Treg never forwards caller-faultless errors)" },
      { check: "result_size_shape", pass: false, note: "result size is fixed per call - per_result adds metering complexity with no fairness gain" },
      { check: "outcome_economy_fit", pass: true, note: "your service shape supports a semantic agents trust" },
    ],
    verdict: "per_success_charging",
    money_note: "22% failures with verifiable outcomes - per_success (Treg's miss-is-free semantic, and Protocolis's $0-on-fail task pricing) is the only bill agents accept at this failure rate, and it converts reliability risk into a price premium you can charge on successes",
    action: "charge only machine-verified successes, keep 4xx caller-fault errors chargeable, and publish the success definition in your listing so agents can budget in finished results",
    headline: "billing semantics: failures 22%, variable no, verifiable yes - verdict per_success_charging",
    formula_note: "news anchor (Treg, 2026-12-17): an open-source per-call billing engine for agent tools with per_call, per_success and per_result semantics, reserve/settle/release and a never-charge rule for caller-faultless status codes (401, 402, 403, 405, 407, 408, 429); context (Protocolis on ZeroClick, 2026-12-16): agents pay $0.10 only for a finished page-verified web task and $0 when it fails - agents buy outcomes, not attempts. verdict priority: per_success_charging (verifiable outcomes and failure rate >= 15), per_result_charging (result size varies), per_call_charging (deterministic, low failures).",
  },
  validate(q) {
    const num = (k, opts = {}) => {
      const raw = q?.[k];
      const n = Number(raw);
      if (raw === undefined || raw === "" || !Number.isFinite(n)) return { ok: false, error: `missing_${k}`, hint: `send ${k}= as a number` };
      if (opts.int && !Number.isInteger(n)) return { ok: false, error: `bad_${k}`, hint: `${k} must be an integer` };
      if (opts.min !== undefined && n < opts.min) return { ok: false, error: `bad_${k}`, hint: `${k} must be >= ${opts.min}` };
      if (opts.max !== undefined && n > opts.max) return { ok: false, error: `bad_${k}`, hint: `${k} must be <= ${opts.max}` };
      return { ok: true, n };
    };
    const fail = num("failure_rate_pct", { min: 0, max: 100 });
    if (!fail.ok) return fail;
    const varies = num("result_size_varies", { int: true, min: 0, max: 1 });
    if (!varies.ok) return varies;
    const verif = num("outcome_verifiable", { int: true, min: 0, max: 1 });
    if (!verif.ok) return verif;
    return { ok: true, value: { failure_rate_pct: fail.n, result_size_varies: varies.n, outcome_verifiable: verif.n } };
  },
  run(v) {
    return billingSemanticsFit(v);
  },
};
