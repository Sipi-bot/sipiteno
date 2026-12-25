// x402-delist-risk: does an x402 seller's directory listing survive? x402-list
// (the most-watched monitored directory) delists services after 30 days
// offline - 239 services are already in that delisted bucket. A delisted
// listing means agents searching the directory stop finding you, aggregators
// that merge from it drop you, and the uptime/traction history that made your
// listing trustworthy goes dark. This tool pulls the seller's live record from
// the keyless x402-list public API (CC BY 4.0) - status, uptime 30d,
// last_checked_at, payment_ready - applies the 30-day offline rule with a
// 10-day action buffer, and grades one verdict. The seller can supply
// days_offline (how long their own endpoint has been down) to sharpen the
// clock; without it, offline grades conservatively. Verdicts: healthy /
// at_risk / delist_imminent / not_listed / source_unavailable.
// $0.002 on Base. Preview at /api/x402/x402-delist-risk-preview.

const API = "https://x402-list.com/api/v1";
const UA = "sipiteno-delist-risk/1.0 (attribution: x402-list.com, CC BY 4.0)";
const OFFLINE_WALL_DAYS = 30;
const ACTION_BUFFER_DAYS = 10;

function hostOf(raw) {
  try {
    const u = new URL(String(raw).includes("://") ? String(raw) : "https://" + String(raw));
    return u.hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

// Pure grading, tested offline. status: online|offline; daysOffline: number|null.
export function gradeDelist({ status, days_offline, uptime_30d }) {
  const signals = [];
  if (status !== "online") {
    const dRaw = days_offline;
    const d = dRaw === undefined || dRaw === null || !Number.isFinite(Number(dRaw)) ? null : Number(dRaw);
    if (d !== null) {
      const left = OFFLINE_WALL_DAYS - d;
      if (left <= 0) {
        signals.push(`offline ${d} days: past the ${OFFLINE_WALL_DAYS}-day wall, delist should already have fired`);
        return { verdict: "delist_imminent", signals, days_left: 0 };
      }
      signals.push(`offline ${d} days: ~${left} day${left === 1 ? "" : "s"} before the ${OFFLINE_WALL_DAYS}-day delist wall`);
      if (left <= ACTION_BUFFER_DAYS) return { verdict: "delist_imminent", signals, days_left: left };
      return { verdict: "at_risk", signals, days_left: left };
    }
    signals.push("offline right now: the 30-day delist clock may already be running and the directory record cannot say when it started");
    return { verdict: "at_risk", signals, days_left: null };
  }
  const up = Number.isFinite(Number(uptime_30d)) ? Number(uptime_30d) : null;
  if (up !== null && up < 80) {
    signals.push(`online but uptime 30d is ${up}% - flakiness erodes the trust value of the listing even without a delist`);
    return { verdict: "at_risk", signals, days_left: null };
  }
  signals.push(`online${up !== null ? `, uptime 30d ${up}%` : ""}: comfortably clear of the ${OFFLINE_WALL_DAYS}-day offline wall`);
  return { verdict: "healthy", signals, days_left: null };
}

async function getJson(url) {
  const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`x402_list_http_${r.status}`);
  return r.json();
}

export const delistRiskTool = {
  slug: "x402-delist-risk",
  path: "/api/x402/x402-delist-risk",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Delist Risk",
  tags: ["distribution", "discovery", "ai-agents"],
  description:
    "x402-delist-risk: will your x402 directory listing survive? x402-list delists services after 30 days offline (239 already delisted) and agents stop finding you. Pulls the seller's live record (status, uptime 30d, last check) and grades healthy / at_risk / delist_imminent with days-left against the wall. Send url or slug, optional days_offline. $0.002 on Base.",
  params: {
    url: { description: "seller origin or endpoint URL, e.g. https://seller.example.com - or use slug" },
    slug: { description: "x402-list.com service slug, e.g. sipiteno-agent-pre-checks" },
    days_offline: { description: "if your endpoint is down, how many days it has been down, e.g. 12" },
  },
  required: [],
  exampleQuery: { url: "https://sipiteno.com" },
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string" }, days_left: { type: ["number", "null"] }, "slug": { "type": "string" }, "name": { "type": "string" }, "status": { "type": "string" }, "uptime_30d": { "type": "number" }, "uptime_24h": { "type": "number" }, "last_checked_at": { "type": "string" }, "payment_ready": { "type": "boolean" }, "verified": { "type": "boolean" }, "signals": { "type": "array" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" } },
  },
  outputExample: {
      "verdict": "healthy",
      "slug": "sipiteno-agent-pre-checks",
      "name": "Sipiteno agent pre-checks",
      "status": "online",
      "days_left": null,
      "uptime_30d": 100,
      "uptime_24h": 100,
      "last_checked_at": "2026-12-14T12:03:45.076Z",
      "payment_ready": true,
      "verified": false,
      "signals": [
        "online, uptime 30d 100%: comfortably clear of the 30-day offline wall"
      ],
      "headline": "healthy: Sipiteno agent pre-checks is online and uptime 30d 100%: comfortably clear of the 30-day offline wall - the listing is safe and compounding trust",
      "action": "nothing to fix today: re-run weekly, and keep a status page so downtime is visible before the directory flags it",
      "source_note": "x402-list.com public API, CC BY 4.0; delist rule observed in their methodology (30 days offline -> delisted bucket, currently 239 services)",
      "context_note": "pair with x402-directory-coverage (where are you listed at all) and x402-payto-stability (is the listing you have still pointing at your wallet)"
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
    if (q?.days_offline !== undefined) {
      const d = Number(q.days_offline);
      if (!Number.isFinite(d)) return { ok: false, error: "days_offline_not_a_number" };
      if (d < 0 || d > 400) return { ok: false, error: "days_offline_out_of_range_0_to_400" };
      out.days_offline = Math.floor(d);
    }
    out.url = url || undefined;
    out.slug = slug || undefined;
    return { ok: true, value: out };
  },
  async run(v) {
    const wantedSlug = v.slug || null;
    const host = v.url ? hostOf(v.url) : null;
    let found = null;
    try {
      const search = await getJson(`${API}/services?q=${encodeURIComponent(wantedSlug || host)}&per_page=10`);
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
          headline: "x402-list.com API unreachable right now, no delist grade possible",
          action: "retry in a few minutes; the directory re-probes every service every 5-15 minutes",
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
          signals: ["no service record in the x402-list directory"],
          headline: "nothing to delist: this seller is not in x402-list at all, so agent discovery through it is already zero",
          action: "submit first (free), keep the endpoint online, then re-run weekly; a fresh listing starts its 30-day clock only when it goes offline",
          source_note: "x402-list.com public API, CC BY 4.0",
        },
      };
    }
    const graded = gradeDelist({
      status: found.status,
      days_offline: v.days_offline,
      uptime_30d: found.assessment?.reliability_uptime_30d,
    });
    const headline =
      graded.verdict === "healthy"
        ? `healthy: ${found.name} is online and ${graded.signals[0].replace("online, ", "")} - the listing is safe and compounding trust`
        : graded.verdict === "delist_imminent"
          ? `delist imminent: ${graded.signals[0]} - fix uptime or expect agents to stop finding you in ${graded.days_left ?? "under 10"} days`
          : graded.verdict === "at_risk"
            ? `at risk: ${graded.signals[0]}`
            : `healthy: online and clear of the 30-day offline wall`;
    const action =
      graded.verdict === "healthy"
        ? `nothing to fix today: re-run weekly, and keep a status page so downtime is visible before the directory flags it`
        : graded.verdict === "delist_imminent"
          ? `bring the endpoint back online today - the directory re-probes every 5-15 minutes and a passing probe resets payment_ready immediately; then re-run this check to confirm the clock stopped`
          : graded.verdict === "at_risk"
            ? `stabilize first, distribute second: a listing that probes flaky converts worse than no listing; fix uptime before spending on paid lanes`
            : `bring the service online, then re-run`;
    return {
      ok: true,
      result: {
        verdict: graded.verdict,
        slug: found.slug,
        name: found.name,
        status: found.status,
        days_left: graded.days_left,
        uptime_30d: found.assessment?.reliability_uptime_30d ?? null,
        uptime_24h: found.uptime_24h ?? null,
        last_checked_at: found.last_checked_at ?? null,
        payment_ready: Boolean(found.payment_ready),
        verified: Boolean(found.verified),
        signals: graded.signals,
        headline,
        action,
        source_note: "x402-list.com public API, CC BY 4.0; delist rule observed in their methodology (30 days offline -> delisted bucket, currently 239 services)",
        context_note:
          "pair with x402-directory-coverage (where are you listed at all) and x402-payto-stability (is the listing you have still pointing at your wallet)",
      },
    };
  },
};
