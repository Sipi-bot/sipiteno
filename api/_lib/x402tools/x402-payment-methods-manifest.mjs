// x402-payment-methods-manifest: machine-readable payment-methods manifest for
// x402 sellers. An agent that lands on your endpoint wants to know, before the
// first 402, which rails you accept (x402/USDC/Base, mpp/OUSD/Tempo, ...),
// that your listed price is the same on every rail, and what fallback to use
// when the preferred rail fails. Publish a canonical pm.v1 block and the
// agent's payer picks a rail without a human in the loop.
//   mode=make  -> build a canonical pm.v1 payment-methods block (rails,
//                 parity, fallback rule, discovery links, contact).
//   mode=check -> grade an existing block: is it complete, agent-readable,
//                 unambiguous? Verdicts: pm_ready / pm_partial / pm_missing.
// Pure offline logic, deterministic. $0.002 on Base. Preview at
// /api/x402/x402-payment-methods-manifest-preview.

export const PM_VERSION = "pm.v1";

function normRail(r) {
  if (!r || typeof r !== "object") return null;
  const rail = String(r.rail || "").trim();
  const asset = String(r.asset || "").trim();
  const network = String(r.network || "").trim();
  if (!rail || !asset || !network) return null;
  return {
    rail,
    asset,
    network,
    min_usdc: Number(r.min_usdc) > 0 ? Number(r.min_usdc) : 0.001,
    max_usdc: Number(r.max_usdc) > 0 ? Number(r.max_usdc) : 1000,
  };
}

function maybeParse(x) {
  if (typeof x === "string") {
    try {
      return JSON.parse(x);
    } catch {
      return x;
    }
  }
  return x;
}

export function makePm({ service, rails, price_parity, fallback_rule, discovery_links, contact }) {
  const list = (Array.isArray(rails) ? rails : maybeParse(rails))
    ?.map?.((r) => normRail(r))
    ?.filter?.(Boolean) ?? [];
  const links = (() => {
    const d = maybeParse(discovery_links);
    return d && typeof d === "object" ? d : {};
  })();
  return {
    version: PM_VERSION,
    service: String(service || ""),
    rails: list.length ? list : [
      normRail({ rail: "x402", asset: "USDC", network: "Base" }),
      normRail({ rail: "mpp", asset: "OUSD", network: "Tempo" }),
    ].filter(Boolean),
    price_parity: price_parity !== false,
    fallback_rule: String(fallback_rule || "on preferred-rail failure, retry the next listed rail in order; do not re-charge a rail that returned a 2xx"),
    discovery_links: {
      llms_txt: String(links.llms_txt || ""),
      well_known: String(links.well_known || ""),
    },
    contact: String(contact || ""),
    binding: "seller_declared",
  };
}

// Pure grading: score a payment-methods block (or the absence of one).
export function gradePm(pm) {
  const S = {};
  const fixes = [];
  const set = (name, ok, fix) => {
    S[name] = !!ok;
    if (!ok && fix) fixes.push(fix);
  };

  set("present", !!pm && typeof pm === "object", "add a payment_methods block to your manifest - without one, agents guess your rails and fail on the first 402");

  if (!pm || typeof pm !== "object") {
    return { verdict: "pm_missing", score: 0, signals: S, passed: 0, total: 7, fixes };
  }

  set("version", pm.version === PM_VERSION, `declare version "${PM_VERSION}" so parsers know the shape`);
  const rails = Array.isArray(pm.rails) ? pm.rails : [];
  const eachValid = rails.length >= 1 && rails.every((r) => r && typeof r === "object" && String(r.rail || "").trim() && String(r.asset || "").trim() && String(r.network || "").trim());
  set("rails_listed_valid", eachValid, "list at least one rail, each with rail, asset and network (e.g. x402/USDC/Base, mpp/OUSD/Tempo)");
  set("price_parity_declared", pm.price_parity === true, "declare price_parity true - agents skip sellers whose price differs per rail");
  set("fallback_declared", typeof pm.fallback_rule === "string" && pm.fallback_rule.length >= 20, "state the fallback rule: what a payer should do when the preferred rail fails");
  const dl = pm.discovery_links && typeof pm.discovery_links === "object" ? pm.discovery_links : {};
  const linksOk = [dl.llms_txt, dl.well_known].every((u) => typeof u === "string" && /^https?:\/\/.+/.test(u));
  set("discovery_links_present", linksOk, "give discovery_links: llms_txt and well_known URLs where the manifest is published");
  set("contact", typeof pm.contact === "string" && /.+@.+\..+/.test(pm.contact || ""), "give a contact (email) for rail and settlement questions");

  const total = 7;
  const passed = Object.values(S).filter(Boolean).length;
  const verdict = passed === total ? "pm_ready" : passed >= 4 ? "pm_partial" : "pm_missing";
  return { verdict, score: Math.round((passed / total) * 100), signals: S, passed, total, fixes, rails_count: rails.length };
}

export const paymentMethodsManifestTool = {
  slug: "x402-payment-methods-manifest",
  path: "/api/x402/x402-payment-methods-manifest",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Payment Methods Manifest",
  tags: ["payments", "ai-agents"],
  description:
    "x402-payment-methods-manifest: machine-readable payment-methods manifest for x402 sellers. mode=make builds a canonical pm.v1 block (rails with asset+network+min/max, price parity, fallback rule, discovery links, contact); mode=check grades an existing block (pm_ready / pm_partial / pm_missing) with every signal and the exact fix list. Agents that know your rails - x402/USDC/Base, mpp/OUSD/Tempo - pay on the first try instead of failing on the first 402. Offline, deterministic. $0.002 on Base.",
  params: {
    mode: { description: "make (default) or check" },
    service: { description: "mode=make: your service name or endpoint" },
    rails: { description: "mode=make: JSON array of {rail, asset, network, min_usdc, max_usdc}" },
    price_parity: { description: "mode=make: true when the listed price is identical on every rail" },
    fallback_rule: { description: "mode=make: what a payer should do when the preferred rail fails" },
    discovery_links: { description: "mode=make: JSON object {llms_txt, well_known}" },
    contact: { description: "mode=make: contact email for rail questions" },
    pm: { description: "mode=check: the pm.v1 (or any) payment-methods block JSON to grade" },
  },
  required: [],
  exampleQuery: { mode: "make", service: "https://seller.example", rails: '[{"rail":"x402","asset":"USDC","network":"Base"},{"rail":"mpp","asset":"OUSD","network":"Tempo"}]', price_parity: "true", fallback_rule: "retry next listed rail in order", discovery_links: '{"llms_txt":"https://seller.example/llms.txt","well_known":"https://seller.example/.well-known/x402"}', contact: "pay@seller.example" },
  outputSchema: {
    type: "object",
    properties: { mode: { type: "string" }, verdict: { type: "string" }, pm: { type: "object" }, "self_check": { "type": "object" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" }, "money_note": { "type": "string" } },
  },
  outputExample: {
      "mode": "make",
      "pm": {
        "version": "pm.v1",
        "service": "https://seller.example",
        "rails": [
          {
            "rail": "x402",
            "asset": "USDC",
            "network": "Base",
            "min_usdc": 0.001,
            "max_usdc": 1000
          },
          {
            "rail": "mpp",
            "asset": "OUSD",
            "network": "Tempo",
            "min_usdc": 0.001,
            "max_usdc": 1000
          }
        ],
        "price_parity": true,
        "fallback_rule": "retry next listed rail in order",
        "discovery_links": {
          "llms_txt": "https://seller.example/llms.txt",
          "well_known": "https://seller.example/.well-known/x402"
        },
        "contact": "pay@seller.example",
        "binding": "seller_declared"
      },
      "self_check": {
        "verdict": "pm_ready",
        "score": 100
      },
      "headline": "pm.v1 block ready: 2 rail(s) [x402/USDC/Base, mpp/OUSD/Tempo], parity declared",
      "action": "embed this block as payment_methods in your x402 manifest, then re-register in catalogs",
      "source_note": "agents pay fastest when rails, parity and fallback are declared before the first 402 - the Tempo MPP rail model (mpp/OUSD/Tempo) alongside x402/USDC/Base is the canonical two-rail setup",
      "context_note": "payments family: x402-payment-methods-manifest (rails), x402-bazaar-metadata (card), x402-refund-sla (refund path)",
      "money_note": "every failed first payment attempt is a sale you already lost - declared rails remove the guesswork"
    },
  validate(q) {
    const mode = String(q?.mode || "make").toLowerCase();
    if (!["make", "check"].includes(mode)) return { ok: false, error: "mode_must_be_make_or_check" };
    if (mode === "make") {
      let rails = [];
      if (q?.rails != null && String(q.rails).trim()) {
        try {
          const parsed = JSON.parse(q.rails);
          if (!Array.isArray(parsed)) return { ok: false, error: "rails_must_be_array" };
          rails = parsed;
        } catch {
          return { ok: false, error: "rails_invalid_json" };
        }
      }
      let links = {};
      if (q?.discovery_links != null && String(q.discovery_links).trim()) {
        try {
          const parsed = JSON.parse(q.discovery_links);
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { ok: false, error: "discovery_links_must_be_object" };
          links = parsed;
        } catch {
          return { ok: false, error: "discovery_links_invalid_json" };
        }
      }
      return { ok: true, value: { mode, service: String(q?.service || "").trim(), rails, price_parity: q?.price_parity != null ? String(q.price_parity).toLowerCase() !== "false" : true, fallback_rule: String(q?.fallback_rule || "").trim(), discovery_links: links, contact: String(q?.contact || "").trim() } };
    }
    if (!String(q?.pm || "").trim()) return { ok: false, error: "pm_required_for_check" };
    return { ok: true, value: { mode, pm: String(q.pm) } };
  },
  async run(v) {
    const sourceNote = "agents pay fastest when rails, parity and fallback are declared before the first 402 - the Tempo MPP rail model (mpp/OUSD/Tempo) alongside x402/USDC/Base is the canonical two-rail setup";
    if (v.mode === "check") {
      let pm = null;
      try {
        pm = JSON.parse(v.pm);
      } catch {}
      const g = gradePm(pm);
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
          rails_count: g.rails_count,
          headline:
            g.verdict === "pm_ready"
              ? `pm_ready: ${g.passed}/${g.total} rail signals pass - agents can pick a rail and pay on the first try`
              : g.verdict === "pm_partial"
                ? `pm_partial: ${g.passed}/${g.total} signals pass - payers will still stall on rail selection`
                : g.verdict === "pm_missing"
                  ? "pm_missing: no readable payment-methods block - agents guess your rails and fail"
                  : "pm_missing: block unreadable",
          action: g.fixes.length ? `fix in order: ${g.fixes.slice(0, 3).join(" | ")}` : "keep it current when rails or prices change",
          source_note: sourceNote,
          context_note: "payments family: x402-payment-methods-manifest (rails), x402-bazaar-metadata (card), x402-refund-sla (refund path)",
          money_note: "every failed first payment attempt is a sale you already lost - declared rails remove the guesswork",
        },
      };
    }
    const pm = makePm(v);
    const g = gradePm(pm);
    return {
      ok: true,
      result: {
        mode: "make",
        pm,
        self_check: { verdict: g.verdict, score: g.score },
        headline: `pm.v1 block ready: ${pm.rails.length} rail(s) [${pm.rails.map((r) => `${r.rail}/${r.asset}/${r.network}`).join(", ")}], parity ${pm.price_parity ? "declared" : "NOT DECLARED"}`,
        action: "embed this block as payment_methods in your x402 manifest, then re-register in catalogs",
        source_note: sourceNote,
        context_note: "payments family: x402-payment-methods-manifest (rails), x402-bazaar-metadata (card), x402-refund-sla (refund path)",
        money_note: "every failed first payment attempt is a sale you already lost - declared rails remove the guesswork",
      },
    };
  },
};
