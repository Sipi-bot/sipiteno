import { assertPublicHttpUrl } from "../ssrf-guard.mjs";
// x402-ontario-visibility: seller-side audit of the Ontario Protocol directory
// (ontarioprotocol.com/listings, keyless public JSON). Ontario is an early-stage
// agent-pay catalog with a readiness ladder most catalogs do not have:
// agent_pay_visibility tiers (visible_in_listings_only -> visible_in_first_party_catalog
// -> eligible_for_strict_discover), buyer_catalog_status, verification_status,
// evidence_freshness, and a per-service next_action. This tool reports whether a
// seller is listed, at which visibility tier, and - if absent - whether their
// /.well-known/x402 manifest has endpoints an Ontario-style crawler could pick up
// (submit_ready) or nothing (manifest_missing). Verdicts: ontario_ready /
// ontario_listed / submit_ready / manifest_missing / source_unavailable.
// $0.002 on Base. Preview at /api/x402/x402-ontario-visibility-preview.

const ONTARIO = "https://ontarioprotocol.com/api/listings";
const UA = "sipiteno-ontario-visibility/1.0";

function hostOf(raw) {
  try {
    const u = new URL(String(raw).includes("://") ? String(raw) : "https://" + String(raw));
    return u.hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

// Pure grading, separated from fetch so tests run offline.
// listed: Ontario directory entry or null. manifest: {present, endpoints} or null.
export function gradeOntario(listed, manifest) {
  if (listed) {
    const vis = String(listed.agent_pay_visibility || "");
    const ready =
      vis === "eligible_for_strict_discover" || vis === "visible_in_first_party_catalog";
    const signals = [
      `visibility tier: ${vis || "unknown"}`,
      `buyer_catalog_status: ${listed.buyer_catalog_status || "unknown"} (eligible: ${listed.buyer_catalog_eligible})`,
      `verification_status: ${listed.verification_status || listed.verified || "unknown"}`,
      `evidence_freshness: ${listed.evidence_freshness || "unknown"}`,
    ];
    if (listed.next_action) signals.push(`their next_action: ${listed.next_action}`);
    return {
      verdict: ready ? "ontario_ready" : "ontario_listed",
      listed: true,
      entry: {
        name: listed.name,
        endpoint: listed.endpoint,
        agent_pay_visibility: vis,
        buyer_catalog_eligible: listed.buyer_catalog_eligible,
        buyer_catalog_status: listed.buyer_catalog_status,
        verification_status: listed.verification_status || (listed.verified ? "verified" : "unverified"),
        evidence_freshness: listed.evidence_freshness,
        next_action: listed.next_action || null,
        price_usdc: listed.price_usdc ?? null,
      },
      manifest_endpoints: manifest?.endpoints ?? null,
      signals,
    };
  }
  const endpoints = manifest?.endpoints ?? null;
  if (manifest?.present && endpoints > 0) {
    return {
      verdict: "submit_ready",
      listed: false,
      entry: null,
      manifest_endpoints: endpoints,
      signals: [
        `not in the Ontario directory yet (38 listings as of Dec 2026)`,
        `your /.well-known/x402 is live with ${endpoints} endpoint(s) - exactly what their crawler reads`,
      ],
    };
  }
  return {
    verdict: "manifest_missing",
    listed: false,
    entry: null,
    manifest_endpoints: endpoints ?? 0,
    signals: [
      "not in the Ontario directory",
      "no readable /.well-known/x402 manifest at your origin - agent-pay crawlers (Ontario and others) have nothing to index",
    ],
  };
}

async function getJson(url) {
  const r = await fetch(await assertPublicHttpUrl(url), { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error(`http_${r.status}`);
  return r.json();
}

async function getText(url) {
  const r = await fetch(await assertPublicHttpUrl(url), { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error(`http_${r.status}`);
  return r.text();
}

export const ontarioVisibilityTool = {
  slug: "x402-ontario-visibility",
  path: "/api/x402/x402-ontario-visibility",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Ontario Visibility",
  tags: ["distribution", "discovery", "ai-agents"],
  description:
    "x402-ontario-visibility: is your API in the Ontario Protocol agent-pay directory, and at which readiness tier? Ontario ranks services by agent_pay_visibility (listings-only, first-party catalog, strict-discover), buyer_catalog_status and verification evidence. This audit returns your tier and entry data, or if you are absent, whether your /.well-known/x402 manifest is crawler-ready (submit_ready vs manifest_missing). $0.002 on Base.",
  params: {
    url: { description: "seller origin or endpoint URL, e.g. https://seller.example.com - or use slug" },
    slug: { description: "service slug to search for inside the Ontario listings" },
  },
  required: [],
  exampleQuery: { url: "https://sipiteno.com" },
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string" }, manifest_endpoints: { type: ["number", "null"] }, "listed": { "type": "boolean" }, "entry": { "type": "object" }, "signals": { "type": "array" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" } },
  },
  outputExample: {
      "verdict": "ontario_listed",
      "listed": true,
      "entry": {
        "name": "Sipiteno Seller Safety",
        "endpoint": "https://sipiteno.com/api/x402/x402-seller-safety",
        "agent_pay_visibility": "visible_in_listings_only",
        "verification_status": "close",
        "evidence_freshness": {
          "age_hours": 38.82,
          "fresh_until": "2026-12-19T22:00:45.961137Z",
          "max_age_hours": 168,
          "observed_at": "2026-12-12T22:00:45.961137+00:00",
          "refresh_reason": "Evidence remains inside Ontario's 168-hour strict-payment freshness window; refresh only after a material endpoint change or when the evidence becomes stale.",
          "refresh_recommended": false,
          "schema": "ontario.listing_evidence_freshness.v1",
          "status": "fresh"
        },
        "next_action": {
          "href": "https://ontarioprotocol.com/verify/report/vrf_055fc947450bb14d",
          "label": "Fix remaining readiness gaps",
          "reason": "The endpoint is close, but strict /discover defaults to ready-grade services. Use the report warnings, then re-run /verify."
        },
        "price_usdc": "0.002"
      },
      "manifest_endpoints": 458,
      "signals": [
        "visibility tier: visible_in_listings_only",
        "buyer_catalog_status: unknown (eligible: undefined)",
        "verification_status: close",
        "evidence_freshness: [object Object]",
        "their next_action: [object Object]"
      ],
      "headline": "ontario_listed: in the directory but only visible_in_listings_only - you exist there, yet strict-discovery agents never see you",
      "action": "upgrade the tier: their readiness ladder wants fresh verification evidence and a buyer-catalog-ready record; check your listing's next_action field and the 0.75 USDC launch passport for evidence processing",
      "source_note": "ontarioprotocol.com/api/listings (keyless, live) + seller /.well-known/x402",
      "context_note": "discovery family: x402-directory-coverage (which catalogs carry you), x402-search-rank (do agents find you), x402-ontario-visibility (Ontario readiness tier)"
    },
  validate(q) {
    const out = {};
    const url = String(q?.url || "").trim();
    const slug = String(q?.slug || "").trim();
    if (!url && !slug) return { ok: false, error: "url_or_slug_required" };
    if (url && !/^https?:\/\//i.test(url) && !/^[a-z0-9.-]+\.[a-z]{2,}/i.test(url)) {
      return { ok: false, error: "url_must_be_origin_or_endpoint" };
    }
    if (slug && !/^[a-z0-9-]{2,80}$/i.test(slug)) return { ok: false, error: "slug_must_be_a_service_slug" };
    out.url = url || undefined;
    out.slug = slug || undefined;
    return { ok: true, value: out };
  },
  async run(v) {
    const host = v.url ? hostOf(v.url) : null;
    const origin = v.url
      ? String(v.url).includes("://")
        ? new URL(v.url).origin
        : "https://" + host
      : null;
    const sourceNote = "ontarioprotocol.com/api/listings (keyless, live) + seller /.well-known/x402";

    let services = null;
    let manifest = null;
    await Promise.all([
      getJson(ONTARIO)
        .then((j) => {
          services = Array.isArray(j?.services) ? j.services : [];
        })
        .catch(() => {}),
      origin
        ? getText(`${origin}/.well-known/x402`)
            .then((t) => {
              let parsed = null;
              try {
                parsed = JSON.parse(t);
              } catch {
                parsed = null;
              }
              if (!parsed) {
                manifest = { present: false, endpoints: 0 };
                return;
              }
              const res = Array.isArray(parsed?.resources)
                ? parsed.resources
                : Array.isArray(parsed)
                  ? parsed
                  : [];
              manifest = { present: true, endpoints: res.length };
            })
            .catch(() => {
              manifest = manifest || { present: false, endpoints: 0 };
            })
        : Promise.resolve(),
    ]);

    if (services === null) {
      return {
        ok: true,
        result: {
          verdict: "source_unavailable",
          listed: false,
          manifest_endpoints: manifest?.endpoints ?? null,
          signals: [],
          headline: "Ontario Protocol listings API unreachable right now, no visibility audit possible",
          action: "retry in a few minutes; the directory endpoint is keyless and public",
          source_note: sourceNote,
        },
      };
    }

    const entry = services.find((s) => {
      const hay = `${s.endpoint || ""} ${s.owner_url || ""} ${s.name || ""} ${s.id || ""}`.toLowerCase();
      return (host && hay.includes(host)) || (v.slug && hay.includes(String(v.slug).toLowerCase()));
    });

    if (!manifest && !entry) {
      // no origin to probe (slug-only query) and not listed: still a useful verdict
      manifest = { present: false, endpoints: 0, unknown: true };
    }
    if (manifest?.unknown) {
      manifest = { present: false, endpoints: null };
    }

    const graded = gradeOntario(entry || null, manifest);
    const headline =
      graded.verdict === "ontario_ready"
        ? `ontario_ready: listed in the Ontario directory at top visibility (${graded.entry.agent_pay_visibility}) - agents in strict-discovery mode can find you`
        : graded.verdict === "ontario_listed"
          ? `ontario_listed: in the directory but only visible_in_listings_only - you exist there, yet strict-discovery agents never see you`
          : graded.verdict === "submit_ready"
            ? `submit_ready: you are not in the 38-listing Ontario directory, but your manifest is live and readable - you can enter evidence-based listing now, before the catalog fills up`
            : graded.verdict === "manifest_missing"
              ? "manifest_missing: not listed, and no readable /.well-known/x402 manifest - Ontario-style crawlers cannot index you at all"
              : "source_unavailable";

    const action =
      graded.verdict === "ontario_ready"
        ? "hold the tier: keep evidence fresh (their scanner re-reads evidence_freshness) and watch for strict-discover policy changes"
        : graded.verdict === "ontario_listed"
          ? "upgrade the tier: their readiness ladder wants fresh verification evidence and a buyer-catalog-ready record; check your listing's next_action field and the 0.75 USDC launch passport for evidence processing"
          : graded.verdict === "submit_ready"
            ? "submit now: the directory is tiny (38 services) and growing - early listings in a strict-discovery catalog compound; listing is readiness-evidence based with a 0.10 USDC anti-spam probe"
            : graded.verdict === "manifest_missing"
              ? "first things first: publish /.well-known/x402 with your paid endpoints, then every agent-pay crawler including Ontario can index you"
              : "retry in a few minutes";

    return {
      ok: true,
      result: {
        verdict: graded.verdict,
        listed: graded.listed,
        entry: graded.entry,
        manifest_endpoints: graded.manifest_endpoints,
        signals: graded.signals,
        headline,
        action,
        source_note: sourceNote,
        context_note:
          "discovery family: x402-directory-coverage (which catalogs carry you), x402-search-rank (do agents find you), x402-ontario-visibility (Ontario readiness tier)",
      },
    };
  },
};
