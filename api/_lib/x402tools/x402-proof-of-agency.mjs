// x402-proof-of-agency: a portable "this agent represents me" declaration.
// Agents get 402-challenged by sellers who have no idea who is on the other
// side of the payment. A canonical poa.v1 block lets an agent present the
// principal it acts for, the scopes it was granted, and when the grant ends.
//   mode=make  -> build a canonical poa.v1 proof-of-agency block (agent_id,
//                 principal_ref, scopes of action, expiry, signature
//                 placeholder) ready to embed in agent manifests / requests.
//   mode=check -> grade any poa block: is it complete and seller-readable?
//                 Verdicts: poa_ready / poa_partial / poa_missing.
// Pure offline logic, deterministic. $0.002 on Base. Preview at
// /api/x402/x402-proof-of-agency-preview.

export const POA_VERSION = "poa.v1";
export const SIGNATURE_PLACEHOLDER = "unsigned_placeholder";

export function makePoa({ agent_id, principal_ref, scopes, expiry, expiry_absent, binding }) {
  const list = Array.isArray(scopes)
    ? scopes
    : String(scopes || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
  const noExpiry = !!expiry_absent;
  return {
    version: POA_VERSION,
    agent_id: String(agent_id || ""),
    principal_ref: String(principal_ref || ""),
    scopes: list,
    expiry: noExpiry ? null : String(expiry || "").trim() || null,
    expiry_mode: noExpiry ? "no_expiry" : String(expiry || "").trim() ? "dated" : "unset",
    signature: SIGNATURE_PLACEHOLDER,
    binding: String(binding || "principal_declared"),
  };
}

function parseDate(s) {
  if (!s || typeof s !== "string") return null;
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : null;
}

// Pure grading: score a poa block (or the absence of one).
export function gradePoa(poa, now = Date.now()) {
  const S = {};
  const fixes = [];
  const set = (name, ok, fix) => {
    S[name] = !!ok;
    if (!ok && fix) fixes.push(fix);
  };

  set("block_present", !!poa && typeof poa === "object" && !Array.isArray(poa), "add a proof_of_agency block - without one, sellers assume the agent acts for nobody");

  if (!poa || typeof poa !== "object") {
    return { verdict: "poa_missing", score: 0, signals: S, passed: 0, total: 7, fixes };
  }

  set("version_declared", poa.version === POA_VERSION, `declare version "${POA_VERSION}" so sellers know the shape`);
  set(
    "agent_id_given",
    typeof poa.agent_id === "string" && poa.agent_id.trim().length >= 3,
    "give agent_id - the stable identifier a seller can log and recognize on repeat visits"
  );
  set(
    "principal_ref_given",
    typeof poa.principal_ref === "string" && poa.principal_ref.trim().length >= 3,
    "give principal_ref - who the agent represents (wallet, org id or domain); an agent with no principal is an agent nobody answers for"
  );
  set(
    "scopes_listed",
    Array.isArray(poa.scopes) &&
      poa.scopes.length > 0 &&
      poa.scopes.every((c) => typeof c === "string" && c.trim().length > 3),
    'list the scopes of action (e.g. "purchase_up_to_0.05_usdc", "browse_catalog") - scope-less authority is unreadable authority'
  );
  const explicitNone =
    poa.expiry_mode === "no_expiry" ||
    poa.expiry_absent === true;
  const ts = parseDate(poa.expiry);
  set(
    "expiry_declared",
    (ts !== null && ts > now) || explicitNone,
    'declare expiry: either a future date, or an explicit no-expiry declaration (expiry_mode "no_expiry") - silence means the seller must assume the grant already lapsed'
  );
  set(
    "binding_declared",
    typeof poa.binding === "string" && poa.binding.trim().length > 3,
    "declare binding (principal_declared or signature_backed) so the seller knows what stands behind the claim"
  );

  const total = 7;
  const passed = Object.values(S).filter(Boolean).length;
  const verdict = passed === total ? "poa_ready" : passed >= 4 ? "poa_partial" : "poa_missing";
  return { verdict, score: Math.round((passed / total) * 100), signals: S, passed, total, fixes };
}

export const proofOfAgencyTool = {
  slug: "x402-proof-of-agency",
  path: "/api/x402/x402-proof-of-agency",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Proof of Agency",
  tags: ["trust", "ai-agents"],
  description:
    "x402-proof-of-agency: a portable 'this agent represents me' declaration. mode=make builds a canonical poa.v1 block (agent_id, principal_ref, scopes of action, expiry, signature placeholder) an agent presents to sellers; mode=check grades any poa block on 7 signals (present, version, agent_id, principal_ref, scopes, expiry, binding) with verdict poa_ready / poa_partial / poa_missing and the exact fix list. Offline, deterministic. $0.002 on Base.",
  params: {
    mode: { description: "make (default) or check" },
    agent_id: { description: "mode=make: the agent's stable identifier" },
    principal_ref: { description: "mode=make: who the agent represents (wallet, org id, domain)" },
    scopes: { description: "mode=make: comma-separated scopes, e.g. purchase_up_to_0.05_usdc,browse_catalog" },
    expiry: { description: "mode=make: expiry date (ISO), or set expiry_absent=true for explicit no-expiry" },
    expiry_absent: { description: "mode=make: true to declare no expiry explicitly" },
    binding: { description: "mode=make: principal_declared (default) or signature_backed" },
    poa: { description: "mode=check: the poa.v1 (or any) proof-of-agency block JSON to grade" },
  },
  required: [],
  exampleQuery: { mode: "make", agent_id: "buyer-agent-7", principal_ref: "0xABC...def", scopes: "purchase_up_to_0.05_usdc,browse_catalog", expiry: "2027-06-30", binding: "principal_declared" },
  outputSchema: {
    type: "object",
    properties: { mode: { type: "string" }, verdict: { type: "string" }, poa: { type: "object" }, "self_check": { "type": "object" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" }, "money_note": { "type": "string" } },
  },
  outputExample: {
      "mode": "make",
      "poa": {
        "version": "poa.v1",
        "agent_id": "buyer-agent-7",
        "principal_ref": "0xABC...def",
        "scopes": [
          "purchase_up_to_0.05_usdc",
          "browse_catalog"
        ],
        "expiry": "2027-06-30",
        "expiry_mode": "dated",
        "signature": "unsigned_placeholder",
        "binding": "principal_declared"
      },
      "self_check": {
        "verdict": "poa_ready",
        "score": 100
      },
      "headline": "poa.v1 block ready: buyer-agent-7 for 0xABC...def, 2 scope(s), expiry 2027-06-30",
      "action": "present this block with your first request to a seller; replace the signature placeholder before shipping anything binding",
      "source_note": "agentic-economy consensus: sellers 402-challenge agents they cannot attribute - a principal declaration plus scopes answers 'who is on the other side of this payment'",
      "context_note": "identity family: x402-proof-of-agency (agent->principal), x402-payer-attestation (buyer self-attestation), x402-seller-identity (seller card)",
      "money_note": "an unattributed agent pays full friction; a scoped one pays the sticker price"
    },
  validate(q) {
    const mode = String(q?.mode || "make").toLowerCase();
    if (!["make", "check"].includes(mode)) return { ok: false, error: "mode_must_be_make_or_check" };
    if (mode === "make") {
      if (!String(q?.agent_id || "").trim()) return { ok: false, error: "agent_id_required_for_make" };
      if (!String(q?.principal_ref || "").trim()) return { ok: false, error: "principal_ref_required_for_make" };
      if (!String(q?.scopes || "").trim() && !Array.isArray(q?.scopes)) return { ok: false, error: "scopes_required_for_make" };
      if (q?.expiry != null && String(q.expiry).trim() && Number.isNaN(Date.parse(String(q.expiry)))) return { ok: false, error: "expiry_not_parseable_date" };
      return { ok: true, value: { mode, agent_id: String(q.agent_id).trim(), principal_ref: String(q.principal_ref).trim(), scopes: String(q.scopes || "").trim(), expiry: String(q?.expiry || "").trim(), expiry_absent: q?.expiry_absent === true || String(q?.expiry_absent || "").toLowerCase() === "true", binding: String(q?.binding || "").trim() } };
    }
    if (!String(q?.poa || "").trim()) return { ok: false, error: "poa_required_for_check" };
    return { ok: true, value: { mode, poa: String(q.poa) } };
  },
  async run(v) {
    const sourceNote = "agentic-economy consensus: sellers 402-challenge agents they cannot attribute - a principal declaration plus scopes answers 'who is on the other side of this payment'";
    if (v.mode === "check") {
      let poa = null;
      try {
        poa = JSON.parse(v.poa);
      } catch {}
      const g = gradePoa(poa);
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
            g.verdict === "poa_ready"
              ? `poa_ready: ${g.passed}/${g.total} agency signals pass - a seller can attribute this agent to a principal`
              : g.verdict === "poa_partial"
                ? `poa_partial: ${g.passed}/${g.total} signals pass - sellers will still hesitate to honor the grant`
                : "poa_missing: no readable proof of agency - treat the caller as unattributed",
          action: g.fixes.length ? `fix in order: ${g.fixes.slice(0, 3).join(" | ")}` : "re-present the block whenever scopes or expiry change",
          source_note: sourceNote,
          context_note: "identity family: x402-proof-of-agency (agent->principal), x402-payer-attestation (buyer self-attestation), x402-seller-identity (seller card)",
          money_note: "an unattributed agent pays full friction; a scoped one pays the sticker price",
        },
      };
    }
    const poa = makePoa(v);
    const g = gradePoa(poa);
    return {
      ok: true,
      result: {
        mode: "make",
        poa,
        self_check: { verdict: g.verdict, score: g.score },
        headline: `poa.v1 block ready: ${poa.agent_id} for ${poa.principal_ref}, ${poa.scopes.length} scope(s), expiry ${poa.expiry || "explicitly none"}`,
        action: "present this block with your first request to a seller; replace the signature placeholder before shipping anything binding",
        source_note: sourceNote,
        context_note: "identity family: x402-proof-of-agency (agent->principal), x402-payer-attestation (buyer self-attestation), x402-seller-identity (seller card)",
        money_note: "an unattributed agent pays full friction; a scoped one pays the sticker price",
      },
    };
  },
};
