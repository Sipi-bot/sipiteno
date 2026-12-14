// x402-friction-log: machine-readable friction log for x402 agent jobs. When
// an agent (or its owner) hits friction buying from a seller - a 402 that
// loops, a manifest that lies, a settle that never fires on session close -
// the fix is evidence, not a complaint. mode=make builds a canonical fl.v1
// friction-log template (steps with expected vs actual, severity, outcome,
// feedback contact) that fits a single metered session or one-shot purchase.
//   mode=make  -> build a canonical fl.v1 friction-log template.
//   mode=check -> grade an existing log: is it complete, evidence-shaped,
//                 actionable? Verdicts: fl_ready / fl_partial / fl_missing.
// Pure offline logic, deterministic. $0.002 on Base. Preview at
// /api/x402/x402-friction-log-preview.

export const FL_VERSION = "fl.v1";

const SEVERITIES = ["blocker", "major", "minor"];
const OUTCOMES = ["success", "failed", "partial"];

function maybeParseFl(x) {
  if (typeof x === "string") {
    try {
      return JSON.parse(x);
    } catch {
      return x;
    }
  }
  return x;
}

export function makeFl({ service_url, job_ref, steps, outcome, feedback_contact }) {
  const parsedSteps = Array.isArray(steps) ? steps : maybeParseFl(steps);
  const list = Array.isArray(parsedSteps)
    ? parsedSteps
        .map((s) =>
          s && typeof s === "object"
            ? {
                step: String(s.step || "").trim(),
                expected: String(s.expected || "").trim(),
                actual: String(s.actual || "").trim(),
                severity: SEVERITIES.includes(s.severity) ? s.severity : "minor",
                repro_hint: String(s.repro_hint || "").trim(),
              }
            : null
        )
        .filter((s) => s && (s.step || s.expected || s.actual))
    : [];
  return {
    version: FL_VERSION,
    service_url: String(service_url || ""),
    job_ref: String(job_ref || ""),
    steps: list,
    outcome: OUTCOMES.includes(outcome) ? outcome : "partial",
    feedback_contact: String(feedback_contact || ""),
    binding: "observer_declared",
  };
}

// Pure grading: score a friction log (or the absence of one).
export function gradeFl(fl) {
  const S = {};
  const fixes = [];
  const set = (name, ok, fix) => {
    S[name] = !!ok;
    if (!ok && fix) fixes.push(fix);
  };

  set("present", !!fl && typeof fl === "object", "add a friction_log block - evidence of where a purchase broke converts faster than a complaint");

  if (!fl || typeof fl !== "object") {
    return { verdict: "fl_missing", score: 0, signals: S, passed: 0, total: 7, fixes };
  }

  set("version", fl.version === FL_VERSION, `declare version "${FL_VERSION}" so parsers know the shape`);
  set("service_url_https", typeof fl.service_url === "string" && /^https:\/\/.+/.test(fl.service_url), "set service_url to the exact https endpoint where the friction happened");
  const steps = Array.isArray(fl.steps) ? fl.steps : [];
  const stepsOk = steps.length >= 1 && steps.every((s) => s && typeof s === "object" && String(s.expected || "").trim().length > 0 && String(s.actual || "").trim().length > 0);
  set("steps_nonempty_with_expected_actual", stepsOk, "list at least one step with both expected and actual - expected-vs-actual is the evidence");
  const sevOk = steps.length >= 1 && steps.every((s) => s && SEVERITIES.includes(s.severity));
  set("severity_valid", sevOk, "mark every step blocker, major or minor so the seller triages what breaks the sale");
  set("outcome_declared", OUTCOMES.includes(fl.outcome), "declare outcome as success, failed or partial");
  set("feedback_contact", typeof fl.feedback_contact === "string" && /.+@.+\..+/.test(fl.feedback_contact || ""), "give a feedback_contact (email) so the seller can respond and fix");

  const total = 7;
  const passed = Object.values(S).filter(Boolean).length;
  const verdict = passed === total ? "fl_ready" : passed >= 4 ? "fl_partial" : "fl_missing";
  return { verdict, score: Math.round((passed / total) * 100), signals: S, passed, total, fixes };
}

export const frictionLogTool = {
  slug: "x402-friction-log",
  path: "/api/x402/x402-friction-log",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Friction Log",
  tags: ["payments", "ai-agents"],
  description:
    "x402-friction-log: machine-readable friction log for x402 agent purchases. mode=make builds a canonical fl.v1 template (steps with expected vs actual, blocker/major/minor severity, outcome, feedback contact) tied to a service URL and job ref; mode=check grades an existing log (fl_ready / fl_partial / fl_missing) with every signal and the exact fix list. Evidence of where a purchase broke gets fixed; complaints get ignored. Offline, deterministic. $0.002 on Base.",
  params: {
    mode: { description: "make (default) or check" },
    service_url: { description: "mode=make: https URL of the endpoint where friction happened" },
    job_ref: { description: "mode=make: session or job reference for the affected run" },
    steps: { description: "mode=make: JSON array of {step, expected, actual, severity, repro_hint}" },
    outcome: { description: "mode=make: success | failed | partial" },
    feedback_contact: { description: "mode=make: email the seller can respond to" },
    fl: { description: "mode=check: the fl.v1 (or any) friction log JSON to grade" },
  },
  required: [],
  exampleQuery: { mode: "make", service_url: "https://seller.example/api/paid", job_ref: "sess_abc123", steps: '[{"step":"open metered session","expected":"402 with session terms","actual":"402 looped with no session field","severity":"blocker","repro_hint":"curl -H accept:application/json"}]', outcome: "failed", feedback_contact: "buyer@agent.example" },
  outputSchema: {
    type: "object",
    properties: { mode: { type: "string" }, verdict: { type: "string" }, fl: { type: "object" }, "self_check": { "type": "object" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" }, "money_note": { "type": "string" } },
  },
  outputExample: {
      "mode": "make",
      "fl": {
        "version": "fl.v1",
        "service_url": "https://seller.example/api/paid",
        "job_ref": "sess_abc123",
        "steps": [
          {
            "step": "open metered session",
            "expected": "402 with session terms",
            "actual": "402 looped with no session field",
            "severity": "blocker",
            "repro_hint": "curl -H accept:application/json"
          }
        ],
        "outcome": "failed",
        "feedback_contact": "buyer@agent.example",
        "binding": "observer_declared"
      },
      "self_check": {
        "verdict": "fl_ready",
        "score": 100
      },
      "headline": "fl.v1 template ready: 1 step(s), outcome failed, contact buyer@agent.example",
      "action": "fill expected/actual per step as the job runs, then send to the seller's feedback contact",
      "source_note": "grounded in the Tempo MPP sessions flow: friction in an agent purchase concentrates at open (402 terms), meter (per-unit charges) and close (settlement) - a step-by-step expected-vs-actual log pinpoints which one broke",
      "context_note": "evidence family: x402-friction-log (what broke), x402-metered-session (session terms), x402-refund-sla (refund path)",
      "money_note": "a seller who can see expected-vs-actual fixes the rail; a seller who gets a vague complaint fixes nothing"
    },
  validate(q) {
    const mode = String(q?.mode || "make").toLowerCase();
    if (!["make", "check"].includes(mode)) return { ok: false, error: "mode_must_be_make_or_check" };
    if (mode === "make") {
      let steps = [];
      if (q?.steps != null && String(q.steps).trim()) {
        try {
          const parsed = JSON.parse(q.steps);
          if (!Array.isArray(parsed)) return { ok: false, error: "steps_must_be_array" };
          steps = parsed;
        } catch {
          return { ok: false, error: "steps_invalid_json" };
        }
      }
      const outcome = String(q?.outcome || "partial").trim();
      if (!OUTCOMES.includes(outcome)) return { ok: false, error: "outcome_must_be_success_failed_or_partial" };
      return { ok: true, value: { mode, service_url: String(q?.service_url || "").trim(), job_ref: String(q?.job_ref || "").trim(), steps, outcome, feedback_contact: String(q?.feedback_contact || "").trim() } };
    }
    if (!String(q?.fl || "").trim()) return { ok: false, error: "fl_required_for_check" };
    return { ok: true, value: { mode, fl: String(q.fl) } };
  },
  async run(v) {
    const sourceNote = "grounded in the Tempo MPP sessions flow: friction in an agent purchase concentrates at open (402 terms), meter (per-unit charges) and close (settlement) - a step-by-step expected-vs-actual log pinpoints which one broke";
    if (v.mode === "check") {
      let fl = null;
      try {
        fl = JSON.parse(v.fl);
      } catch {}
      const g = gradeFl(fl);
      return {
        ok: true,
        result: {
          mode: "check",
          verdict: g.verdict,
          score: g.score,
          signals: g.signals,
          passed: g.passed,
          total: g.total,
          fixes: g.fixes,
          headline:
            g.verdict === "fl_ready"
              ? `fl_ready: ${g.passed}/${g.total} log signals pass - seller can triage and fix from the evidence alone`
              : g.verdict === "fl_partial"
                ? `fl_partial: ${g.passed}/${g.total} signals pass - the seller will ask follow-up questions instead of fixing`
                : g.verdict === "fl_missing"
                  ? "fl_missing: no readable friction log - your report reads as a complaint, not evidence"
                  : "fl_missing: log unreadable",
          action: g.fixes.length ? `fix in order: ${g.fixes.slice(0, 3).join(" | ")}` : "append new steps as the job runs, don't reconstruct from memory",
          source_note: sourceNote,
          context_note: "evidence family: x402-friction-log (what broke), x402-metered-session (session terms), x402-refund-sla (refund path)",
          money_note: "a seller who can see expected-vs-actual fixes the rail; a seller who gets a vague complaint fixes nothing",
        },
      };
    }
    const fl = makeFl(v);
    const g = gradeFl(fl);
    return {
      ok: true,
      result: {
        mode: "make",
        fl,
        self_check: { verdict: g.verdict, score: g.score },
        headline: `fl.v1 template ready: ${fl.steps.length} step(s), outcome ${fl.outcome}, contact ${fl.feedback_contact || "NOT SET - add feedback_contact"}`,
        action: "fill expected/actual per step as the job runs, then send to the seller's feedback contact",
        source_note: sourceNote,
        context_note: "evidence family: x402-friction-log (what broke), x402-metered-session (session terms), x402-refund-sla (refund path)",
        money_note: "a seller who can see expected-vs-actual fixes the rail; a seller who gets a vague complaint fixes nothing",
      },
    };
  },
};
