// x402-liability-terms: machine-readable liability terms block for a paid
// x402 endpoint - the who-pays-when-it-breaks piece the agentic-economy panel
// named as missing ("an agent buying from an endpoint with no liability terms
// is buying unlimited tail risk on behalf of its owner"). A seller who
// publishes a canonical lt.v1 block caps the tail before the owner asks.
//   mode=make  -> build a canonical lt.v1 liability block (responsible party,
//                 agent-vs-owner liability split, cap, governing note,
//                 contact).
//   mode=check -> grade an existing block: is it complete, agent-readable,
//                 unambiguous? Verdicts: lt_ready / lt_partial / lt_missing.
// Pure offline logic, deterministic. $0.002 on Base. Preview at
// /api/x402/x402-liability-terms-preview.

export const LIABILITY_VERSION = "lt.v1";

export function makeLiabilityTerms({ endpoint, responsible_party, agent_share_pct, owner_share_pct, cap_usdc, governing_note, contact }) {
  const agentPct = agent_share_pct != null && Number(agent_share_pct) !== 0 ? Number(agent_share_pct) : 0;
  const ownerPct = owner_share_pct != null && Number(owner_share_pct) !== 0 ? Number(owner_share_pct) : 100 - agentPct;
  return {
    version: LIABILITY_VERSION,
    endpoint: String(endpoint || ""),
    responsible_party: String(responsible_party || ""),
    liability_split: { agent_pct: agentPct, owner_pct: ownerPct },
    cap_usdc: Number(cap_usdc) || 10,
    governing_note: String(governing_note || "seller-declared terms; disputes filed per the published dispute log; governed by the seller's stated jurisdiction"),
    contact: String(contact || ""),
    binding: "seller_declared",
  };
}

// Pure grading: score a liability terms block (or the absence of one).
export function gradeLiabilityTerms(terms) {
  const S = {};
  const fixes = [];
  const set = (name, ok, fix) => {
    S[name] = !!ok;
    if (!ok && fix) fixes.push(fix);
  };

  set("block_present", !!terms && typeof terms === "object", "add a liability_terms block to your manifest - without one, the buyer's owner inherits unlimited tail risk");

  if (!terms || typeof terms !== "object") {
    return { verdict: "lt_missing", score: 0, signals: S, passed: 0, total: 8, fixes };
  }

  set("version_declared", terms.version === LIABILITY_VERSION, `declare version "${LIABILITY_VERSION}" so parsers know the shape`);
  set("party_given", typeof terms.responsible_party === "string" && terms.responsible_party.trim().length >= 3, "name the responsible party (who answers when the endpoint fails)");
  const split = terms.liability_split || {};
  const a = Number(split.agent_pct);
  const o = Number(split.owner_pct);
  set("split_valid", Number.isFinite(a) && Number.isFinite(o) && a >= 0 && o >= 0 && a + o === 100, "set liability_split so agent_pct + owner_pct = 100 (both non-negative)");
  const cap = Number(terms.cap_usdc);
  set("cap_sane", Number.isFinite(cap) && cap > 0 && cap <= 10000, "set cap_usdc (1 to 10000; 10 is the honest default) - an uncapped liability is no liability terms at all");
  set("note_given", typeof terms.governing_note === "string" && terms.governing_note.trim().length >= 20, "state the governing note: which dispute process and jurisdiction the terms answer to");
  set("endpoint_given", typeof terms.endpoint === "string" && /^https:\/\/\S+/.test(terms.endpoint || ""), "point the terms at the exact paid endpoint (absolute https URL)");
  set("contact_given", typeof terms.contact === "string" && /.+@.+\..+/.test(terms.contact || ""), "give a contact (email) liability notices go to");
  set("binding_declared", typeof terms.binding === "string" && terms.binding.length > 3, "declare binding (seller_declared or escrow_backed) so agents know what stands behind the cap");

  const total = 9;
  const passed = Object.values(S).filter(Boolean).length;
  const verdict = passed === total ? "lt_ready" : passed >= 5 ? "lt_partial" : "lt_missing";
  return { verdict, score: Math.round((passed / total) * 100), signals: S, passed, total, fixes };
}

export const liabilityTermsTool = {
  slug: "x402-liability-terms",
  path: "/api/x402/x402-liability-terms",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Liability Terms",
  tags: ["trust", "ai-agents"],
  description:
    "x402-liability-terms: machine-readable liability terms for a paid x402 endpoint. mode=make builds a canonical lt.v1 block (responsible party, agent-vs-owner liability split summing to 100, per-incident cap_usdc, governing note, contact); mode=check grades an existing block and returns the verdict (lt_ready / lt_partial / lt_missing), all signals and the exact fix list. Cap the tail before the owner asks. Offline, deterministic. $0.002 on Base.",
  params: {
    mode: { description: "make (default) or check" },
    endpoint: { description: "mode=make: the paid endpoint URL the terms cover" },
    responsible_party: { description: "mode=make: who answers when the endpoint fails" },
    agent_share_pct: { description: "mode=make: percent of liability on the agent (default 0)" },
    owner_share_pct: { description: "mode=make: percent of liability on the owner (default 100 - agent_share_pct)" },
    cap_usdc: { description: "mode=make: per-incident liability cap in USDC (default 10)" },
    governing_note: { description: "mode=make: governing process / jurisdiction note" },
    contact: { description: "mode=make: liability notice contact email" },
    terms: { description: "mode=check: the lt.v1 (or any) liability block JSON to grade" },
  },
  required: [],
  exampleQuery: { mode: "make", endpoint: "https://seller.example/api/paid", responsible_party: "Seller Ltd", cap_usdc: "10", contact: "legal@seller.example" },
  outputSchema: {
    type: "object",
    properties: { mode: { type: "string" }, verdict: { type: "string" }, terms: { type: "object" }, "self_check": { "type": "object" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" }, "money_note": { "type": "string" } },
  },
  outputExample: {
      "mode": "make",
      "terms": {
        "version": "lt.v1",
        "endpoint": "https://seller.example/api/paid",
        "responsible_party": "Seller Ltd",
        "liability_split": {
          "agent_pct": 0,
          "owner_pct": 100
        },
        "cap_usdc": 10,
        "governing_note": "seller-declared terms; disputes filed per the published dispute log; governed by the seller's stated jurisdiction",
        "contact": "legal@seller.example",
        "binding": "seller_declared"
      },
      "self_check": {
        "verdict": "lt_ready",
        "score": 100
      },
      "headline": "lt.v1 block ready: Seller Ltd answers, 0/100 agent/owner split, 10 USDC per-incident cap",
      "action": "embed this block as liability_terms in your x402 manifest, then re-register in catalogs",
      "source_note": "agentic-economy consensus (TechCrunch Disrupt 2026 agentic-economy panel): an agent buying from an endpoint without liability terms buys unlimited tail risk on its owner's behalf",
      "context_note": "trust family: x402-refund-sla (refund path), x402-dispute-log-spec (dispute format), x402-liability-terms (liability cap)",
      "money_note": "a capped liability is a sellable promise; an uncapped one is a silent no from every owner"
    },
  validate(q) {
    const mode = String(q?.mode || "make").toLowerCase();
    if (!["make", "check"].includes(mode)) return { ok: false, error: "mode_must_be_make_or_check" };
    if (mode === "make") {
      const a = q?.agent_share_pct != null ? Number(q.agent_share_pct) : 0;
      const o = q?.owner_share_pct != null ? Number(q.owner_share_pct) : 100 - a;
      if (!Number.isFinite(a) || !Number.isFinite(o) || a < 0 || o < 0 || a + o !== 100) return { ok: false, error: "shares_must_sum_100" };
      const cap = q?.cap_usdc != null ? Number(q.cap_usdc) : 10;
      if (!Number.isFinite(cap) || cap <= 0 || cap > 10000) return { ok: false, error: "cap_out_of_range" };
      return { ok: true, value: { mode, endpoint: String(q?.endpoint || "").trim(), responsible_party: String(q?.responsible_party || "").trim(), agent_share_pct: a, owner_share_pct: o, cap_usdc: cap, governing_note: String(q?.governing_note || "").trim(), contact: String(q?.contact || "").trim() } };
    }
    if (!String(q?.terms || "").trim()) return { ok: false, error: "terms_required_for_check" };
    return { ok: true, value: { mode, terms: String(q.terms) } };
  },
  async run(v) {
    const sourceNote = "agentic-economy consensus (TechCrunch Disrupt 2026 agentic-economy panel): an agent buying from an endpoint without liability terms buys unlimited tail risk on its owner's behalf";
    if (v.mode === "check") {
      let terms = null;
      try {
        terms = JSON.parse(v.terms);
      } catch {}
      const g = gradeLiabilityTerms(terms);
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
            g.verdict === "lt_ready"
              ? `lt_ready: ${g.passed}/${g.total} terms signals pass - agents' owners can bound their risk before paying`
              : g.verdict === "lt_partial"
                ? `lt_partial: ${g.passed}/${g.total} signals pass - owners will still assume the worst`
                : "lt_missing: no readable liability terms - buyers price in unlimited tail risk",
          action: g.fixes.length ? `fix in order: ${g.fixes.slice(0, 3).join(" | ")}` : "keep the cap and governing note current when the service changes",
          source_note: sourceNote,
          context_note: "trust family: x402-refund-sla (refund path), x402-dispute-log-spec (dispute format), x402-liability-terms (liability cap)",
          money_note: "a capped liability is a sellable promise; an uncapped one is a silent no from every owner",
        },
      };
    }
    const terms = makeLiabilityTerms(v);
    const g = gradeLiabilityTerms(terms);
    return {
      ok: true,
      result: {
        mode: "make",
        terms,
        self_check: { verdict: g.verdict, score: g.score },
        headline: `lt.v1 block ready: ${terms.responsible_party || "UNNAMED party"} answers, ${terms.liability_split.agent_pct}/${terms.liability_split.owner_pct} agent/owner split, ${terms.cap_usdc} USDC per-incident cap`,
        action: "embed this block as liability_terms in your x402 manifest, then re-register in catalogs",
        source_note: sourceNote,
        context_note: "trust family: x402-refund-sla (refund path), x402-dispute-log-spec (dispute format), x402-liability-terms (liability cap)",
        money_note: "a capped liability is a sellable promise; an uncapped one is a silent no from every owner",
      },
    };
  },
};
