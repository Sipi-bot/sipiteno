// x402-seller-identity: a human-verifiable identity card for a paid endpoint.
// Agents pay strangers on every 402. A canonical si.v1 block lets a seller
// show who operates the endpoint, where they are, and how long they have
// existed - the minimum an agent's owner needs before authorizing payment.
//   mode=make  -> build a canonical si.v1 seller identity block (operator
//                 name, endpoint, contact, jurisdiction, since date) ready
//                 to embed in an x402 manifest.
//   mode=check -> grade any si block: is it complete and agent-readable?
//                 Verdicts: si_ready / si_partial / si_missing.
// Pure offline logic, deterministic. $0.002 on Base. Preview at
// /api/x402/x402-seller-identity-preview.

export const SI_VERSION = "si.v1";

export function makeSi({ operator_name, endpoint, contact, jurisdiction, since }) {
  return {
    version: SI_VERSION,
    operator_name: String(operator_name || "").trim(),
    endpoint: String(endpoint || "").trim(),
    contact: String(contact || "").trim(),
    jurisdiction: String(jurisdiction || "").trim(),
    since: String(since || "").trim() || null,
    identity: "seller_declared",
  };
}

function isHttpsUrl(s) {
  if (typeof s !== "string") return false;
  try {
    const u = new URL(s.trim());
    return u.protocol === "https:" && !!u.hostname;
  } catch {
    return false;
  }
}

// Pure grading: score an si block (or the absence of one).
export function gradeSi(si, now = Date.now()) {
  const S = {};
  const fixes = [];
  const set = (name, ok, fix) => {
    S[name] = !!ok;
    if (!ok && fix) fixes.push(fix);
  };

  set("block_present", !!si && typeof si === "object" && !Array.isArray(si), "add a seller_identity block to your manifest - agents buying from an unnamed operator are buying from nobody");

  if (!si || typeof si !== "object") {
    return { verdict: "si_missing", score: 0, signals: S, passed: 0, total: 7, fixes };
  }

  set("version_declared", si.version === SI_VERSION, `declare version "${SI_VERSION}" so parsers know the shape`);
  set(
    "operator_named",
    typeof si.operator_name === "string" && si.operator_name.trim().length >= 2,
    "give operator_name - the legal or trading name a dispute can be filed against"
  );
  set(
    "endpoint_given",
    isHttpsUrl(si.endpoint),
    "give the exact paid endpoint as an absolute https URL so the card binds to the thing being paid"
  );
  set(
    "contact_given",
    typeof si.contact === "string" && /.+@.+\..+/.test(si.contact || ""),
    "give a contact email - unreachable sellers get filtered out by agent owners first"
  );
  set(
    "jurisdiction_declared",
    typeof si.jurisdiction === "string" && si.jurisdiction.trim().length >= 2,
    "declare jurisdiction (e.g. 'US-Delaware', 'CY', 'none_stated') - owners route their risk tolerance by it"
  );
  const sinceTs = Date.parse(si.since || "");
  set(
    "since_declared",
    Number.isFinite(sinceTs) && sinceTs < now,
    "give the since date the operation started (a real past date) - a seller with no history sells at a discount"
  );

  const total = 7;
  const passed = Object.values(S).filter(Boolean).length;
  const verdict = passed === total ? "si_ready" : passed >= 4 ? "si_partial" : "si_missing";
  return { verdict, score: Math.round((passed / total) * 100), signals: S, passed, total, fixes };
}

export const sellerIdentityTool = {
  slug: "x402-seller-identity",
  path: "/api/x402/x402-seller-identity",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Seller Identity",
  tags: ["trust", "ai-agents"],
  description:
    "x402-seller-identity: a human-verifiable identity card for a paid endpoint. mode=make builds a canonical si.v1 block (operator name, endpoint, contact, jurisdiction, since date); mode=check grades any si block on 7 signals (present, version, operator, endpoint, contact, jurisdiction, since) with verdict si_ready / si_partial / si_missing and the exact fix list. Show who stands behind the endpoint. Offline, deterministic. $0.002 on Base.",
  params: {
    mode: { description: "make (default) or check" },
    operator_name: { description: "mode=make: legal or trading name of the operator" },
    endpoint: { description: "mode=make: the exact paid endpoint (absolute https URL)" },
    contact: { description: "mode=make: contact email" },
    jurisdiction: { description: "mode=make: jurisdiction, e.g. US-Delaware, CY, none_stated" },
    since: { description: "mode=make: date operations started (ISO)" },
    si: { description: "mode=check: the si.v1 (or any) seller identity block JSON to grade" },
  },
  required: [],
  exampleQuery: { mode: "make", operator_name: "Sipiteno Ltd", endpoint: "https://seller.example/api/paid", contact: "support@seller.example", jurisdiction: "CY", since: "2024-03-01" },
  outputSchema: {
    type: "object",
    properties: { mode: { type: "string" }, verdict: { type: "string" }, si: { type: "object" }, "self_check": { "type": "object" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" }, "money_note": { "type": "string" } },
  },
  outputExample: {
      "mode": "make",
      "si": {
        "version": "si.v1",
        "operator_name": "Sipiteno Ltd",
        "endpoint": "https://seller.example/api/paid",
        "contact": "support@seller.example",
        "jurisdiction": "CY",
        "since": "2024-03-01",
        "identity": "seller_declared"
      },
      "self_check": {
        "verdict": "si_ready",
        "score": 100
      },
      "headline": "si.v1 block ready: Sipiteno Ltd behind https://seller.example/api/paid, jurisdiction CY, since 2024-03-01",
      "action": "embed this block as seller_identity in your x402 manifest, then re-register in catalogs",
      "source_note": "agentic-economy consensus: agent owners authorize spend only against sellers they can name, reach and locate - an identity card is the entry ticket to agent carts",
      "context_note": "identity family: x402-proof-of-agency (agent->principal), x402-payer-attestation (buyer self-attestation), x402-seller-identity (seller card)",
      "money_note": "a named seller sells at sticker price; an anonymous one sells at a discount nobody pays"
    },
  validate(q) {
    const mode = String(q?.mode || "make").toLowerCase();
    if (!["make", "check"].includes(mode)) return { ok: false, error: "mode_must_be_make_or_check" };
    if (mode === "make") {
      if (!String(q?.operator_name || "").trim()) return { ok: false, error: "operator_name_required_for_make" };
      if (!isHttpsUrl(String(q?.endpoint || ""))) return { ok: false, error: "endpoint_must_be_absolute_https_url" };
      if (q?.since != null && String(q.since).trim() && Number.isNaN(Date.parse(String(q.since)))) return { ok: false, error: "since_not_parseable_date" };
      return { ok: true, value: { mode, operator_name: String(q.operator_name).trim(), endpoint: String(q.endpoint).trim(), contact: String(q?.contact || "").trim(), jurisdiction: String(q?.jurisdiction || "").trim(), since: String(q?.since || "").trim() } };
    }
    if (!String(q?.si || "").trim()) return { ok: false, error: "si_required_for_check" };
    return { ok: true, value: { mode, si: String(q.si) } };
  },
  async run(v) {
    const sourceNote = "agentic-economy consensus: agent owners authorize spend only against sellers they can name, reach and locate - an identity card is the entry ticket to agent carts";
    if (v.mode === "check") {
      let si = null;
      try {
        si = JSON.parse(v.si);
      } catch {}
      const g = gradeSi(si);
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
            g.verdict === "si_ready"
              ? `si_ready: ${g.passed}/${g.total} identity signals pass - agents and their owners can name, reach and locate this seller`
              : g.verdict === "si_partial"
                ? `si_partial: ${g.passed}/${g.total} signals pass - owners will still route around this seller`
                : "si_missing: no readable seller identity - agents price this seller as anonymous risk",
          action: g.fixes.length ? `fix in order: ${g.fixes.slice(0, 3).join(" | ")}` : "keep the card current when operator, endpoint or contact changes",
          source_note: sourceNote,
          context_note: "identity family: x402-proof-of-agency (agent->principal), x402-payer-attestation (buyer self-attestation), x402-seller-identity (seller card)",
          money_note: "a named seller sells at sticker price; an anonymous one sells at a discount nobody pays",
        },
      };
    }
    const si = makeSi(v);
    const g = gradeSi(si);
    return {
      ok: true,
      result: {
        mode: "make",
        si,
        self_check: { verdict: g.verdict, score: g.score },
        headline: `si.v1 block ready: ${si.operator_name} behind ${si.endpoint}, jurisdiction ${si.jurisdiction || "NOT SET - add jurisdiction"}, since ${si.since || "NOT SET - add since"}`,
        action: "embed this block as seller_identity in your x402 manifest, then re-register in catalogs",
        source_note: sourceNote,
        context_note: "identity family: x402-proof-of-agency (agent->principal), x402-payer-attestation (buyer self-attestation), x402-seller-identity (seller card)",
        money_note: "a named seller sells at sticker price; an anonymous one sells at a discount nobody pays",
      },
    };
  },
};
