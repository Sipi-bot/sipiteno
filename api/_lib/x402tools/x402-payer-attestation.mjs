// x402-payer-attestation: a buyer agent's self-attestation for sellers.
// Sellers see a wallet and a 402 payment, but no human-readable "who is
// paying, for whom, and how much can it spend". A canonical pa.v1 block is
// the buyer-side counterpart to a proof of agency: identity wallet,
// principal, spend envelope, contact.
//   mode=make  -> build a canonical pa.v1 self-attestation block ready to
//                 attach to buyer requests or an agent card.
//   mode=check -> grade any pa block: is it complete and seller-readable?
//                 Verdicts: pa_ready / pa_partial / pa_missing.
// Pure offline logic, deterministic. $0.002 on Base. Preview at
// /api/x402/x402-payer-attestation-preview.

export const PA_VERSION = "pa.v1";

export function makePa({ identity_wallet, principal, max_per_call_usdc, max_daily_usdc, contact, attestation }) {
  return {
    version: PA_VERSION,
    identity_wallet: String(identity_wallet || "").trim(),
    principal: String(principal || "").trim(),
    spend_envelope: {
      max_per_call_usdc: Number(max_per_call_usdc) || 0.01,
      max_daily_usdc: Number(max_daily_usdc) || 0.25,
    },
    contact: String(contact || "").trim(),
    attestation: String(attestation || "self_declared"),
  };
}

function isWallet(s) {
  return typeof s === "string" && /^0x[0-9a-fA-F]{40}$/.test(s.trim());
}

// Pure grading: score a pa block (or the absence of one).
export function gradePa(pa) {
  const S = {};
  const fixes = [];
  const set = (name, ok, fix) => {
    S[name] = !!ok;
    if (!ok && fix) fixes.push(fix);
  };

  set("block_present", !!pa && typeof pa === "object" && !Array.isArray(pa), "add a payer_attestation block - without one, a seller is selling to an anonymous wallet");

  if (!pa || typeof pa !== "object") {
    return { verdict: "pa_missing", score: 0, signals: S, passed: 0, total: 7, fixes };
  }

  set("version_declared", pa.version === PA_VERSION, `declare version "${PA_VERSION}" so parsers know the shape`);
  set(
    "wallet_given",
    isWallet(pa.identity_wallet),
    "give identity_wallet as a 0x + 40-hex address - a seller must be able to match the attestation to the paying address"
  );
  set(
    "principal_given",
    typeof pa.principal === "string" && pa.principal.trim().length >= 3,
    "give principal - who ultimately owns this spending (a contact for 'why did your agent buy this')"
  );
  const env = pa.spend_envelope || {};
  const perCall = Number(env.max_per_call_usdc);
  const daily = Number(env.max_daily_usdc);
  set(
    "envelope_declared",
    Number.isFinite(perCall) && perCall > 0 && Number.isFinite(daily) && daily > 0,
    "declare a spend envelope (max_per_call_usdc and max_daily_usdc above 0) - sellers trust a bounded buyer"
  );
  set(
    "contact_given",
    typeof pa.contact === "string" && /.+@.+\..+/.test(pa.contact || ""),
    "give a contact email for disputes - a payer nobody can reach is a payer nobody refunds"
  );
  set(
    "self_attested_declared",
    typeof pa.attestation === "string" && pa.attestation.trim().length > 3,
    'declare attestation kind (e.g. "self_declared") so sellers know exactly what stands behind the claims'
  );

  const total = 7;
  const passed = Object.values(S).filter(Boolean).length;
  const verdict = passed === total ? "pa_ready" : passed >= 4 ? "pa_partial" : "pa_missing";
  return { verdict, score: Math.round((passed / total) * 100), signals: S, passed, total, fixes };
}

export const payerAttestationTool = {
  slug: "x402-payer-attestation",
  path: "/api/x402/x402-payer-attestation",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Payer Attestation",
  tags: ["trust", "ai-agents"],
  description:
    "x402-payer-attestation: a buyer agent's self-attestation for sellers. mode=make builds a canonical pa.v1 block (identity wallet, principal, spend envelope, contact); mode=check grades any pa block on 7 signals (present, version, wallet, principal, envelope, contact, self-attested) with verdict pa_ready / pa_partial / pa_missing and the exact fix list. Sellers see who is paying before the first 402. Offline, deterministic. $0.002 on Base.",
  params: {
    mode: { description: "make (default) or check" },
    identity_wallet: { description: "mode=make: the payer wallet address (0x + 40 hex)" },
    principal: { description: "mode=make: who ultimately owns this spending" },
    max_per_call_usdc: { description: "mode=make: per-call spend cap (default 0.01)" },
    max_daily_usdc: { description: "mode=make: daily spend cap (default 0.25)" },
    contact: { description: "mode=make: contact email for disputes" },
    attestation: { description: "mode=make: attestation kind (default self_declared)" },
    pa: { description: "mode=check: the pa.v1 (or any) attestation block JSON to grade" },
  },
  required: [],
  exampleQuery: { mode: "make", identity_wallet: "0x1111111111111111111111111111111111111111", principal: "acme-procurement", max_per_call_usdc: "0.05", max_daily_usdc: "0.5", contact: "agents@acme.example" },
  outputSchema: {
    type: "object",
    properties: { mode: { type: "string" }, verdict: { type: "string" }, pa: { type: "object" }, "self_check": { "type": "object" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" }, "money_note": { "type": "string" } },
  },
  outputExample: {
      "mode": "make",
      "pa": {
        "version": "pa.v1",
        "identity_wallet": "0x1111111111111111111111111111111111111111",
        "principal": "acme-procurement",
        "spend_envelope": {
          "max_per_call_usdc": 0.05,
          "max_daily_usdc": 0.5
        },
        "contact": "agents@acme.example",
        "attestation": "self_declared"
      },
      "self_check": {
        "verdict": "pa_ready",
        "score": 100
      },
      "headline": "pa.v1 block ready: 0x1111111111111111111111111111111111111111 for acme-procurement, cap 0.05/call and 0.5/day",
      "action": "attach this block to your buyer requests or agent card so sellers see who is paying",
      "source_note": "agentic-economy consensus: a seller's first question about an agent purchase is 'who is paying' - a bounded, reachable payer answers it before the 402 is even issued",
      "context_note": "identity family: x402-proof-of-agency (agent->principal), x402-payer-attestation (buyer self-attestation), x402-seller-identity (seller card)",
      "money_note": "a bounded buyer is a welcomed buyer; an unbounded one is a risk line-item"
    },
  validate(q) {
    const mode = String(q?.mode || "make").toLowerCase();
    if (!["make", "check"].includes(mode)) return { ok: false, error: "mode_must_be_make_or_check" };
    if (mode === "make") {
      if (!isWallet(String(q?.identity_wallet || ""))) return { ok: false, error: "identity_wallet_must_be_0x40hex" };
      if (!String(q?.principal || "").trim()) return { ok: false, error: "principal_required_for_make" };
      const perCall = q?.max_per_call_usdc != null ? Number(q.max_per_call_usdc) : 0.01;
      const daily = q?.max_daily_usdc != null ? Number(q.max_daily_usdc) : 0.25;
      if (!Number.isFinite(perCall) || perCall <= 0 || perCall > 100) return { ok: false, error: "max_per_call_out_of_range" };
      if (!Number.isFinite(daily) || daily <= 0 || daily > 1000) return { ok: false, error: "max_daily_out_of_range" };
      if (daily < perCall) return { ok: false, error: "max_daily_below_max_per_call" };
      return { ok: true, value: { mode, identity_wallet: String(q.identity_wallet).trim(), principal: String(q.principal).trim(), max_per_call_usdc: perCall, max_daily_usdc: daily, contact: String(q?.contact || "").trim(), attestation: String(q?.attestation || "").trim() } };
    }
    if (!String(q?.pa || "").trim()) return { ok: false, error: "pa_required_for_check" };
    return { ok: true, value: { mode, pa: String(q.pa) } };
  },
  async run(v) {
    const sourceNote = "agentic-economy consensus: a seller's first question about an agent purchase is 'who is paying' - a bounded, reachable payer answers it before the 402 is even issued";
    if (v.mode === "check") {
      let pa = null;
      try {
        pa = JSON.parse(v.pa);
      } catch {}
      const g = gradePa(pa);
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
            g.verdict === "pa_ready"
              ? `pa_ready: ${g.passed}/${g.total} payer signals pass - a seller can attribute and bound this buyer`
              : g.verdict === "pa_partial"
                ? `pa_partial: ${g.passed}/${g.total} signals pass - sellers will still treat this buyer as anonymous`
                : "pa_missing: no readable payer attestation - treat the caller as an anonymous wallet",
          action: g.fixes.length ? `fix in order: ${g.fixes.slice(0, 3).join(" | ")}` : "keep the envelope honest - a cap you cannot honor is worse than no cap",
          source_note: sourceNote,
          context_note: "identity family: x402-proof-of-agency (agent->principal), x402-payer-attestation (buyer self-attestation), x402-seller-identity (seller card)",
          money_note: "a bounded buyer is a welcomed buyer; an unbounded one is a risk line-item",
        },
      };
    }
    const pa = makePa(v);
    const g = gradePa(pa);
    return {
      ok: true,
      result: {
        mode: "make",
        pa,
        self_check: { verdict: g.verdict, score: g.score },
        headline: `pa.v1 block ready: ${pa.identity_wallet} for ${pa.principal}, cap ${pa.spend_envelope.max_per_call_usdc}/call and ${pa.spend_envelope.max_daily_usdc}/day`,
        action: "attach this block to your buyer requests or agent card so sellers see who is paying",
        source_note: sourceNote,
        context_note: "identity family: x402-proof-of-agency (agent->principal), x402-payer-attestation (buyer self-attestation), x402-seller-identity (seller card)",
        money_note: "a bounded buyer is a welcomed buyer; an unbounded one is a risk line-item",
      },
    };
  },
};
