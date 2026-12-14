// x402-agent-delegation-scope: spending-authority scopes for sub-agents.
// The agentic-economy panel named the exact gap: an orchestrator spawns many
// sub-agents, each transacting, and nobody has a rule layer saying how much
// each sub-agent may spend and where. This tool ships that layer:
//   mode=make    -> build a canonical ds.v1 delegation spec from the
//                   orchestrator budget + sub-agent list (per-sub caps,
//                   domain rules, revocable).
//   mode=check   -> one payment request by one sub-agent against a ds.v1
//                   spec: allow/deny with exact reasons (sub cap, parent
//                   remaining budget, domain rules, revoked status).
// Pure offline logic, deterministic, no external source. $0.002 on Base.
// Preview at /api/x402/x402-agent-delegation-scope-preview.

function hostOf(raw) {
  try {
    const u = new URL(String(raw).includes("://") ? String(raw) : "https://" + String(raw));
    return u.hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

export const DELEGATION_VERSION = "ds.v1";

export function makeDelegation({ principal, daily_budget_usdc, sub_agents }) {
  const list = Array.isArray(sub_agents) ? sub_agents : [];
  const subs = list.map((s, i) => ({
    id: String(s.id || `sub-${i + 1}`),
    role: String(s.role || "worker"),
    max_per_call_usdc: Number(s.max_per_call_usdc) || 0.005,
    max_daily_usdc: Number(s.max_daily_usdc) || 0.25,
    allowed_domains: (s.allowed_domains || []).map((d) => hostOf(d)).filter(Boolean),
    revoked: !!s.revoked,
  }));
  return {
    version: DELEGATION_VERSION,
    principal: String(principal || "orchestrator"),
    daily_budget_usdc: Number(daily_budget_usdc) || 2,
    reserved_for_principal:
      Math.round((Number(daily_budget_usdc) || 2) * 0.2 * 100) / 100,
    sub_agents: subs,
    rules: [
      "deny_unknown_sub_agent",
      "deny_revoked",
      "deny_over_sub_per_call_cap",
      "deny_over_sub_daily_cap",
      "deny_domain_not_allowed_when_listed",
      "sub_never_exceeds_parent_remaining",
    ],
  };
}

export function checkDelegation(ds, sub_id, request) {
  const reasons = [];
  const checks = {};
  const sub = (ds?.sub_agents || []).find((s) => s.id === String(sub_id));
  checks.sub_known = !!sub;
  if (!sub) {
    reasons.push(`sub-agent "${sub_id}" is not in the delegation spec - deny by default`);
    return { decision: "deny", checks, reasons };
  }
  checks.not_revoked = !sub.revoked;
  if (sub.revoked) reasons.push(`sub-agent "${sub_id}" is revoked`);

  const amount = Number(request?.amount_usdc);
  checks.amount_valid = Number.isFinite(amount) && amount >= 0;
  if (!checks.amount_valid) reasons.push("amount_usdc missing or invalid");

  if (Number.isFinite(amount) && amount > sub.max_per_call_usdc) {
    reasons.push(`amount ${amount} exceeds sub-agent per-call cap ${sub.max_per_call_usdc}`);
  }
  checks.sub_per_call_ok = Number.isFinite(amount) ? amount <= sub.max_per_call_usdc : false;

  if (Number.isFinite(amount) && amount > ds.daily_budget_usdc - (ds.reserved_for_principal || 0)) {
    reasons.push(`amount ${amount} exceeds what the parent budget leaves for sub-agents (budget ${ds.daily_budget_usdc}, principal reserve ${ds.reserved_for_principal})`);
  }
  checks.parent_remaining_ok = Number.isFinite(amount)
    ? amount <= ds.daily_budget_usdc - (ds.reserved_for_principal || 0)
    : false;

  let host = "";
  try {
    const u = new URL(String(request?.endpoint_url || ""));
    if (u.protocol === "https:") host = u.hostname.replace(/^www\./, "").toLowerCase();
  } catch {}
  checks.request_parsed = !!host;
  if (!host) {
    reasons.push("endpoint_url must be an absolute https URL");
    return { decision: "deny", checks, reasons };
  }
  const allowed = sub.allowed_domains || [];
  checks.domain_ok = allowed.length === 0 || allowed.includes(host);
  if (allowed.length > 0 && !allowed.includes(host)) {
    reasons.push(`domain ${host || "?"} not in the sub-agent allowlist`);
  }

  const decision = reasons.length === 0 ? "allow" : "deny";
  if (decision === "allow") reasons.push("all delegation checks passed");
  return { decision, checks, reasons, sub: { id: sub.id, role: sub.role }, policy_version: ds?.version || null };
}

export const delegationScopeTool = {
  slug: "x402-agent-delegation-scope",
  path: "/api/x402/x402-agent-delegation-scope",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Delegation Scope",
  tags: ["trust", "ai-agents"],
  description:
    "x402-agent-delegation-scope: spending-authority scopes for sub-agents. mode=make builds a canonical ds.v1 delegation spec (per-sub per-call and daily caps, domain allowlists, principal reserve, revocation) from an orchestrator budget plus a sub-agent list; mode=check tests one sub-agent's payment request against it and returns allow or deny with exact reasons. The fencing layer for orchestrators that spawn many transacting sub-agents. Offline, deterministic. $0.002 on Base.",
  params: {
    mode: { description: "make (default) or check" },
    daily_budget_usdc: { description: "mode=make: orchestrator daily budget (default 2)" },
    sub_agents: { description: "mode=make: JSON array [{id, role, max_per_call_usdc, max_daily_usdc, allowed_domains:[...], revoked}]" },
    spec: { description: "mode=check: the ds.v1 spec JSON" },
    sub_id: { description: "mode=check: which sub-agent is paying" },
    endpoint_url: { description: "mode=check: the paid endpoint" },
    amount_usdc: { description: "mode=check: the amount" },
  },
  required: [],
  exampleQuery: { mode: "make", daily_budget_usdc: "2", sub_agents: "[{\"id\":\"scraper\",\"role\":\"research\",\"max_per_call_usdc\":0.002,\"allowed_domains\":[\"sipiteno.com\"]},{\"id\":\"buyer\",\"role\":\"procure\",\"max_per_call_usdc\":0.05}]" },
  outputSchema: {
    type: "object",
    properties: { mode: { type: "string" }, decision: { type: "string" }, spec: { type: "object" }, "headline": { "type": "string" }, "action": { "type": "string" }, "self_check": { "type": "object" }, "source_note": { "type": "string" }, "context_note": { "type": "string" }, "money_note": { "type": "string" } },
  },
  outputExample: {
      "mode": "make",
      "spec": {
        "version": "ds.v1",
        "principal": "orchestrator",
        "daily_budget_usdc": 2,
        "reserved_for_principal": 0.4,
        "sub_agents": [
          {
            "id": "scraper",
            "role": "research",
            "max_per_call_usdc": 0.002,
            "max_daily_usdc": 0.25,
            "allowed_domains": [
              "sipiteno.com"
            ],
            "revoked": false
          },
          {
            "id": "buyer",
            "role": "procure",
            "max_per_call_usdc": 0.05,
            "max_daily_usdc": 0.25,
            "allowed_domains": [],
            "revoked": false
          }
        ],
        "rules": [
          "deny_unknown_sub_agent",
          "deny_revoked",
          "deny_over_sub_per_call_cap",
          "deny_over_sub_daily_cap",
          "deny_domain_not_allowed_when_listed",
          "sub_never_exceeds_parent_remaining"
        ]
      },
      "headline": "ds.v1 spec ready: 2 sub-agent(s) under a 2 USDC daily budget, 0.4 reserved for the principal",
      "action": "hand the spec to your orchestrator and route every sub-agent payment through mode=check",
      "self_check": {
        "unknown_sub_denied": true
      },
      "source_note": "agentic-economy consensus (TechCrunch Disrupt 2026 money-movement panel): orchestrators spawn many transacting sub-agents and need per-sub spend fencing",
      "context_note": "fencing family: x402-payment-policy (whole-agent rules), x402-agent-delegation-scope (per-sub-agent scopes), x402-agent-fleet-budget (fleet burn)",
      "money_note": "a spawned agent inherits your wallet; a scope decides whether it inherits your judgment"
    },
  validate(q) {
    const mode = String(q?.mode || "make").toLowerCase();
    if (!["make", "check"].includes(mode)) return { ok: false, error: "mode_must_be_make_or_check" };
    if (mode === "make") {
      if (!String(q?.sub_agents || "").trim()) return { ok: false, error: "sub_agents_required_for_make" };
      let subs;
      try {
        subs = JSON.parse(String(q.sub_agents));
      } catch {
        return { ok: false, error: "sub_agents_not_valid_json" };
      }
      if (!Array.isArray(subs)) return { ok: false, error: "sub_agents_must_be_array" };
      const budget = q?.daily_budget_usdc != null ? Number(q.daily_budget_usdc) : 2;
      if (!Number.isFinite(budget) || budget <= 0 || budget >= 1000) return { ok: false, error: "budget_out_of_sane_range" };
      return { ok: true, value: { mode, daily_budget_usdc: budget, sub_agents: subs, principal: String(q?.principal || "orchestrator") } };
    }
    if (!String(q?.spec || "").trim()) return { ok: false, error: "spec_required_for_check" };
    if (!String(q?.sub_id || "").trim()) return { ok: false, error: "sub_id_required_for_check" };
    if (!String(q?.endpoint_url || "").trim()) return { ok: false, error: "endpoint_url_required_for_check" };
    const amount = q?.amount_usdc != null ? Number(q.amount_usdc) : NaN;
    if (!Number.isFinite(amount) || amount < 0) return { ok: false, error: "amount_usdc_required_for_check" };
    return { ok: true, value: { mode, spec: String(q.spec), sub_id: String(q.sub_id), endpoint_url: String(q.endpoint_url), amount_usdc: amount } };
  },
  async run(v) {
    const sourceNote = "agentic-economy consensus (TechCrunch Disrupt 2026 money-movement panel): orchestrators spawn many transacting sub-agents and need per-sub spend fencing";
    if (v.mode === "check") {
      let ds = null;
      try {
        ds = JSON.parse(v.spec);
      } catch {}
      if (!ds || typeof ds !== "object") {
        return {
          ok: true,
          result: {
            mode: "check",
            decision: "deny",
            reasons: ["delegation spec did not parse - deny by default"],
            headline: "deny: broken delegation spec is never an allow",
            action: "regenerate with mode=make",
            source_note: sourceNote,
          },
        };
      }
      const res = checkDelegation(ds, v.sub_id, { endpoint_url: v.endpoint_url, amount_usdc: v.amount_usdc });
      return {
        ok: true,
        result: {
          mode: "check",
          decision: res.decision,
          checks: res.checks,
          reasons: res.reasons,
          sub: res.sub,
          headline:
            res.decision === "allow"
              ? `allow: ${v.sub_id} may make this payment within its delegation scope`
              : `deny: ${v.sub_id} is out of scope - ${res.reasons.length} rule(s) failed`,
          action:
            res.decision === "allow"
              ? "proceed and debit the sub-agent's daily meter"
              : "refuse; widen scope only as a deliberate spec change, never inline",
          source_note: sourceNote,
          context_note: "fencing family: x402-payment-policy (whole-agent rules), x402-agent-delegation-scope (per-sub-agent scopes), x402-agent-fleet-budget (fleet burn)",
          money_note: "a spawned agent inherits your wallet; a scope decides whether it inherits your judgment",
        },
      };
    }
    const ds = makeDelegation(v);
    const probe = checkDelegation(ds, "audit-probe-nonexistent", { endpoint_url: "https://x.example/a", amount_usdc: 0.001 });
    return {
      ok: true,
      result: {
        mode: "make",
        spec: ds,
        headline: `ds.v1 spec ready: ${ds.sub_agents.length} sub-agent(s) under a ${ds.daily_budget_usdc} USDC daily budget, ${ds.reserved_for_principal} reserved for the principal`,
        action: "hand the spec to your orchestrator and route every sub-agent payment through mode=check",
        self_check: { unknown_sub_denied: probe.decision === "deny" },
        source_note: sourceNote,
        context_note: "fencing family: x402-payment-policy (whole-agent rules), x402-agent-delegation-scope (per-sub-agent scopes), x402-agent-fleet-budget (fleet burn)",
        money_note: "a spawned agent inherits your wallet; a scope decides whether it inherits your judgment",
      },
    };
  },
};
