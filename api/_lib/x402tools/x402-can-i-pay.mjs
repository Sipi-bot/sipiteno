import { assertPublicHttpUrl } from "../ssrf-guard.mjs";
// x402-can-i-pay: the buyer's single decision endpoint. Before an agent pays a
// NEW x402 seller it needs one answer: pay / pay with limits / do not pay.
// This tool composes what normally takes four calls: the seller's probe history
// and payTo/price change log from x402-list.com, a fresh unpaid 402 conformance
// probe of the seller's live endpoint (challenge present, scheme exact, payTo
// well-formed, sane price, MPP dialect detection), and third-party corroboration
// (Ontario Protocol directory, the402.dev verified listing, agent-tools.cloud).
// Verdicts: pay / pay_with_limits / do_not_pay / no_market / uncertain.
// $0.003 on Base. Preview at /api/x402/x402-can-i-pay-preview.

const API = "https://x402-list.com/api/v1";
const ONTARIO = "https://ontarioprotocol.com/api/listings";
const ATC = "https://agent-tools.cloud/api/v1/search";
const UA = "sipiteno-can-i-pay/1.0 (attribution: x402-list.com, CC BY 4.0)";
const MAX_SANE_ATOMIC = 50000; // $0.05 per call - above this is not micro-payment territory

function hostOf(raw) {
  try {
    const u = new URL(String(raw).includes("://") ? String(raw) : "https://" + String(raw));
    return u.hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function getJson(url) {
  return fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(9000) }).then((r) => {
    if (!r.ok) throw new Error(`http_${r.status}`);
    return r.json();
  });
}

// Pure grading, separated from fetch so tests run offline.
export function gradeCanIPay(rec, probe, corr) {
  const conditions = [];
  const evidence = {
    payto_changes_90d: rec ? Number(rec.payto_changes_90d) || 0 : null,
    price_moves_30d: rec ? Number(rec.price_moves_30d) || 0 : null,
    distinct_prices: rec ? Number(rec.distinct_price_count) || 0 : null,
    uptime_30d: rec && Number.isFinite(Number(rec.uptime_30d)) ? Number(rec.uptime_30d) : null,
    risk_level: rec ? rec.risk_level || null : null,
    compliance_grade: rec ? rec.compliance_grade || null : null,
    live_challenge: probe ? { present: probe.is402, mpp: probe.mpp, scheme: probe.challenge?.scheme || null } : null,
    catalogs: corr,
  };
  const catalogCount = Object.entries(corr).filter(([k, v]) => v === true && k !== "x402_list").length;

  if (rec === null && probe === null) {
    return { verdict: "uncertain", conditions, evidence, headline: "uncertain: seller history and live endpoint both unreachable" };
  }
  // challenge quality gate
  if (probe && probe.is402 && !validChallenge(probe.challenge)) {
    return { verdict: "do_not_pay", conditions, evidence, headline: "do_not_pay: live 402 exists but the challenge is malformed or pays an invalid address" };
  }
  if (rec) {
    if (String(rec.risk_level || "").toLowerCase() === "high") {
      return { verdict: "do_not_pay", conditions, evidence, headline: "do_not_pay: x402-list risk_level is high for this seller" };
    }
    const pc = Number(rec.payto_changes_90d) || 0;
    if (pc >= 2) {
      return { verdict: "do_not_pay", conditions, evidence, headline: `do_not_pay: payTo changed ${pc} times in 90 days - rug pattern` };
    }
  }

  // limit triggers
  if (rec) {
    const pc = Number(rec.payto_changes_90d) || 0;
    const pm = Number(rec.price_moves_30d) || 0;
    const dp = Number(rec.distinct_price_count) || 0;
    const up = Number.isFinite(Number(rec.uptime_30d)) ? Number(rec.uptime_30d) : null;
    const grade = String(rec.compliance_grade || "").toUpperCase();
    if (pc >= 1) conditions.push(`payTo changed ${pc}x in 90d - pay per call, never prepay`);
    if (pm >= 2) conditions.push(`${pm} price moves in 30d - pin the quote per call`);
    if (dp >= 3) conditions.push(`${dp} distinct prices seen - expect variance, set a per-call cap`);
    if (up !== null && up < 99) conditions.push(`uptime ${up}% - add retry with backoff`);
    if (grade && grade !== "A") conditions.push(`conformance grade ${grade}, not A`);
  }
  if (probe && probe.is402 && Number(probe.challenge?.accepts?.[0]?.amount) > MAX_SANE_ATOMIC) {
    conditions.push("price above $0.05 per call - not micro-payment territory, set budget");
  }
  if (catalogCount === 0) {
    conditions.push("zero third-party catalog corroboration - only the seller's own word so far");
  }

  if (!rec) {
    if (probe && probe.is402 === false) {
      return { verdict: "no_market", conditions, evidence, headline: "no_market: no probe history and the endpoint answers without a 402 - nothing machine-payable here" };
    }
    // unmeasured history but a live valid gate
    conditions.push("no x402-list probe history - unmeasured seller");
    return { verdict: "pay_with_limits", conditions, evidence, headline: "pay_with_limits: live valid 402 but no probe history - small first call only" };
  }
  if (conditions.length > 0) {
    return {
      verdict: "pay_with_limits",
      conditions,
      evidence,
      headline: `pay_with_limits: ${conditions.length} limit(s) - usable under caps (${conditions[0]})`,
    };
  }
  return {
    verdict: "pay",
    conditions,
    evidence,
    headline: `pay: clean history and a valid live challenge${catalogCount ? `, corroborated by ${catalogCount} catalog(s)` : ""}`,
  };
}

function validChallenge(ch) {
  if (!ch || typeof ch !== "object") return false;
  const a = ch.accepts?.[0] || ch;
  return Boolean(
    a.payTo &&
    /^0x[0-9a-fA-F]{40}$/.test(a.payTo) &&
    a.scheme === "exact" &&
    a.network &&
    /^\d+$/.test(String(a.amount)) &&
    Number(a.amount) > 0
  );
}

async function probeEndpoint(url) {
  try {
    const r = await fetch(await assertPublicHttpUrl(url), { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(9000) });
    if (r.status !== 402) return { is402: false, challenge: null, mpp: false };
    let challenge = null;
    try {
      challenge = JSON.parse(Buffer.from(r.headers.get("payment-required") || "", "base64").toString("utf8"));
    } catch {
      challenge = null;
    }
    const wa = r.headers.get("www-authenticate") || "";
    return { is402: true, challenge, mpp: /method="(mpp|tempo)"/i.test(wa) };
  } catch {
    return null;
  }
}

export const canIPayTool = {
  slug: "x402-can-i-pay",
  path: "/api/x402/x402-can-i-pay",
  method: "GET",
  priceAtomic: 3000,
  priceLabel: "0.003",
  serviceName: "Sipiteno Can I Pay",
  tags: ["buyer", "trust", "decision"],
  description:
    "x402-can-i-pay: one word before your agent pays a new seller - pay, pay_with_limits, or do_not_pay. Composes probe history, payTo/price change log, a fresh live 402 conformance check and third-party catalog corroboration into a single buyer verdict with named spend conditions. Built for agents that must decide fast and pay safely. $0.003 on Base.",
  params: {
    url: { description: "the seller's PAID endpoint or origin you are about to pay, e.g. https://seller.example.com/api/tool" },
  },
  required: ["url"],
  exampleQuery: { url: "https://x402-list.com" },
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string" }, conditions: { type: "array" }, "evidence": { "type": "object" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" } },
  },
  outputExample: {
      "verdict": "no_market",
      "conditions": [
        "zero third-party catalog corroboration - only the seller's own word so far"
      ],
      "evidence": {
        "payto_changes_90d": null,
        "price_moves_30d": null,
        "distinct_prices": null,
        "uptime_30d": null,
        "risk_level": null,
        "compliance_grade": null,
        "live_challenge": {
          "present": false,
          "mpp": false,
          "scheme": null
        },
        "catalogs": {
          "x402_list": false,
          "ontario": false,
          "the402_dev": false,
          "agent_tools_cloud": null
        }
      },
      "headline": "no_market: no probe history and the endpoint answers without a 402 - nothing machine-payable here",
      "action": "this URL has no machine-pay gate - nothing to pay here",
      "source_note": "x402-list.com API (CC BY 4.0) + live 402 probe + Ontario/the402.dev/agent-tools.cloud corroboration",
      "context_note": "this is the buyer-decision bundle: it folds x402-seller-safety + x402-payto-stability + x402-price-drift + x402-check-endpoint into one actionable verdict"
    },
  validate(q) {
    const url = String(q?.url || "").trim();
    if (!url) return { ok: false, error: "url_required" };
    if (!/^https?:\/\/.+/i.test(url) && !/^[a-z0-9.-]+\.[a-z]{2,}/i.test(url)) {
      return { ok: false, error: "url_must_be_endpoint_or_domain" };
    }
    return { ok: true, value: { url: url } };
  },
  async run(v) {
    const host = hostOf(v.url);
    const paidUrl = String(v.url).includes("://") ? v.url : `https://${host}`;
    const sourceNote = "x402-list.com API (CC BY 4.0) + live 402 probe + Ontario/the402.dev/agent-tools.cloud corroboration";

    const [search, probe, ontario, atc] = await Promise.all([
      getJson(`${API}/services?q=${encodeURIComponent(host)}&per_page=10`).catch(() => null),
      probeEndpoint(paidUrl),
      getJson(ONTARIO)
        .then((j) => (Array.isArray(j?.services) ? j.services : []))
        .catch(() => null),
      getJson(`${ATC}?q=${encodeURIComponent(host)}`).catch(() => null),
    ]);

    if (probe === null && search === null) {
      return {
        ok: true,
        result: {
          verdict: "uncertain",
          conditions: [],
          evidence: {},
          headline: "uncertain: x402-list and the seller endpoint are both unreachable right now",
          action: "retry in a few minutes",
          source_note: sourceNote,
        },
      };
    }

    const items = Array.isArray(search?.data) ? search.data : [];
    const found = items.find((s) => host && String(s.base_url || "").includes(host)) || null;
    const rec = found
      ? {
          name: found.name,
          payto_changes_90d: found.assessment?.payto_changes_90d ?? found.payto_changes_90d ?? 0,
          price_moves_30d: found.assessment?.price_moves_30d ?? null,
          distinct_price_count: found.assessment?.distinct_price_count ?? found.distinct_price_count ?? null,
          uptime_30d: found.assessment?.reliability_uptime_30d ?? null,
          risk_level: found.assessment?.risk_level ?? null,
          compliance_grade: found.assessment?.compliance_grade ?? null,
        }
      : null;

    const corr = {
      x402_list: Boolean(found),
      ontario: Boolean(Array.isArray(ontario) && ontario.some((s) => JSON.stringify(s).toLowerCase().includes(host))),
      the402_dev: null,
      agent_tools_cloud: Array.isArray(atc?.results) ? atc.results.some((s) => JSON.stringify(s).toLowerCase().includes(host)) : null,
    };
    try {
      const slug = `sipiteno-com-${paidUrl.replace(/^https?:\/\//, "").replace(/[^a-z0-9]+/gi, "-").replace(/-+$/, "").toLowerCase()}`;
      const r = await fetch(`https://the402.dev/e/${slug}`, { signal: AbortSignal.timeout(6000) });
      corr.the402_dev = r.status === 200;
    } catch {
      corr.the402_dev = null;
    }

    const graded = gradeCanIPay(rec, probe, corr);
    const action =
      graded.verdict === "pay"
        ? "pay per call with exact scheme; re-run this check before any prepay or budget commitment"
        : graded.verdict === "pay_with_limits"
          ? "apply the conditions above as spend policy: per-call only, small caps, weekly re-check"
          : graded.verdict === "do_not_pay"
            ? "do not route payments here until the flagged issue is resolved; verify the payTo swap directly with the seller"
            : graded.verdict === "no_market"
              ? "this URL has no machine-pay gate - nothing to pay here"
              : "retry in a few minutes; both evidence sources were unreachable";
    return {
      ok: true,
      result: {
        verdict: graded.verdict,
        conditions: graded.conditions,
        evidence: graded.evidence,
        headline: graded.headline,
        action,
        source_note: sourceNote,
        context_note:
          "this is the buyer-decision bundle: it folds x402-seller-safety + x402-payto-stability + x402-price-drift + x402-check-endpoint into one actionable verdict",
      },
    };
  },
};
