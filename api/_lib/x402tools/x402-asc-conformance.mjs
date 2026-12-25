import { assertPublicHttpUrl } from "../ssrf-guard.mjs";
// x402-asc-conformance: grade one Agent Spend Control v0 object (pp.v1, ds.v1,
// va.v1, or da.v1) against the published open spec
// (https://sipiteno.com/agent-spend-control). The spec is public; the grader
// turns it into a checkable contract: known version, required fields per
// layer, va.v1 checksum recomputation, self_check presence, named flags.
//   mode=check  -> grade one ASC v0 object (inline JSON or fetched from url)
//   mode=spec   -> the grading rubric + self-check proving the grader grades
// Pure grading logic is exported for offline tests. $0.002 on Base. Preview at
// /api/x402/x402-asc-conformance-preview.

import { checksumSpec } from "./x402-vendor-allowlist.mjs";

export const ASC_VERSION = "v0";
export const ASC_LAYERS = ["pp.v1", "ds.v1", "va.v1", "da.v1"];

// Parse an object that may arrive inline, as a JSON string, or behind a URL.
export function parseAscObject(x, fetchedJson) {
  if (fetchedJson !== undefined && fetchedJson !== null) return fetchedJson;
  const s = String(x ?? "").trim();
  if (!s) return null;
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

function isNonEmptyArray(v) {
  return Array.isArray(v) && v.length > 0;
}

function isPosNumber(v) {
  return typeof v === "number" && Number.isFinite(v) && v > 0;
}

// Pure grader: one ASC object -> {verdict, flags, score, missing, layer}.
// Signal totals derive from the set() call count so score can never exceed 100.
export function gradeAscObject(obj) {
  const S = new Map(); // signal -> bool
  const set = (name, ok) => S.set(name, !!ok);
  const flags = {};
  const version = String(obj?.version || "").trim();

  set("version_known", ASC_LAYERS.includes(version));
  if (!ASC_LAYERS.includes(version)) {
    flags.unknown_version = true;
    const total = S.size || 1;
    return {
      verdict: version ? "unknown_version" : "missing_version",
      flags: { ...flags, version_present: !!version },
      score: { passed: 0, total, ratio: 0 },
      missing: Object.keys(flags),
      layer: version || null,
    };
  }
  flags.version = version;

  if (version === "pp.v1") {
    set("has_limits", obj.limits && typeof obj.limits === "object" && Object.keys(obj.limits).length > 0);
    set("has_domains_config", obj.domains && typeof obj.domains === "object" && Object.keys(obj.domains).length > 0);
    set("has_rules", isNonEmptyArray(obj.rules));
    const perCall = Number(obj.limits?.max_per_call_usdc || 0);
    set("per_call_cap_positive", perCall > 0);
    if (!perCall) flags.no_per_call_cap = true;
  } else if (version === "ds.v1") {
    set("has_daily_budget", isPosNumber(obj.daily_budget_usdc));
    set("has_rules", isNonEmptyArray(obj.rules));
    set("has_principal", String(obj.principal || "").trim().length > 0);
    const subs = obj.sub_agents;
    set("sub_agents_valid", subs === undefined || (Array.isArray(subs) && subs.every((s) => s && String(s.scope || s.name || "").trim())));
    if (Array.isArray(subs) && subs.length > 0 && !subs.every((s) => String(s.scope || s.name || "").trim())) flags.empty_sub_agent_scopes = true;
  } else if (version === "va.v1") {
    set("has_allow_domains", isNonEmptyArray(obj.allow_domains));
    set("has_daily_cap", isPosNumber(obj.max_total_spend_atomic_per_day));
    set("has_human_line", Number.isFinite(Number(obj.human_approval_above_atomic)));
    const exp = Date.parse(String(obj.expires_at || ""));
    set("has_parsable_expiry", !Number.isNaN(exp));
    if (Number.isNaN(exp)) flags.unparsable_expiry = true;
    const notExpired = !Number.isNaN(exp) && exp >= Date.now();
    set("not_expired", notExpired);
    if (!notExpired) flags.expired = true;
    const given = String(obj.checksum || "").trim();
    const recomputed = checksumSpec({ ...obj, checksum: undefined });
    set("checksum_present", /^[0-9a-f]{64}$/.test(given));
    set("checksum_valid", given === recomputed);
    if (given && given !== recomputed) flags.checksum_mismatch = true;
    const self = obj.self_check;
    set("self_check_passed", !!self && self.passed === true);
    if (self && self.passed !== true) flags.self_check_failed = true;
  } else if (version === "da.v1") {
    const lv = (v) => Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 4;
    set("current_level_in_range", lv(obj.current_level));
    set("target_level_in_range", lv(obj.target_level));
    set("current_le_target", Number(obj.current_level) <= Number(obj.target_level));
    set("has_steps", isNonEmptyArray(obj.steps));
    const steps = Array.isArray(obj.steps) ? obj.steps : [];
    set("steps_have_promote", steps.length > 0 && steps.every((s) => String(s.promote_when || "").trim()));
    set("steps_have_rollback", steps.length > 0 && steps.every((s) => String(s.rollback_when || "").trim()));
    if (steps.length > 0 && !steps.every((s) => String(s.promote_when || "").trim())) flags.step_missing_promote = true;
    if (steps.length > 0 && !steps.every((s) => String(s.rollback_when || "").trim())) flags.step_missing_rollback = true;
  }

  const missing = [...S.entries()].filter(([, ok]) => !ok).map(([name]) => name);
  const total = S.size || 1;
  const passed = Object.values(Object.fromEntries(S)).filter(Boolean).length;
  const ratio = passed / total;
  const verdict = missing.length === 0 ? "conforms" : ratio >= 0.7 ? "partial" : "non_conformant";

  return { verdict, flags, score: { passed, total, ratio: Math.round(ratio * 1000) / 1000 }, missing, layer: version };
}

// The public rubric: what the grader checks per layer, and the verdict rules.
export function ascRubric() {
  return {
    spec: "agent-spend-control",
    version: ASC_VERSION,
    spec_url: "https://sipiteno.com/agent-spend-control",
    manifest_url: "https://sipiteno.com/.well-known/agent-spend-control.json",
    license: "CC BY 4.0",
    layers: {
      "pp.v1": ["version_known", "has_limits", "has_domains_config", "has_rules", "per_call_cap_positive"],
      "ds.v1": ["version_known", "has_daily_budget", "has_rules", "has_principal", "sub_agents_valid"],
      "va.v1": [
        "version_known", "has_allow_domains", "has_daily_cap", "has_human_line",
        "has_parsable_expiry", "not_expired", "checksum_present", "checksum_valid", "self_check_passed",
      ],
      "da.v1": [
        "version_known", "current_level_in_range", "target_level_in_range",
        "current_le_target", "has_steps", "steps_have_promote", "steps_have_rollback",
      ],
    },
    verdict_rules: {
      conforms: "every signal passes",
      partial: "at least 70% of signals pass",
      non_conformant: "below 70% of signals pass",
      unknown_version: "version is not one of pp.v1/ds.v1/va.v1/da.v1",
      missing_version: "no version field",
    },
    denial_flag_vocabulary: [
      "unknown_version", "checksum_mismatch", "expired", "unparsable_expiry",
      "no_per_call_cap", "empty_sub_agent_scopes", "self_check_failed",
      "step_missing_promote", "step_missing_rollback",
    ],
  };
}

export const ascConformanceTool = {
  slug: "x402-asc-conformance",
  path: "/api/x402/x402-asc-conformance",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno ASC Conformance",
  tags: ["payments", "ai-agents", "standards"],
  description:
    "x402-asc-conformance: grade one Agent Spend Control v0 object (pp.v1, ds.v1, va.v1 or da.v1) against the published open spec at sipiteno.com/agent-spend-control. Known-version check, per-layer required fields, va.v1 sha256 checksum recomputation, self_check presence, named flags and a conforms/partial/non_conformant verdict with a fix list. mode=spec returns the full rubric. $0.002 on Base.",
  params: {
    mode: { description: "check (default) or spec" },
    object: { description: "mode=check: the ASC v0 object as inline JSON" },
    url: { description: "mode=check: URL of a JSON file holding the ASC v0 object (fetched server-side)" },
  },
  required: [],
  exampleQuery: {
    mode: "check",
    object:
      '{"version":"va.v1","owner":"agent-owner.example","allow_domains":["example.com"],"vendor_count":1,"max_total_spend_atomic_per_day":100000,"human_approval_above_atomic":50000,"expires_at":"2027-01-01T00:00:00Z","generated_at":"2026-12-13T11:01:16.453Z","self_check":{"passed":true,"probe":"off-list denied"},"checksum":"7990f26ed7125e5098ed33f19e3e27ee46e42c4a5a1ebb52d29f34950d2aebdf"}',
  },
  outputSchema: {
    type: "object",
    properties: {
      mode: { type: "string" },
      verdict: { type: "string" },
      score: { type: "object" },
      missing: { type: "array" }, "layer": { "type": "string" }, "flags": { "type": "object" }, "fix_list": { "type": "array" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" }, "money_note": { "type": "string" } },
  },
  outputExample: {
      "mode": "check",
      "verdict": "conforms",
      "layer": "va.v1",
      "flags": {
        "version": "va.v1"
      },
      "score": {
        "passed": 9,
        "total": 9,
        "ratio": 1
      },
      "missing": [],
      "fix_list": [
        "no fixes needed: object conforms"
      ],
      "headline": "va.v1: conforms (9/9 signals)",
      "action": "object is ASC v0 conformant; carry it with agent traffic and re-grade after any edit",
      "source_note": "graded against the published Agent Spend Control v0 spec (CC BY 4.0) at https://sipiteno.com/agent-spend-control",
      "context_note": "generate conforming objects with x402-payment-policy, x402-agent-delegation-scope, x402-vendor-allowlist, x402-delegation-arc; rubric via mode=spec",
      "money_note": "a non-conformant policy object is silent risk; 0.002 USDC turns it into a named fix list"
    },
  validate(q) {
    const mode = String(q?.mode || "check").toLowerCase();
    if (!["check", "spec"].includes(mode)) return { ok: false, error: "BAD_MODE" };
    if (mode === "spec") return { ok: true, value: { mode: "spec" } };
    const hasObject = String(q?.object || "").trim().length > 0;
    const hasUrl = /^https?:\/\/\S+$/.test(String(q?.url || "").trim());
    if (!hasObject && !hasUrl) return { ok: false, error: "OBJECT_OR_URL_REQUIRED" };
    if (hasObject) {
      try {
        JSON.parse(String(q.object));
      } catch {
        return { ok: false, error: "BAD_JSON_OBJECT" };
      }
    }
    return { ok: true, value: { mode: "check", object: hasObject ? q.object : undefined, url: hasUrl ? String(q.url).trim() : undefined } };
  },
  async run(v) {
    if (v.mode === "spec") {
      const rubric = ascRubric();
      // Self-check: the grader must fail a deliberately broken probe.
      const probe = gradeAscObject({ version: "va.v1", allow_domains: [] });
      const selfCheck = { passed: probe.verdict === "non_conformant", probe: "broken va.v1 graded non_conformant" };
      return {
        ok: true,
        result: {
          mode: "spec",
          rubric,
          self_check: selfCheck,
          headline: `ASC v0 conformance rubric: ${Object.entries(rubric.layers).map(([l, s]) => `${l}=${s.length}`).join(", ")} signals; verdicts conforms/partial/non_conformant${selfCheck.passed ? "" : " (SELF-CHECK FAILED)"}`,
          action: "grade your policy objects with mode=check (inline JSON or url) before carrying them into agent traffic",
          source_note: "the ASC v0 spec is open and free (CC BY 4.0); this grader is the paid checkable contract over it",
          context_note: "spec: https://sipiteno.com/agent-spend-control - generate conforming objects with x402-payment-policy, x402-agent-delegation-scope, x402-vendor-allowlist, x402-delegation-arc",
          money_note: "verifying a policy object costs 0.002 USDC; an unconformed object can cost an agent its whole daily budget",
        },
      };
    }
    let fetched;
    if (v.url && !v.object) {
      const r = await fetch(await assertPublicHttpUrl(v.url), {
        headers: { "User-Agent": "sipiteno-x402-conformance/1.0 (portfolio tool; contact sales@sipiteno.com)" },
        signal: AbortSignal.timeout(5000),
      });
      if (!r.ok) {
        return {
          ok: false,
          error: "URL_FETCH_FAILED",
          detail: `GET ${v.url} -> ${r.status}`,
        };
      }
      fetched = await r.json();
    }
    const obj = parseAscObject(v.object, fetched);
    if (!obj || typeof obj !== "object") {
      return { ok: false, error: "BAD_JSON_OBJECT", detail: "input did not parse to a JSON object" };
    }
    const g = gradeAscObject(obj);
    const fixList = g.missing.length > 0 ? g.missing.map((m) => `fix ${m} for ${g.layer}`) : ["no fixes needed: object conforms"];
    return {
      ok: true,
      result: {
        mode: "check",
        verdict: g.verdict,
        layer: g.layer,
        flags: g.flags,
        score: g.score,
        missing: g.missing,
        fix_list: fixList,
        headline: `${g.layer || "asc object"}: ${g.verdict} (${g.score.passed}/${g.score.total} signals${g.flags.expired ? ", EXPIRED" : ""}${g.flags.checksum_mismatch ? ", CHECKSUM MISMATCH" : ""})`,
        action:
          g.verdict === "conforms"
            ? "object is ASC v0 conformant; carry it with agent traffic and re-grade after any edit"
            : `bring the object to conformance: ${fixList.slice(0, 3).join("; ")}`,
        source_note: "graded against the published Agent Spend Control v0 spec (CC BY 4.0) at https://sipiteno.com/agent-spend-control",
        context_note: "generate conforming objects with x402-payment-policy, x402-agent-delegation-scope, x402-vendor-allowlist, x402-delegation-arc; rubric via mode=spec",
        money_note: "a non-conformant policy object is silent risk; 0.002 USDC turns it into a named fix list",
      },
    };
  },
};
