// x402-vendor-allowlist: a checksummed vendor allowlist for x402 agent
// spending. An agent with a wallet will pay whoever it is pointed at; the fix
// is a pre-signed list of sellers it is allowed to pay, with a per-day atomic
// cap and a human-approval line above which a human must sign off.
//   mode=make  -> build a canonical va.v1 allowlist spec (registrable domains,
//                 caps, expiry, sha256 checksum, self-check probe).
//   mode=check -> evaluate one vendor call against a spec: allowed /
//                 human_approval_required / denied_not_listed / denied_expired.
// Pure offline logic, deterministic. $0.002 on Base. Preview at
// /api/x402/x402-vendor-allowlist-preview.

import { createHash } from "node:crypto";

export const VA_VERSION = "va.v1";

// Multi-part public suffixes we treat as one TLD for registrable-domain math.
const MULTI_PART_SUFFIXES = new Set([
  "co.uk", "org.uk", "ac.uk", "gov.uk",
  "com.au", "net.au", "org.au",
  "co.jp", "ne.jp", "or.jp",
  "com.br", "com.mx", "co.nz", "co.za", "com.tr", "com.cn",
]);

// Lowercase, strip protocol/credentials/port/path, keep the registrable domain.
function maybeParseVendors(x) {
  try {
    const v = JSON.parse(x);
    return Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

function normalizeDomain(raw) {
  let s = String(raw || "").trim().toLowerCase();
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, "");
  s = s.split(/[/?#]/)[0];
  s = s.split("@").pop();
  s = s.split(":")[0];
  s = s.replace(/\.+$/, "");
  if (!s) return "";
  const labels = s.split(".").filter(Boolean);
  if (labels.length <= 2) return labels.join(".");
  const lastTwo = labels.slice(-2).join(".");
  if (MULTI_PART_SUFFIXES.has(lastTwo)) return labels.slice(-3).join(".");
  return lastTwo;
}

// Deterministic JSON: keys sorted at every level.
function canonicalJson(v) {
  if (Array.isArray(v)) return v.map(canonicalJson);
  if (v && typeof v === "object") {
    const out = {};
    for (const k of Object.keys(v).sort()) out[k] = canonicalJson(v[k]);
    return out;
  }
  return v;
}

export function checksumSpec(specWithoutChecksum) {
  return createHash("sha256").update(JSON.stringify(canonicalJson(specWithoutChecksum))).digest("hex");
}

// Pure builder: input {owner, vendors:[{name, domain, category, max_atomic_per_call}],
// max_total_spend_atomic_per_day, human_approval_above_atomic, expires_at}.
export function makeAllowlist(input) {
  const owner = String(input?.owner || "").trim();
  const rawVendors = typeof input?.vendors === "string" ? maybeParseVendors(input.vendors) : input?.vendors;
  const vendors = Array.isArray(rawVendors) ? rawVendors : [];
  const maxTotal = Number(input?.max_total_spend_atomic_per_day || 0);
  const humanApproval = Number(input?.human_approval_above_atomic || 0);
  const expiresAt = String(input?.expires_at || "").trim();
  const nowIso = input?.now !== undefined && String(input.now).trim() !== ""
    ? new Date(Date.parse(input.now)).toISOString()
    : new Date().toISOString();

  const entries = vendors
    .filter((v) => v && typeof v === "object" && String(v.domain || "").trim())
    .map((v) => ({
      name: String(v.name || "").trim(),
      domain: normalizeDomain(v.domain),
      category: String(v.category || "").trim(),
      max_atomic_per_call: Number(v.max_atomic_per_call || 0),
    }));
  const allowDomains = [...new Set(entries.map((e) => e.domain))].sort();

  const base = {
    version: VA_VERSION,
    owner,
    allow_domains: allowDomains,
    vendor_count: allowDomains.length,
    max_total_spend_atomic_per_day: maxTotal,
    human_approval_above_atomic: humanApproval,
    expires_at: expiresAt,
    generated_at: nowIso,
  };

  // Self-check: an off-list vendor MUST be denied before this spec leaves the door.
  const probe = evaluateVendor(base, { domain: "off-list-probe.invalid", amount_atomic: 1 }, nowIso);
  const selfCheck = { passed: probe.verdict === "denied_not_listed", probe: "off-list denied" };

  const payload = { ...base, self_check: selfCheck };
  return { ...payload, checksum: checksumSpec(payload) };
}

// Pure evaluator: vendor {domain, amount_atomic, category?}. Precedence:
// off-list domain denies first, then expiry, then the human-approval line.
export function evaluateVendor(spec, vendor, nowIso) {
  let s = spec;
  if (typeof s === "string") {
    try {
      s = JSON.parse(s);
    } catch {
      s = null;
    }
  }
  const allow = Array.isArray(s?.allow_domains) ? s.allow_domains : [];
  const domain = normalizeDomain(vendor?.domain);
  const amount = Number(vendor?.amount_atomic || 0);
  const threshold = Number(s?.human_approval_above_atomic || 0);
  const now = Date.parse(String(nowIso || new Date().toISOString()));
  const expires = Date.parse(String(s?.expires_at || ""));

  const flags = {
    domain_listed: !!domain && allow.includes(domain),
    amount_over_threshold: amount > threshold,
    expired: !Number.isNaN(expires) && !Number.isNaN(now) && expires < now,
  };

  const verdict = !flags.domain_listed
    ? "denied_not_listed"
    : flags.expired
      ? "denied_expired"
      : flags.amount_over_threshold
        ? "human_approval_required"
        : "allowed";

  const headlines = {
    allowed: `allowed: ${domain} is on the va.v1 allowlist and ${amount} atomic is at or under the human-approval line`,
    human_approval_required: `human_approval_required: ${domain} is listed but ${amount} atomic is above the ${threshold} atomic line - a human must sign off`,
    denied_not_listed: `denied_not_listed: ${domain || "unknown domain"} is not on the va.v1 allowlist - the agent must not pay it`,
    denied_expired: `denied_expired: the va.v1 allowlist covering ${domain} expired at ${s?.expires_at} - do not pay until it is re-signed`,
  };
  const actions = {
    allowed: "proceed with the x402 payment and log the settle against the per-day cap",
    human_approval_required: "pause the payment and ask the owner to approve or raise human_approval_above_atomic",
    denied_not_listed: "refuse the purchase; add the vendor via mode=make and re-sign the spec before any spend",
    denied_expired: "refuse the purchase; regenerate the allowlist with a fresh expires_at before any spend",
  };

  return {
    verdict,
    flags,
    headline: headlines[verdict],
    action: actions[verdict],
    spec_version: s?.version || VA_VERSION,
    source_note: "grounded in least-privilege agent spending: an agent pays only domains pre-signed into a checksummed va.v1 allowlist, over the human line it must ask, past expiry it must not pay at all",
  };
}

export const vendorAllowlistTool = {
  slug: "x402-vendor-allowlist",
  path: "/api/x402/x402-vendor-allowlist",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Vendor Allowlist",
  tags: ["payments", "ai-agents"],
  description:
    "x402-vendor-allowlist: checksummed vendor allowlist for x402 agent spending. mode=make builds a canonical va.v1 spec (registrable domains, per-day atomic cap, human-approval threshold, expiry, sha256 checksum, self-check proving off-list vendors are denied); mode=check evaluates one vendor call - allowed / human_approval_required / denied_not_listed / denied_expired. Agents spend only with pre-approved sellers. Offline, deterministic. $0.002 on Base.",
  params: {
    mode: { description: "make (default) or check" },
    owner: { description: "mode=make: owner the allowlist is signed for" },
    vendors: { description: "mode=make: JSON array of {name, domain, category, max_atomic_per_call}" },
    max_total_spend_atomic_per_day: { description: "mode=make: hard per-day spend cap in atomic units" },
    human_approval_above_atomic: { description: "mode=make: calls above this need a human sign-off" },
    expires_at: { description: "mode=make: ISO time after which the whole spec is void" },
    now: { description: "optional ISO time used for generated_at (deterministic examples/tests); defaults to now" },
    spec: { description: "mode=check: the va.v1 allowlist spec JSON" },
    domain: { description: "mode=check: vendor domain to evaluate" },
    amount_atomic: { description: "mode=check: intended spend in atomic units" },
  },
  required: [],
  exampleQuery: {
    mode: "make",
    owner: "agent-owner.example",
    vendors: '[{"name":"Example Data","domain":"https://shop.billing.example.com/checkout","category":"data","max_atomic_per_call":500}]',
    max_total_spend_atomic_per_day: "10000",
    human_approval_above_atomic: "500",
    expires_at: "2027-01-01T00:00:00Z",
    now: "2026-12-14T12:00:00.000Z",
  },
  outputSchema: {
    type: "object",
    properties: { mode: { type: "string" }, spec: { type: "object" }, verdict: { type: "string" }, "self_check": { "type": "object" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" }, "money_note": { "type": "string" } },
  },
  outputExample: {
      "mode": "make",
      "spec": {
        "version": "va.v1",
        "owner": "agent-owner.example",
        "allow_domains": [
          "example.com"
        ],
        "vendor_count": 1,
        "max_total_spend_atomic_per_day": 10000,
        "human_approval_above_atomic": 500,
        "expires_at": "2027-01-01T00:00:00Z",
        "generated_at": "2026-12-14T12:00:00.000Z",
        "self_check": {
          "passed": true,
          "probe": "off-list denied"
        },
        "checksum": "9467adafe19c704de7077d1b8c26a17dba67cf5896fd5d6e555ce1b1a1dcfdf2"
      },
      "self_check": {
        "passed": true,
        "probe": "off-list denied"
      },
      "headline": "va.v1 allowlist ready for agent-owner.example: 1 vendor domain(s), cap 10000 atomic/day, human approval above 500 atomic, expires 2027-01-01T00:00:00Z",
      "action": "ship the checksummed spec with the agent; re-sign via mode=make before expires_at",
      "source_note": "grounded in least-privilege agent spending: an agent pays only domains pre-signed into a checksummed va.v1 allowlist, over the human line it must ask, past expiry it must not pay at all",
      "context_note": "spend-control family: x402-vendor-allowlist (who may be paid), x402-payment-policy (how disputes resolve), x402-payer-attestation (who is paying)",
      "money_note": "a checksummed allowlist turns agent spend from open-ended trust into a signed, expiring, human-gated budget"
    },
  validate(q) {
    const mode = String(q?.mode || "make").toLowerCase();
    if (!["make", "check"].includes(mode)) return { ok: false, error: "BAD_MODE" };

    if (mode === "make") {
      if (!String(q?.owner || "").trim()) return { ok: false, error: "SPEC_MISSING_FIELDS" };
      let vendors = [];
      if (q?.vendors != null && String(q.vendors).trim()) {
        try {
          const parsed = JSON.parse(q.vendors);
          if (!Array.isArray(parsed)) return { ok: false, error: "MISSING_VENDORS" };
          vendors = parsed;
        } catch {
          return { ok: false, error: "MISSING_VENDORS" };
        }
      }
      if (!vendors.length || !vendors.some((v) => v && typeof v === "object" && String(v.domain || "").trim())) {
        return { ok: false, error: "MISSING_VENDORS" };
      }
      if (vendors.some((v) => !v || typeof v !== "object" || !String(v.domain || "").trim())) {
        return { ok: false, error: "VENDOR_MISSING_DOMAIN" };
      }
      const need = ["max_total_spend_atomic_per_day", "human_approval_above_atomic", "expires_at"];
      if (need.some((k) => q?.[k] == null || String(q[k]).trim() === "")) {
        return { ok: false, error: "SPEC_MISSING_FIELDS" };
      }
      return {
        ok: true,
        value: {
          mode,
          owner: String(q.owner).trim(),
          vendors,
          max_total_spend_atomic_per_day: Number(q.max_total_spend_atomic_per_day),
          human_approval_above_atomic: Number(q.human_approval_above_atomic),
          expires_at: String(q.expires_at).trim(),
          now: q.now !== undefined && String(q.now).trim() !== "" && !Number.isNaN(Date.parse(q.now))
            ? new Date(Date.parse(q.now)).toISOString()
            : undefined,
        },
      };
    }

    if (!String(q?.spec || "").trim()) return { ok: false, error: "SPEC_MISSING_FIELDS" };
    let spec = null;
    try {
      spec = JSON.parse(q.spec);
    } catch {
      return { ok: false, error: "SPEC_MISSING_FIELDS" };
    }
    if (!spec || typeof spec !== "object" || spec.version !== VA_VERSION) {
      return { ok: false, error: "SPEC_MISSING_FIELDS" };
    }
    const expected = checksumSpec({ ...spec, checksum: undefined });
    if (expected !== spec.checksum) return { ok: false, error: "CHECKSUM_MISMATCH" };
    if (!String(q?.domain || "").trim()) return { ok: false, error: "VENDOR_MISSING_DOMAIN" };
    return {
      ok: true,
      value: {
        mode,
        spec,
        domain: String(q.domain).trim(),
        amount_atomic: Number(q.amount_atomic || 0),
      },
    };
  },
  async run(v) {
    if (v.mode === "check") {
      const e = evaluateVendor(v.spec, { domain: v.domain, amount_atomic: v.amount_atomic }, new Date().toISOString());
      return {
        ok: true,
        result: {
          mode: "check",
          verdict: e.verdict,
          flags: e.flags,
          headline: e.headline,
          action: e.action,
          source_note: e.source_note,
          context_note: "spend-control family: x402-vendor-allowlist (who may be paid), x402-payment-policy (how disputes resolve), x402-payer-attestation (who is paying)",
          money_note: "a checksummed allowlist turns agent spend from open-ended trust into a signed, expiring, human-gated budget",
        },
      };
    }
    const spec = makeAllowlist(v);
    const selfOk = spec.self_check && spec.self_check.passed;
    return {
      ok: true,
      result: {
        mode: "make",
        spec,
        self_check: spec.self_check,
        headline: `va.v1 allowlist ready for ${spec.owner}: ${spec.vendor_count} vendor domain(s), cap ${spec.max_total_spend_atomic_per_day} atomic/day, human approval above ${spec.human_approval_above_atomic} atomic, expires ${spec.expires_at}${selfOk ? "" : " (SELF-CHECK FAILED - do not ship)"}`,
        action: "ship the checksummed spec with the agent; re-sign via mode=make before expires_at",
        source_note: "grounded in least-privilege agent spending: an agent pays only domains pre-signed into a checksummed va.v1 allowlist, over the human line it must ask, past expiry it must not pay at all",
        context_note: "spend-control family: x402-vendor-allowlist (who may be paid), x402-payment-policy (how disputes resolve), x402-payer-attestation (who is paying)",
        money_note: "a checksummed allowlist turns agent spend from open-ended trust into a signed, expiring, human-gated budget",
      },
    };
  },
};
