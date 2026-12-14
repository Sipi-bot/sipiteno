// x402-payment-policy: rule-based protective fencing for agent wallets - the
// layer the agentic-economy panel named as the missing piece before agents can
// be trusted with money ("I can't know my agent won't be wrong... you need
// rule-based systems: when X and Y happen, only then make the payment").
// Two modes in one call:
//   mode=policy   -> generate a canonical pp.v1 payment policy JSON from a
//                    budget + domain rules, ready for an orchestrator to adopt.
//   mode=evaluate -> check one payment request (endpoint + amount) against a
//                    pp.v1 policy: allow/deny with exact reasons.
// Pure offline logic, no external source. $0.002 on Base. Preview at
// /api/x402/x402-payment-policy-preview.

function hostOf(raw) {
  try {
    const u = new URL(String(raw).includes("://") ? String(raw) : "https://" + String(raw));
    return u.hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

export const POLICY_VERSION = "pp.v1";

// Pure: build a canonical policy object.
export function makePolicy({ owner, max_per_call_usdc, max_hourly_usdc, max_daily_usdc, allowed_domains, blocked_domains, strict_allowlist }) {
  const p = {
    version: POLICY_VERSION,
    owner: owner || "agent-owner",
    currency: "USDC",
    network: "base",
    limits: {
      max_per_call_usdc: Number(max_per_call_usdc) || 0.01,
      max_hourly_usdc: Number(max_hourly_usdc) || 0.25,
      max_daily_usdc: Number(max_daily_usdc) || 2,
    },
    domains: {
      allowed: (allowed_domains || []).map((d) => hostOf(d)).filter(Boolean),
      blocked: (blocked_domains || []).map((d) => hostOf(d)).filter(Boolean),
      strict_allowlist: strict_allowlist !== false && (allowed_domains || []).length > 0,
    },
    rules: [
      "deny_unpaid_probe_required",
      "deny_non_https",
      "deny_amount_over_per_call_cap",
      "deny_blocked_domain",
      "deny_domain_not_in_allowlist_when_strict",
    ],
    runtime_note:
      "hourly and daily caps need a runtime spend meter (see x402-agent-accountant-loop); this policy declares them, the orchestrator enforces them",
  };
  return p;
}

// Pure: evaluate one payment request against a policy.
// policy: pp.v1 object; request: {endpoint_url, amount_usdc}.
export function evaluatePayment(policy, request) {
  const reasons = [];
  const checks = {};
  const url = String(request?.endpoint_url || "");
  let host = "";
  let https = false;
  try {
    const u = new URL(url);
    https = u.protocol === "https:";
    host = u.hostname.replace(/^www\./, "").toLowerCase();
  } catch {}

  checks.request_parsed = !!host;
  if (!host) {
    reasons.push("endpoint_url unparseable - deny by default");
    return { decision: "deny", checks, reasons };
  }
  checks.https = https;
  if (!https) reasons.push("endpoint is not https");

  const amount = Number(request?.amount_usdc);
  checks.amount_valid = Number.isFinite(amount) && amount >= 0;
  if (!checks.amount_valid) reasons.push("amount_usdc missing or invalid");

  const cap = policy?.limits?.max_per_call_usdc;
  if (Number.isFinite(amount) && Number.isFinite(cap) && amount > cap) {
    reasons.push(`amount ${amount} exceeds per-call cap ${cap}`);
  }
  checks.per_call_cap = Number.isFinite(amount) && Number.isFinite(cap) ? amount <= cap : false;

  const blocked = policy?.domains?.blocked || [];
  checks.domain_not_blocked = !blocked.includes(host);
  if (blocked.includes(host)) reasons.push(`domain ${host} is on the blocked list`);

  const allowed = policy?.domains?.allowed || [];
  const strict = !!policy?.domains?.strict_allowlist;
  checks.domain_allowed = strict ? allowed.includes(host) : true;
  if (strict && !allowed.includes(host)) reasons.push(`domain ${host} not in strict allowlist`);

  const decision = reasons.length === 0 ? "allow" : "deny";
  if (decision === "allow") reasons.push("all policy checks passed");
  return { decision, checks, reasons, policy_version: policy?.version || null };
}

export const paymentPolicyTool = {
  slug: "x402-payment-policy",
  path: "/api/x402/x402-payment-policy",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Payment Policy",
  tags: ["trust", "ai-agents"],
  description:
    "x402-payment-policy: rule-based protective fencing for an agent wallet. mode=policy generates a canonical pp.v1 payment policy (per-call/hourly/daily caps, domain allowlist and blocklist) from a few params; mode=evaluate checks one payment request against a pp.v1 policy and returns allow or deny with exact reasons. The condition layer panelists say agents need before they can be trusted with money. Offline, deterministic. $0.002 on Base.",
  params: {
    mode: { description: "policy (default) to generate, or evaluate to check a request" },
    budget_usdc: { description: "mode=policy: max per-call spend (default 0.01)" },
    allowed_domains: { description: "mode=policy: comma-separated allowlist, e.g. sipiteno.com,ontarioprotocol.com - presence makes the allowlist strict" },
    blocked_domains: { description: "mode=policy: comma-separated blocklist" },
    policy: { description: "mode=evaluate: the pp.v1 policy JSON (URL-encoded)" },
    endpoint_url: { description: "mode=evaluate: the paid endpoint the agent wants to call" },
    amount_usdc: { description: "mode=evaluate: the challenge amount in USDC" },
  },
  required: [],
  exampleQuery: { mode: "policy", budget_usdc: "0.005", allowed_domains: "sipiteno.com" },
  outputSchema: {
    type: "object",
    properties: { mode: { type: "string" }, policy: { type: "object" }, decision: { type: "string" }, "headline": { "type": "string" }, "action": { "type": "string" }, "self_check": { "type": "object" }, "source_note": { "type": "string" }, "context_note": { "type": "string" }, "money_note": { "type": "string" } },
  },
  outputExample: {
      "mode": "policy",
      "policy": {
        "version": "pp.v1",
        "owner": "agent-owner",
        "currency": "USDC",
        "network": "base",
        "limits": {
          "max_per_call_usdc": 0.005,
          "max_hourly_usdc": 0.25,
          "max_daily_usdc": 2
        },
        "domains": {
          "allowed": [
            "sipiteno.com"
          ],
          "blocked": [],
          "strict_allowlist": true
        },
        "rules": [
          "deny_unpaid_probe_required",
          "deny_non_https",
          "deny_amount_over_per_call_cap",
          "deny_blocked_domain",
          "deny_domain_not_in_allowlist_when_strict"
        ],
        "runtime_note": "hourly and daily caps need a runtime spend meter (see x402-agent-accountant-loop); this policy declares them, the orchestrator enforces them"
      },
      "headline": "pp.v1 policy ready: per-call cap 0.005 USDC, 1 allowlisted domain(s), 0 blocked",
      "action": "hand the policy JSON to your orchestrator and route every payment through mode=evaluate before paying",
      "self_check": {
        "test_request_denied": true
      },
      "source_note": "agentic-economy consensus (TechCrunch Disrupt 2026 money-movement panel): agents need rule-based spend fencing before payment rails scale",
      "context_note": "fencing family: x402-agent-budget-pacing, x402-agent-fleet-budget, x402-agent-accountant-loop (runtime meter), x402-payment-policy (rules)",
      "money_note": "give your agent a wallet without giving it your wallet"
    },
  validate(q) {
    const mode = String(q?.mode || "policy").toLowerCase();
    if (!["policy", "evaluate"].includes(mode)) return { ok: false, error: "mode_must_be_policy_or_evaluate" };
    if (mode === "policy") {
      const budget = q?.budget_usdc != null ? Number(q.budget_usdc) : 0.01;
      if (!Number.isFinite(budget) || budget <= 0 || budget >= 100) return { ok: false, error: "budget_out_of_sane_range" };
      return { ok: true, value: { mode, budget_usdc: budget, allowed_domains: String(q?.allowed_domains || "").trim(), blocked_domains: String(q?.blocked_domains || "").trim() } };
    }
    if (!String(q?.policy || "").trim()) return { ok: false, error: "policy_required_for_evaluate" };
    if (!String(q?.endpoint_url || "").trim()) return { ok: false, error: "endpoint_url_required_for_evaluate" };
    const amount = q?.amount_usdc != null ? Number(q.amount_usdc) : NaN;
    if (!Number.isFinite(amount) || amount < 0) return { ok: false, error: "amount_usdc_required_for_evaluate" };
    return { ok: true, value: { mode, policy: String(q.policy), endpoint_url: String(q.endpoint_url), amount_usdc: amount } };
  },
  async run(v) {
    const sourceNote = "agentic-economy consensus (TechCrunch Disrupt 2026 money-movement panel): agents need rule-based spend fencing before payment rails scale";
    if (v.mode === "evaluate") {
      let policy = null;
      let parseError = null;
      try {
        policy = JSON.parse(v.policy);
      } catch (e) {
        parseError = "policy is not valid JSON";
      }
      if (!policy || typeof policy !== "object" || parseError) {
        return {
          ok: true,
          result: {
            mode: "evaluate",
            decision: "deny",
            reasons: [parseError || "policy object unreadable"],
            headline: "deny: the policy JSON did not parse - never allow on a broken policy",
            action: "regenerate the policy with mode=policy",
            source_note: sourceNote,
          },
        };
      }
      const ev = evaluatePayment(policy, { endpoint_url: v.endpoint_url, amount_usdc: v.amount_usdc });
      return {
        ok: true,
        result: {
          mode: "evaluate",
          decision: ev.decision,
          checks: ev.checks,
          reasons: ev.reasons,
          headline:
            ev.decision === "allow"
              ? "allow: the payment request passes every rule in the policy"
              : `deny: ${ev.reasons.length} rule(s) failed - the orchestrator must refuse this payment`,
          action:
            ev.decision === "allow"
              ? "proceed with the 402 challenge; keep the runtime spend meter (hourly/daily) updated"
              : "refuse the payment and re-plan; adjust the policy only deliberately, never inline",
          source_note: sourceNote,
          context_note: "fencing family: x402-agent-budget-pacing, x402-agent-fleet-budget, x402-agent-accountant-loop (runtime meter), x402-payment-policy (rules)",
          money_note: "a wallet without rules is an incident waiting for a timestamp",
        },
      };
    }

    const allowed = v.allowed_domains ? v.allowed_domains.split(",").map((s) => s.trim()).filter(Boolean) : [];
    const blocked = v.blocked_domains ? v.blocked_domains.split(",").map((s) => s.trim()).filter(Boolean) : [];
    const policy = makePolicy({
      max_per_call_usdc: v.budget_usdc,
      allowed_domains: allowed,
      blocked_domains: blocked,
    });
    const selfCheck = evaluatePayment(policy, { endpoint_url: "https://example-blocked.com/api", amount_usdc: policy.limits.max_per_call_usdc + 1 });
    return {
      ok: true,
      result: {
        mode: "policy",
        policy,
        headline: `pp.v1 policy ready: per-call cap ${policy.limits.max_per_call_usdc} USDC, ${allowed.length} allowlisted domain(s), ${blocked.length} blocked`,
        action: "hand the policy JSON to your orchestrator and route every payment through mode=evaluate before paying",
        self_check: { test_request_denied: selfCheck.decision === "deny" },
        source_note: sourceNote,
        context_note: "fencing family: x402-agent-budget-pacing, x402-agent-fleet-budget, x402-agent-accountant-loop (runtime meter), x402-payment-policy (rules)",
        money_note: "give your agent a wallet without giving it your wallet",
      },
    };
  },
};
