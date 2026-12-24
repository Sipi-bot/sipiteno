import { assertPublicHttpUrl, mapGuardError, UPSTREAM_DEADLINE_MS } from "../ssrf-guard.mjs";
import { parsePublicUrl } from "./net.mjs";
// x402-payto-stability: buyer-side check before an agent pays a new x402
// seller - is this seller's payTo address and pricing stable, or does the
// on-chain record show drift? Data source: x402-list.com public API (CC BY
// 4.0, attribution in source_note), which probes every listed service every
// 5-15 minutes, grades protocol conformance, and diffs payment terms on every
// probe. Their ledger recorded 151 payTo changes in the last 90 days across
// 1,600+ services: a payTo swap after you've budgeted a seller is the classic
// agent-payment rug signal. The tool pulls the seller's live record (uptime
// 30d, compliance grade, price_stability, distinct prices, risk_level) plus
// the seller's entries in the payto_changed change log, then grades one
// verdict. Verdicts: stable / watch / drift_risk / not_listed /
// source_unavailable. Send url (origin or full endpoint) or slug.
// $0.002 on Base. Preview at /api/x402/x402-payto-stability-preview.

const API = "https://x402-list.com/api/v1";
const UA = "sipiteno-payto-stability/1.0 (attribution: x402-list.com, CC BY 4.0)";

function hostOf(raw) {
  try {
    const u = new URL(String(raw).includes("://") ? String(raw) : "https://" + String(raw));
    return u.hostname.replace(/^www\./, "");
  } catch {
    return String(raw || "").trim();
  }
}

// Pure grading: separated from fetch so tests run offline.
export function gradeStability(s) {
  const signals = [];
  const paytoChanges = Number(s.payto_changes_90d) || 0;
  const distinctPrices = Number(s.distinct_price_count) || 0;
  const uptime = Number.isFinite(Number(s.uptime_30d)) ? Number(s.uptime_30d) : null;
  const grade = String(s.compliance_grade || "").toUpperCase();
  const risk = String(s.risk_level || "").toLowerCase();

  if (paytoChanges >= 1) signals.push(`payTo changed ${paytoChanges} time${paytoChanges === 1 ? "" : "s"} in the last 90 days`);
  if (risk === "high") signals.push("x402-list risk_level is high");
  if (distinctPrices >= 3) signals.push(`${distinctPrices} distinct prices observed across endpoints`);
  if (uptime !== null && uptime < 95) signals.push(`uptime 30d is ${uptime}%`);
  if (grade && grade !== "A" && grade !== "B") signals.push(`conformance grade ${grade} is below B`);

  let verdict;
  if (paytoChanges >= 1 || risk === "high") verdict = "drift_risk";
  else if (signals.length >= 1) verdict = "watch";
  else verdict = "stable";

  return { verdict, signals };
}

async function getJson(url) {
  const r = await fetch(await assertPublicHttpUrl(url), { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(UPSTREAM_DEADLINE_MS) });
  if (!r.ok) throw new Error(`x402_list_http_${r.status}`);
  return r.json();
}

export const paytoStabilityTool = {
  slug: "x402-payto-stability",
  path: "/api/x402/x402-payto-stability",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno PayTo Stability",
  tags: ["security", "trust", "ai-agents"],
  description:
    "x402-payto-stability: is an x402 seller's payTo address and pricing stable before your agent pays them? Pulls the seller's live x402-list.com record (uptime 30d, conformance grade, price stability, distinct prices, risk level) plus their 90-day payTo-change history; one verdict (stable / watch / drift_risk / not_listed) with the exact signals. Send url or slug. $0.002 on Base.",
  params: {
    url: { description: "seller origin or endpoint URL, e.g. https://seller.example.com - or use slug" },
    slug: { description: "x402-list.com service slug, e.g. sipiteno-agent-pre-checks" },
  },
  required: [],
  exampleQuery: { url: "https://sipiteno.com" },
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string" }, signals: { type: "array" }, "slug": { "type": "string" }, "name": { "type": "string" }, "base_url": { "type": "string" }, "verified": { "type": "boolean" }, "payment_ready": { "type": "boolean" }, "uptime_24h": { "type": "number" }, "uptime_30d": { "type": "number" }, "compliance_grade": { "type": "string" }, "risk_level": { "type": "string" }, "price_stability": { "type": "number" }, "distinct_price_count": { "type": "number" }, "payto_changes_90d": { "type": "number" }, "payto_events": { "type": "array" }, "traction_30d": { "type": "object" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" } },
  },
  outputExample: {
      "verdict": "watch",
      "slug": "sipiteno-agent-pre-checks",
      "name": "Sipiteno agent pre-checks",
      "base_url": "https://sipiteno.com",
      "verified": false,
      "payment_ready": true,
      "uptime_24h": 100,
      "uptime_30d": 100,
      "compliance_grade": "A",
      "risk_level": "clean",
      "price_stability": 0,
      "distinct_price_count": 7,
      "payto_changes_90d": 0,
      "payto_events": [],
      "traction_30d": {
        "volume_usd": 2.111,
        "tx_count": 394,
        "unique_buyers": 14
      },
      "signals": [
        "7 distinct prices observed across endpoints"
      ],
      "headline": "watch: no payTo swaps, but 7 distinct prices observed across endpoints - fine for small calls, size limits before big commitments",
      "action": "cap exposure per seller until the signal clears: keep first calls small and re-run this check weekly; drift here is usually repackaging, not theft, but price stability is what your margin assumes",
      "source_note": "x402-list.com public API, CC BY 4.0 (attribution required); probes run every 5-15 minutes, payTo changes diffed on every probe",
      "context_note": "pair with x402-check-endpoint for the live 402 challenge and x402-pay-decode to pin per-quote payment terms before signing"
    },
  validate(q) {
    const out = {};
    const url = String(q?.url || "").trim();
    const slug = String(q?.slug || "").trim();
    if (!url && !slug) return { ok: false, error: "url_or_slug_required" };
    if (url && !/^[a-z0-9.-]+\.[a-z]{2,}/i.test(url) && !/^https?:\/\//i.test(url)) {
      return { ok: false, error: "url_must_be_origin_or_endpoint" };
    }
    if (slug && !/^[a-z0-9-]{2,80}$/i.test(slug)) return { ok: false, error: "slug_must_be_a_service_slug" };
    if (url) {
      const normalized = /^https?:\/\//i.test(url) ? url : "https://" + url;
      const parsed = parsePublicUrl(normalized);
      if (!parsed.ok) return { ok: false, error: parsed.error === "invalid_url" ? "url_must_be_origin_or_endpoint" : "host_not_allowed" };
    }
    out.url = url || undefined;
    out.slug = slug || undefined;
    return { ok: true, value: out };
  },
  async run(v) {
    if (v.url) {
      const normalized = /^https?:\/\//i.test(v.url) ? v.url : "https://" + v.url;
      try {
        await assertPublicHttpUrl(normalized);
      } catch (e) {
        const mapped = mapGuardError(e);
        if (mapped) return mapped;
        return { ok: false, status: 400, error: "host_not_allowed" };
      }
    }
    const wantedSlug = v.slug || null;
    const host = v.url ? hostOf(v.url) : null;

    let found = null;
    try {
      const q = wantedSlug || host;
      const search = await getJson(`${API}/services?q=${encodeURIComponent(q)}&per_page=10`);
      const items = Array.isArray(search?.data) ? search.data : [];
      found =
        items.find((s) => (wantedSlug && s.slug === wantedSlug) || (host && String(s.base_url || "").includes(host))) ||
        items[0] ||
        null;
    } catch (e) {
      return {
        ok: true,
        result: {
          verdict: "source_unavailable",
          signals: [],
          headline: "x402-list.com API unreachable right now, no stability grade possible",
          action: "retry in a few minutes; the directory probes every service every 5-15 minutes so the record catches up fast",
          source_note: "x402-list.com public API, CC BY 4.0",
        },
      };
    }

    if (!found) {
      return {
        ok: true,
        result: {
          verdict: "not_listed",
          slug: wantedSlug || host,
          signals: ["service not found in the x402-list directory"],
          headline: "this seller is not in x402-list's directory: no probe history, no conformance grade, no traction record",
          action: "treat as unverified: run x402-check-endpoint on their 402 challenge and pay the smallest possible first call; unlisted does not mean unsafe, it means unmeasured",
          source_note: "x402-list.com public API, CC BY 4.0",
        },
      };
    }

    // payTo-change history for this slug
    let paytoChanges = 0;
    let paytoEvents = [];
    try {
      const changes = await getJson(`${API}/changes?type=payto_changed&per_page=100`);
      const items = Array.isArray(changes?.data) ? changes.data : [];
      paytoEvents = items.filter((c) => c.slug === found.slug);
      paytoChanges = paytoEvents.length;
    } catch {
      // change log optional: grade from the record alone
    }

    const a = found.assessment || {};
    const graded = gradeStability({
      payto_changes_90d: paytoChanges,
      distinct_price_count: a.distinct_price_count,
      uptime_30d: a.reliability_uptime_30d,
      compliance_grade: a.compliance_grade,
      risk_level: a.risk_level,
    });

    const headline =
      graded.verdict === "stable"
        ? `stable: ${found.uptime_24h != null ? found.uptime_24h + "% uptime today, " : ""}grade ${a.compliance_grade || "n/a"}, no payTo changes on record${a.price_stability ? `, price stability ${a.price_stability}` : ""}`
        : graded.verdict === "watch"
          ? `watch: no payTo swaps, but ${graded.signals[0]} - fine for small calls, size limits before big commitments`
          : `drift_risk: ${graded.signals[0]} - a seller whose payTo moved after listing is exactly the pattern agent budgets get burned by`;

    const action =
      graded.verdict === "stable"
        ? `safe to budget: pin your expectation with x402-pay-decode on each quote so a future payTo swap fails your check instead of silently paying a new address`
        : graded.verdict === "watch"
          ? `cap exposure per seller until the signal clears: keep first calls small and re-run this check weekly; drift here is usually repackaging, not theft, but price stability is what your margin assumes`
          : `do not commit budget: verify the payTo change was intentional (ask the seller, check their /.well-known/x402) before any prepaid or upto scheme, and prefer per-call exact payments meanwhile`;

    return {
      ok: true,
      result: {
        verdict: graded.verdict,
        slug: found.slug,
        name: found.name,
        base_url: found.base_url,
        verified: Boolean(found.verified),
        payment_ready: Boolean(found.payment_ready),
        uptime_24h: found.uptime_24h,
        uptime_30d: a.reliability_uptime_30d ?? null,
        compliance_grade: a.compliance_grade ?? null,
        risk_level: a.risk_level ?? null,
        price_stability: a.price_stability ?? null,
        distinct_price_count: a.distinct_price_count ?? null,
        payto_changes_90d: paytoChanges,
        payto_events: paytoEvents.map((e) => ({ observed_at: e.observed_at, summary: e.summary })),
        traction_30d: a.traction?.status === "measured"
          ? {
              volume_usd: a.traction.volume_usd_30d,
              tx_count: a.traction.tx_count_30d,
              unique_buyers: a.traction.unique_buyers_30d,
            }
          : { status: "not_measured" },
        signals: graded.signals,
        headline,
        action,
        source_note: "x402-list.com public API, CC BY 4.0 (attribution required); probes run every 5-15 minutes, payTo changes diffed on every probe",
        context_note:
          "pair with x402-check-endpoint for the live 402 challenge and x402-pay-decode to pin per-quote payment terms before signing",
      },
    };
  },
};
