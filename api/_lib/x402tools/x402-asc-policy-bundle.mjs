// x402-asc-policy-bundle: compose the four Agent Spend Control v0 objects
// (pp.v1 payment policy, ds.v1 delegation scope, va.v1 vendor allowlist,
// da.v1 delegation arc) into ONE signed bundle an agent carries everywhere,
// and verify such a bundle: bundle checksum recomputation + per-layer
// conformance grading (reuses the ASC v0 grader).
//   mode=make  -> bundle {pp, ds, va, da} into asc.bundle.v1 with sha256
//   mode=check -> verify checksum + grade every layer, one overall verdict
// Pure logic exported for offline tests. $0.002 on Base. Preview at
// /api/x402/x402-asc-policy-bundle-preview.

import { checksumSpec } from "./x402-vendor-allowlist.mjs";
import { gradeAscObject } from "./x402-asc-conformance.mjs";

export const BUNDLE_VERSION = "asc.bundle.v1";

function maybeParse(x) {
  if (x && typeof x === "object") return x;
  try {
    return JSON.parse(String(x ?? ""));
  } catch {
    return null;
  }
}

function pickLayer(input, ...keys) {
  for (const k of keys) {
    if (input?.[k] !== undefined && input?.[k] !== null && input?.[k] !== "") {
      const o = maybeParse(input[k]);
      if (o && typeof o === "object") return o;
    }
  }
  return null;
}

// Pure builder: any of pp/ds/va/da may be an object or a JSON string.
// Missing layers are allowed (a bundle may start pp-only) but recorded.
export function makePolicyBundle(input) {
  const nowIso = new Date().toISOString();
  const objects = {};
  const layers = [];
  const pairs = [
    ["pp", "payment_policy", "pp"],
    ["ds", "delegation_scope", "ds"],
    ["va", "vendor_allowlist", "va"],
    ["da", "delegation_arc", "da"],
  ];
  for (const [key, ...alts] of pairs) {
    const o = pickLayer(input, key, ...alts);
    if (o) {
      objects[key] = o;
      layers.push(o.version || `${key}.unknown`);
    }
  }
  if (layers.length === 0) return { error: "NO_LAYERS_FOUND" };

  const base = {
    version: BUNDLE_VERSION,
    principal: String(input?.principal || "").trim() || "agent-principal",
    generated_at: nowIso,
    layers,
    objects,
  };
  // Self-check: a tampered object MUST break the checksum before shipping.
  const tampered = JSON.parse(JSON.stringify(base));
  if (tampered.objects.pp) tampered.objects.pp.rules = tampered.objects.pp.rules || [];
  tampered.objects.pp = tampered.objects.pp || { version: "pp.v1" };
  tampered.objects.pp.rules = ["__integrity_probe__"];
  const bad = checksumSpec({ ...tampered, bundle_checksum: undefined });
  const selfCheck = {
    passed: bad !== checksumSpec({ ...base, bundle_checksum: undefined }),
    probe: "tampered pp.rules changes the checksum",
  };
  const payload = { ...base, self_check: selfCheck };
  return { ...payload, bundle_checksum: checksumSpec(payload) };
}

// Pure checker: bundle -> checksum flags + per-layer conformance verdicts.
export function checkPolicyBundle(bundle) {
  let b = bundle;
  if (typeof b === "string") b = maybeParse(b);
  if (!b || typeof b !== "object") {
    return { verdict: "invalid_json", flags: { parsed: false }, layer_results: [], missing: ["parse bundle JSON"] };
  }
  const flags = { parsed: true };
  const version = String(b.version || "").trim();
  flags.version_recognized = version === BUNDLE_VERSION;
  if (!flags.version_recognized) flags.unknown_version = true;

  const given = String(b.bundle_checksum || "").trim();
  const recomputed = checksumSpec({ ...b, bundle_checksum: undefined });
  flags.checksum_present = /^[0-9a-f]{64}$/.test(given);
  flags.checksum_valid = given === recomputed;
  if (given && !flags.checksum_valid) flags.checksum_mismatch = true;
  const self = b.self_check;
  flags.self_check_passed = !!self && self.passed === true;

  const genTs = Date.parse(String(b.generated_at || ""));
  flags.parsable_generated_at = !Number.isNaN(genTs) && String(b.generated_at || "").trim().length > 0;

  const layerResults = [];
  const objects = b.objects && typeof b.objects === "object" ? b.objects : {};
  const keys = ["pp", "ds", "va", "da"];
  flags.all_layers_present = keys.every((k) => objects[k]);
  for (const k of keys) {
    const o = objects[k];
    if (!o) continue;
    const g = gradeAscObject(o);
    layerResults.push({ layer: k, version: o.version, verdict: g.verdict, score: g.score, missing: g.missing, flags: g.flags });
  }
  const layerCount = layerResults.length;
  if (layerCount === 0) flags.no_layers = true;

  const signals = new Map(Object.entries(flags));
  for (const lr of layerResults) signals.set(`layer_${lr.layer}_${lr.verdict}`, lr.verdict === "conforms");
  const total = signals.size || 1;
  const passed = [...signals.values()].filter(Boolean).length;
  const ratio = Math.round((passed / total) * 1000) / 1000;

  let verdict;
  if (!flags.version_recognized || layerCount === 0) verdict = "invalid_bundle";
  else if (flags.checksum_mismatch || !flags.checksum_valid) verdict = "checksum_mismatch";
  else if (layerResults.every((r) => r.verdict === "conforms") && flags.self_check_passed) verdict = "conforms";
  else if (layerResults.some((r) => r.verdict === "non_conformant")) verdict = "non_conformant";
  else verdict = "partial";

  return {
    verdict,
    flags,
    layer_results: layerResults,
    score: { passed, total, ratio },
    missing: [
      ...(!flags.checksum_valid ? ["fix bundle_checksum (re-sign with mode=make)"] : []),
      ...(!flags.all_layers_present ? ["add missing layers pp/ds/va/da for a full bundle"] : []),
      ...(!flags.self_check_passed ? ["replace or re-sign self_check"] : []),
      ...layerResults.filter((r) => r.verdict !== "conforms").flatMap((r) => r.missing.map((m) => `${r.layer}: ${m}`)),
    ],
  };
}

export const ascPolicyBundleTool = {
  slug: "x402-asc-policy-bundle",
  path: "/api/x402/x402-asc-policy-bundle",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno ASC Policy Bundle",
  tags: ["payments", "ai-agents", "standards"],
  description:
    "x402-asc-policy-bundle: compose the four Agent Spend Control v0 objects (pp.v1, ds.v1, va.v1, da.v1) into ONE signed bundle an agent carries everywhere, or verify one: bundle sha256 recomputation, self_check, per-layer conformance grades and one overall verdict with a fix list. mode=make composes, mode=check verifies. $0.002 on Base.",
  params: {
    mode: { description: "make (default) or check" },
    pp: { description: "mode=make: pp.v1 payment policy object (JSON string or object)" },
    ds: { description: "mode=make: ds.v1 delegation scope object" },
    va: { description: "mode=make: va.v1 vendor allowlist object" },
    da: { description: "mode=make: da.v1 delegation arc object" },
    principal: { description: "mode=make: principal the bundle is signed for" },
    bundle: { description: "mode=check: the asc.bundle.v1 bundle (JSON string or object)" },
  },
  required: [],
  exampleQuery: {
    mode: "check",
    bundle: '{"version":"asc.bundle.v1","principal":"agent-owner.example","generated_at":"2026-12-13T11:30:00.000Z","layers":["pp.v1","ds.v1","va.v1","da.v1"],"objects":{"pp":{"version":"pp.v1","owner":"agent-owner.example","limits":{"max_per_call_usdc":0.01,"max_hourly_usdc":0.25,"max_daily_usdc":2},"domains":{"allowed":[],"blocked":[],"strict_allowlist":false},"rules":["deny_non_https","deny_amount_over_per_call_cap"]},"ds":{"version":"ds.v1","principal":"orchestrator","daily_budget_usdc":2,"rules":["deny_unknown_sub_agent"],"sub_agents":[]},"va":{"version":"va.v1","owner":"agent-owner.example","allow_domains":["example.com"],"vendor_count":1,"max_total_spend_atomic_per_day":100000,"human_approval_above_atomic":50000,"expires_at":"2027-01-01T00:00:00Z","generated_at":"2026-12-13T11:09:49.323Z","self_check":{"passed":true,"probe":"off-list denied"},"checksum":"43d42b56551b80ed8e3e5ecb1a3fe06e8757f4416113ac2979732dda01dcc8cb"},"da":{"version":"da.v1","current_level":1,"target_level":2,"steps":[{"from_level":1,"to_level":2,"promote_when":"10 clean purchases","rollback_when":"any breach"}]}},"self_check":{"passed":true,"probe":"tampered pp.rules changes the checksum"},"bundle_checksum":"1f8f8c68f37cb5cdf78dcbdcc74644ce28cc5855f96ca18d022c0f2addd5eb4a"}',
  },
  outputSchema: {
    type: "object",
    properties: { mode: { type: "string" }, verdict: { type: "string" }, score: { type: "object" }, "flags": { "type": "object" }, "layer_results": { "type": "array" }, "missing": { "type": "array" }, "fix_list": { "type": "array" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" }, "money_note": { "type": "string" } },
  },
  outputExample: {
      "mode": "check",
      "verdict": "conforms",
      "flags": {
        "parsed": true,
        "version_recognized": true,
        "checksum_present": true,
        "checksum_valid": true,
        "self_check_passed": true,
        "parsable_generated_at": true,
        "all_layers_present": true
      },
      "layer_results": [
        {
          "layer": "pp",
          "version": "pp.v1",
          "verdict": "conforms",
          "score": {
            "passed": 5,
            "total": 5,
            "ratio": 1
          },
          "missing": [],
          "flags": {
            "version": "pp.v1"
          }
        },
        {
          "layer": "ds",
          "version": "ds.v1",
          "verdict": "conforms",
          "score": {
            "passed": 5,
            "total": 5,
            "ratio": 1
          },
          "missing": [],
          "flags": {
            "version": "ds.v1"
          }
        },
        {
          "layer": "va",
          "version": "va.v1",
          "verdict": "conforms",
          "score": {
            "passed": 9,
            "total": 9,
            "ratio": 1
          },
          "missing": [],
          "flags": {
            "version": "va.v1"
          }
        },
        {
          "layer": "da",
          "version": "da.v1",
          "verdict": "conforms",
          "score": {
            "passed": 7,
            "total": 7,
            "ratio": 1
          },
          "missing": [],
          "flags": {
            "version": "da.v1"
          }
        }
      ],
      "score": {
        "passed": 11,
        "total": 11,
        "ratio": 1
      },
      "missing": [],
      "fix_list": [
        "no fixes needed: bundle verifies and every layer conforms"
      ],
      "headline": "asc.bundle.v1: conforms (11/11 signals)",
      "action": "bundle verifies; ship it with the agent and re-verify after any object edit",
      "source_note": "bundle format and per-layer rules follow the open Agent Spend Control v0 spec (CC BY 4.0) at https://sipiteno.com/agent-spend-control",
      "context_note": "grade single objects with x402-asc-conformance; generate layers with x402-payment-policy, x402-agent-delegation-scope, x402-vendor-allowlist, x402-delegation-arc",
      "money_note": "one signed bundle turns four policy objects into one verifiable contract; 0.002 USDC per verification"
    },
  validate(q) {
    const mode = String(q?.mode || "make").toLowerCase();
    if (!["make", "check"].includes(mode)) return { ok: false, error: "BAD_MODE" };
    if (mode === "check") {
      const b = String(q?.bundle ?? "").trim();
      if (!b) return { ok: false, error: "BUNDLE_REQUIRED" };
      const parsed = maybeParse(b);
      if (!parsed || typeof parsed !== "object") return { ok: false, error: "BAD_JSON_BUNDLE" };
      return { ok: true, value: { mode: "check", bundle: b } };
    }
    const layers = ["pp", "ds", "va", "da"];
    let found = 0;
    for (const k of layers) {
      const raw = q?.[k];
      if (raw === undefined || String(raw).trim() === "") continue;
      const o = maybeParse(raw);
      if (!o || typeof o !== "object") return { ok: false, error: `BAD_JSON_${k.toUpperCase()}` };
      found += 1;
    }
    if (found === 0) return { ok: false, error: "AT_LEAST_ONE_LAYER_REQUIRED" };
    return { ok: true, value: { mode: "make", pp: q.pp, ds: q.ds, va: q.va, da: q.da, principal: q.principal } };
  },
  async run(v) {
    if (v.mode === "check") {
      const r = checkPolicyBundle(v.bundle);
      const bad = r.layer_results.filter((x) => x.verdict !== "conforms").map((x) => `${x.layer}=${x.verdict}`).join(", ");
      return {
        ok: true,
        result: {
          mode: "check",
          verdict: r.verdict,
          flags: r.flags,
          layer_results: r.layer_results,
          score: r.score,
          missing: r.missing,
          fix_list: r.missing.length > 0 ? r.missing : ["no fixes needed: bundle verifies and every layer conforms"],
          headline: `asc.bundle.v1: ${r.verdict} (${r.score.passed}/${r.score.total} signals${bad ? `; weak layers: ${bad}` : ""})`,
          action:
            r.verdict === "conforms"
              ? "bundle verifies; ship it with the agent and re-verify after any object edit"
              : `bring the bundle to conformance: ${r.missing.slice(0, 3).join("; ")}`,
          source_note: "bundle format and per-layer rules follow the open Agent Spend Control v0 spec (CC BY 4.0) at https://sipiteno.com/agent-spend-control",
          context_note: "grade single objects with x402-asc-conformance; generate layers with x402-payment-policy, x402-agent-delegation-scope, x402-vendor-allowlist, x402-delegation-arc",
          money_note: "one signed bundle turns four policy objects into one verifiable contract; 0.002 USDC per verification",
        },
      };
    }
    const b = makePolicyBundle(v);
    if (b.error) return { ok: false, error: b.error, detail: "no pp/ds/va/da object could be parsed from the query" };
    const grades = Object.entries(b.objects).map(([k, o]) => [k, gradeAscObject(o).verdict]);
    const weak = grades.filter(([, vd]) => vd !== "conforms").map(([k, vd]) => `${k}=${vd}`);
    return {
      ok: true,
      result: {
        mode: "make",
        bundle: b,
        layer_grades: Object.fromEntries(grades),
        self_check: b.self_check,
        headline: `asc.bundle.v1 for ${b.principal}: ${b.layers.join(", ")} signed (checksum ${b.bundle_checksum.slice(0, 12)}...)${weak.length ? ` - weak layers: ${weak.join(", ")}` : " - all layers conform"}`,
        action: "ship the bundle with the agent; verify with mode=check before major purchases and re-sign after any object edit",
        source_note: "bundle format follows the open Agent Spend Control v0 spec (CC BY 4.0) at https://sipiteno.com/agent-spend-control",
        context_note: "grade a bundle with mode=check or grade single objects with x402-asc-conformance",
        money_note: "a bundle the seller can verify in one call is what makes spend policy enforceable outside your own stack",
      },
    };
  },
};
