import { assertPublicHttpUrl } from "../ssrf-guard.mjs";
// x402-ontario-readiness: seller-side grader against the Ontario Protocol's
// PUBLISHED spec (/.well-known/x402-trust.json + /trust/what-ontario-checks).
// Ontario verifies x402 sellers before agents pay them; grade=ready services
// enter their discovery catalog (default discovery includes grade=ready).
// Their verify signals are public knowledge: https, endpoint_reachable,
// payment_challenge, x402_manifest_present, x402_manifest_well_formed,
// openapi_schema, accepts_entries, bazaar_metadata, facilitator_metadata,
// manifest_fresh, network_consistent, price_format_valid, robots_present,
// schema_org_present, homepage_reachable. This tool reproduces the check
// locally (three fetches: /.well-known/x402.json, /.well-known/openapi.json,
// the live 402 challenge) and returns the verdict plus an exact fix list.
// Verdicts: ontario_spec_ready / ontario_close / ontario_needs_work /
// target_unreachable. $0.002 on Base. Preview at
// /api/x402/x402-ontario-readiness-preview.

const UA = "sipiteno-ontario-readiness/1.0";
const DAY_MS = 86400000;
const FRESH_DAYS = 30;

function hostOf(raw) {
  try {
    const u = new URL(String(raw).includes("://") ? String(raw) : "https://" + String(raw));
    return u.hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

// Decode a PAYMENT-REQUIRED challenge header: base64 JSON, possibly several
// blobs joined by commas (the base64 alphabet never contains commas).
function decodeChallenge(headerValue) {
  if (!headerValue) return null;
  const parts = String(headerValue).split(",").map((s) => s.trim()).filter(Boolean);
  for (const p of parts) {
    try {
      return JSON.parse(Buffer.from(p, "base64").toString("utf8"));
    } catch {
      continue;
    }
  }
  return null;
}

function parseUsdc(priceUsdc) {
  if (typeof priceUsdc !== "string" && typeof priceUsdc !== "number") return null;
  const n = Number(priceUsdc);
  return Number.isFinite(n) && n >= 0 && n < 1000 ? n : null;
}

export function isCanonicalService(s) {
  if (!s || typeof s !== "object") return false;
  const endpoint = typeof s.endpoint === "string" && /^https?:\/\//i.test(s.endpoint);
  const method = typeof s.method === "string" && /^[A-Z]+$/.test(s.method);
  const price = s.price_usdc != null || s.price_atomic != null;
  const network = typeof (s.network_id || s.network) === "string";
  return endpoint && method && price && network;
}

// Pure grading, separated from fetch so tests run offline.
// input: {
//   origin, endpoint, https, manifest: {present, parsed} | {present:false},
//   openapi: {present, paths} | {present:false},
//   challenge: decoded 402 body | null, hadChallengeHeader: bool,
//   homepageOk: bool|null, robotsOk: bool|null, schemaOrg: bool|null
// }
export function gradeOntarioReadiness(input) {
  const S = {};
  const fixes = [];
  const set = (name, ok, fix) => {
    S[name] = !!ok;
    if (!ok && fix) fixes.push(fix);
  };

  set("endpoint_reachable", input.reachable !== false, "make the paid endpoint answer (Ontario grades reachability first)");

  set("https", input.https, "serve the paid route and all discovery surfaces over https");
  set("homepage_reachable", input.homepageOk !== false, "make the site origin answer with a page under HTTP 400 (Ontario probes the homepage)");
  set("robots_present", input.robotsOk === true, "publish /robots.txt at the origin");
  set("schema_org_present", input.schemaOrg === true, "embed schema.org structured data (JSON-LD) on the site");

  const m = input.manifest || { present: false };
  const svc = m.parsed && Array.isArray(m.parsed.services) ? m.parsed.services : null;
  const canonical = svc ? svc.filter(isCanonicalService) : [];
  set("x402_manifest_present", m.present === true, "publish a JSON manifest at /.well-known/x402.json (Ontario reads exactly this path)");
  set(
    "x402_manifest_well_formed",
    m.present === true && svc !== null && canonical.length > 0,
    "give the manifest a services array: each entry needs endpoint (absolute URL), method, price_usdc or price_atomic, and network/network_id + asset (Ontario canonical shape)"
  );

  const oa = input.openapi || { present: false };
  set("openapi_schema", oa.present === true && (oa.paths ?? 0) > 0, "serve a machine-readable OpenAPI at /.well-known/openapi.json with real paths");

  const ch = input.challenge;
  set("payment_challenge", input.hadChallengeHeader || !!ch, "the paid route must answer an unpaid GET with a real HTTP 402 challenge (PAYMENT-REQUIRED header)");
  const accepts = ch && Array.isArray(ch.accepts) ? ch.accepts : [];
  set("accepts_entries", accepts.length > 0, "the 402 challenge must carry structured accepts entries (scheme, network, asset, payTo, amount, maxTimeoutSeconds)");

  const acc0 = accepts[0] || {};
  const bazaar = ch && ch.extensions && ch.extensions.bazaar;
  set("bazaar_metadata", !!bazaar, "declare the Bazaar discovery extension in the 402 (extensions.bazaar with input/output info)");

  const facilitatorOk =
    (acc0.payTo && acc0.asset && (acc0.maxTimeoutSeconds || acc0.timeout)) ||
    (ch && (ch.facilitator || ch.facilitatorCdp)) ||
    (m.parsed && m.parsed.facilitator);
  set(
    "facilitator_metadata",
    !!facilitatorOk,
    "expose settlement context: payTo, asset, timeout in accepts[0], plus a facilitator field in the 402 body or manifest.facilitator"
  );

  const gen = m.parsed && (m.parsed.generated_at || m.parsed.generatedAt);
  const genAge = gen ? (Date.now() - Date.parse(gen)) / DAY_MS : NaN;
  set("manifest_fresh", Number.isFinite(genAge) && genAge >= -1 && genAge <= FRESH_DAYS, "stamp the manifest with a fresh generated_at (ISO with milliseconds, < 30 days old)");

  const netIds = new Set();
  if (Array.isArray(svc)) for (const s of svc) netIds.add(String(s.network_id || s.network || "").toLowerCase());
  if (acc0.network) netIds.add(String(acc0.network).toLowerCase());
  netIds.delete("");
  const consistent = netIds.size <= 1 || (netIds.has("base") && [...netIds].every((n) => n === "base" || n === "eip155:8453"));
  set("network_consistent", netIds.size > 0 && consistent, "make manifest networks agree with the 402 payment requirements (base / eip155:8453)");

  let priceOk = null;
  if (svc && svc.length) {
    priceOk = true;
    for (const s of svc.slice(0, 25)) {
      const usdc = parseUsdc(s.price_usdc);
      const atomic = Number(s.price_atomic);
      if (usdc == null && !Number.isFinite(atomic)) { priceOk = false; break; }
      if (usdc != null && Number.isFinite(atomic) && Math.abs(usdc - atomic / 1e6) > 1e-9) { priceOk = false; break; }
    }
  }
  set("price_format_valid", priceOk === true, "make every price machine-parseable: price_usdc decimal must equal price_atomic / 1000000");

  const total = Object.keys(S).length;
  const passed = Object.values(S).filter(Boolean).length;
  const critical = ["payment_challenge", "x402_manifest_present", "x402_manifest_well_formed", "openapi_schema", "https"];
  const criticalMiss = critical.filter((k) => !S[k]);
  const verdict =
    criticalMiss.length === 0 && passed === total
      ? "ontario_spec_ready"
      : criticalMiss.length === 0 && passed >= total - 3
        ? "ontario_close"
        : "ontario_needs_work";
  const score = Math.round((passed / total) * 100);

  return { verdict, score, signals: S, passed, total, fixes, critical_miss: criticalMiss };
}

async function getText(url, timeoutMs = 9000) {
  const r = await fetch(await assertPublicHttpUrl(url), { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(timeoutMs), redirect: "follow" });
  if (!r.ok) throw new Error(`http_${r.status}`);
  return r.text();
}

export const ontarioReadinessTool = {
  slug: "x402-ontario-readiness",
  path: "/api/x402/x402-ontario-readiness",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Ontario Readiness",
  tags: ["trust", "discovery", "ai-agents"],
  description:
    "x402-ontario-readiness: grade your x402 paid endpoint against the Ontario Protocol's published verify spec before their scanner does. Returns all 15 public signals (real 402 challenge, /.well-known/x402.json services array, /.well-known/openapi.json, Bazaar extension, facilitator context, freshness, network and price consistency), the verdict (ontario_spec_ready / ontario_close / ontario_needs_work), a 0-100 score, and an exact fix list. $0.002 on Base.",
  params: {
    url: { description: "paid endpoint URL to grade, e.g. https://seller.example.com/api/paid - its origin is probed for the discovery surfaces" },
  },
  required: ["url"],
  exampleQuery: { url: "https://sipiteno.com/api/x402/x402-seller-safety" },
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string" }, score: { type: "number" }, fixes: { type: "array" }, "signals": { "type": "object" }, "passed": { "type": "number" }, "total": { "type": "number" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" }, "money_note": { "type": "string" } },
  },
  outputExample: {
      "verdict": "ontario_spec_ready",
      "score": 100,
      "signals": {
        "endpoint_reachable": true,
        "https": true,
        "homepage_reachable": true,
        "robots_present": true,
        "schema_org_present": true,
        "x402_manifest_present": true,
        "x402_manifest_well_formed": true,
        "openapi_schema": true,
        "payment_challenge": true,
        "accepts_entries": true,
        "bazaar_metadata": true,
        "facilitator_metadata": true,
        "manifest_fresh": true,
        "network_consistent": true,
        "price_format_valid": true
      },
      "passed": 15,
      "total": 15,
      "fixes": [],
      "headline": "ontario_spec_ready: 15/15 Ontario verify signals pass - grade=ready territory (discovery catalog eligibility)",
      "action": "run the Ontario verify scan to publish your signed report: POST https://ontarioprotocol.com/api/verify/x402-readiness {target_url}; grade=ready reports enter their discovery catalog",
      "source_note": "ontarioprotocol.com/.well-known/x402-trust.json + /trust/what-ontario-checks + live target surfaces",
      "context_note": "trust family: x402-seller-safety (is it safe to pay), x402-ontario-visibility (directory tier), x402-endpoint-trust, x402-ontario-readiness (their exact verify spec)",
      "money_note": "grade=ready sellers enter Ontario's discovery catalog where funded agents pick who to pay"
    },
  validate(q) {
    const url = String(q?.url || "").trim();
    if (!url) return { ok: false, error: "url_required" };
    if (!/^https?:\/\//i.test(url)) return { ok: false, error: "url_must_be_absolute_http" };
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return { ok: false, error: "url_unparseable" };
    }
    if (!/^https:$/.test(parsed.protocol)) return { ok: false, error: "https_required" };
    return { ok: true, value: { url } };
  },
  async run(v) {
    const endpoint = v.url;
    const u = new URL(endpoint);
    const origin = u.origin;
    const https = u.protocol === "https:";
    const sourceNote = "ontarioprotocol.com/.well-known/x402-trust.json + /trust/what-ontario-checks + live target surfaces";

    let input = { origin, endpoint, https, reachable: true, manifest: { present: false }, openapi: { present: false }, challenge: null, hadChallengeHeader: false, homepageOk: null, robotsOk: null, schemaOrg: null };
    let reachable = true;

    await Promise.all([
      getText(`${origin}/.well-known/x402.json`)
        .then((t) => {
          try {
            input.manifest = { present: true, parsed: JSON.parse(t) };
          } catch {
            input.manifest = { present: false, bad_json: true };
          }
        })
        .catch(() => {}),
      getText(`${origin}/.well-known/openapi.json`)
        .then((t) => {
          try {
            const j = JSON.parse(t);
            input.openapi = { present: true, paths: Object.keys(j?.paths || {}).length };
          } catch {
            input.openapi = { present: false, bad_json: true };
          }
        })
        .catch(() => {}),
      fetch(endpoint, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(12000), redirect: "follow" })
        .then(async (r) => {
          const status = r.status;
          const pr = r.headers.get("payment-required") || r.headers.get("x-payment-required");
          input.hadChallengeHeader = status === 402 && (!!pr || !!r.headers.get("www-authenticate"));
          if (status === 402) {
            const decoded = decodeChallenge(pr);
            if (decoded) {
              input.challenge = decoded;
            } else {
              try {
                const body = await r.json();
                if (body && (body.accepts || body.extensions)) input.challenge = body;
              } catch {}
            }
          }
        })
        .catch(() => {
          reachable = false;
          input.reachable = false;
        }),
      getText(`${origin}/robots.txt`)
        .then((t) => {
          input.robotsOk = true;
        })
        .catch(() => {
          input.robotsOk = false;
        }),
      getText(origin + "/")
        .then((t) => {
          input.homepageOk = true;
          input.schemaOrg = /schema\.org/i.test(t);
        })
        .catch(() => {
          input.homepageOk = false;
        }),
    ]);

    if (!reachable) {
      return {
        ok: true,
        result: {
          verdict: "target_unreachable",
          score: 0,
          signals: {},
          fixes: ["the paid endpoint did not answer - Ontario grades endpoint_reachable first, everything else is moot"],
          headline: "target_unreachable: the endpoint did not respond, Ontario readiness cannot be graded",
          action: "fix the endpoint first, then re-grade",
          source_note: sourceNote,
        },
      };
    }

    const graded = gradeOntarioReadiness(input);
    const headline =
      graded.verdict === "ontario_spec_ready"
        ? `ontario_spec_ready: ${graded.passed}/${graded.total} Ontario verify signals pass - grade=ready territory (discovery catalog eligibility)`
        : graded.verdict === "ontario_close"
          ? `ontario_close: ${graded.passed}/${graded.total} signals pass, no critical gaps - a few fixes from grade=ready`
          : `ontario_needs_work: ${graded.critical_miss.length ? `critical gaps: ${graded.critical_miss.join(", ")}` : `${graded.total - graded.passed} signals failing`} - Ontario would grade this needs_work`;

    const action =
      graded.verdict === "ontario_spec_ready"
        ? "run the Ontario verify scan to publish your signed report: POST https://ontarioprotocol.com/api/verify/x402-readiness {target_url}; grade=ready reports enter their discovery catalog"
        : graded.fixes.length
          ? `fix in order: ${graded.fixes.slice(0, 3).join(" | ")}`
          : "re-run their verify scan after fixes";

    return {
      ok: true,
      result: {
        verdict: graded.verdict,
        score: graded.score,
        signals: graded.signals,
        passed: graded.passed,
        total: graded.total,
        fixes: graded.fixes,
        headline,
        action,
        source_note: sourceNote,
        context_note: "trust family: x402-seller-safety (is it safe to pay), x402-ontario-visibility (directory tier), x402-endpoint-trust, x402-ontario-readiness (their exact verify spec)",
        money_note: "grade=ready sellers enter Ontario's discovery catalog where funded agents pick who to pay",
      },
    };
  },
};
