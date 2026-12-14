import { assertPublicHttpUrl } from "../ssrf-guard.mjs";
// x402-seller-safety: one-call buyer-side verdict before an agent pays a new
// x402 seller. The three individual checks (payTo swaps, delist risk, price
// drift) each answer one slice of "is this seller safe"; agents integrating
// before first payment want a single gate. This tool pulls the seller's live
// x402-list.com record (CC BY 4.0) plus their payto_changed and price_changed
// history from the same public change log, and grades the composite:
// safe (no red flags), acceptable (one minor signal, cap exposure),
// risky (hard flag: payTo swap, high risk_level, deep price escalation, or
// listing near the 30-day offline delist wall), not_listed, source_unavailable.
// $0.002 on Base. Preview at /api/x402/x402-seller-safety-preview.

const API = "https://x402-list.com/api/v1";
const UA = "sipiteno-seller-safety/1.0 (attribution: x402-list.com, CC BY 4.0)";

function hostOf(raw) {
  try {
    const u = new URL(String(raw).includes("://") ? String(raw) : "https://" + String(raw));
    return u.hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

// Pure composite grading, separated from fetch so tests run offline.
// s = { payto_changes, price_moves, last_move_pct, uptime_30d, risk_level,
//       compliance_grade, distinct_price_count, days_offline }
export function gradeSafety(s) {
  const red = [];
  const amber = [];
  const num = (x) => (Number.isFinite(Number(x)) ? Number(x) : null);

  if ((num(s.payto_changes) || 0) >= 1) red.push(`payTo address changed ${s.payto_changes} time${s.payto_changes === 1 ? "" : "s"} in the last 90 days (agent-budget rug signal)`);
  if (String(s.risk_level || "").toLowerCase() === "high") red.push("x402-list risk_level is high");
  if ((num(s.price_moves) || 0) >= 2) red.push(`price changed ${s.price_moves} times inside the window - actively retuned pricing`);
  if (num(s.last_move_pct) !== null && s.last_move_pct >= 50) red.push(`most recent price move was +${Math.round(s.last_move_pct)}%`);
  if ((num(s.price_moves) || 0) === 1 && !(num(s.last_move_pct) !== null && s.last_move_pct >= 50)) amber.push("price moved once inside the window - re-pin any budgeted per-call price");
  if (num(s.days_offline) !== null && s.days_offline >= 21) red.push(`listing not probed for ${s.days_offline} days - past the usual delist-warning zone`);

  if ((num(s.uptime_30d) || 100) < 95) amber.push(`uptime 30d is ${s.uptime_30d}%`);
  const grade = String(s.compliance_grade || "").toUpperCase();
  if (grade && grade !== "A" && grade !== "B") amber.push(`conformance grade ${grade} is below B`);
  if ((num(s.distinct_price_count) || 0) >= 3) amber.push(`${s.distinct_price_count} distinct prices across endpoints`);
  if (num(s.days_offline) !== null && s.days_offline >= 7 && s.days_offline < 21) amber.push(`no probe for ${s.days_offline} days - watch the 30-day offline delist wall`);

  let verdict;
  if (red.length >= 2) verdict = "risky";
  else if (red.length === 1) verdict = "risky";
  else if (amber.length >= 2) verdict = "acceptable";
  else if (amber.length === 1) verdict = "acceptable";
  else verdict = "safe";

  return { verdict, red_flags: red, signals: amber, flag_count: red.length + amber.length };
}

async function getJson(url) {
  const r = await fetch(await assertPublicHttpUrl(url), { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error(`x402_list_http_${r.status}`);
  return r.json();
}

function pctOf(ev) {
  try {
    const ch = ev?.summary?.priceChanges;
    if (!Array.isArray(ch) || ch.length === 0) return null;
    let sum = 0;
    let n = 0;
    for (const p of ch) {
      const o = parseFloat(p.oldPrice);
      const nw = parseFloat(p.newPrice);
      if (Number.isFinite(o) && Number.isFinite(nw) && o > 0) {
        sum += ((nw - o) / o) * 100;
        n++;
      }
    }
    return n ? sum / n : null;
  } catch {
    return null;
  }
}

export const sellerSafetyTool = {
  slug: "x402-seller-safety",
  path: "/api/x402/x402-seller-safety",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Seller Safety",
  tags: ["security", "trust", "ai-agents"],
  description:
    "x402-seller-safety: one-call composite verdict before your agent pays a new x402 seller. Combines payTo-change history (rug signal), delist-risk clock (30-day offline wall) and price-drift record into safe / acceptable / risky with the exact red flags. Send url or slug, optional days_back 7-90. $0.002 on Base.",
  params: {
    url: { description: "seller origin or endpoint URL, e.g. https://seller.example.com - or use slug" },
    slug: { description: "x402-list.com service slug, e.g. sipiteno-agent-pre-checks" },
    days_back: { description: "look-back window in days, 7-90, default 30" },
  },
  required: [],
  exampleQuery: { url: "https://sipiteno.com" },
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string" }, flag_count: { type: "number" }, "slug": { "type": "string" }, "name": { "type": "string" }, "days_back": { "type": "number" }, "red_flags": { "type": "array" }, "signals": { "type": "array" }, "payto_changes_90d": { "type": "number" }, "price_moves_in_window": { "type": "number" }, "last_move_pct": { "type": ["string", "null"] }, "days_since_last_probe": { "type": "number" }, "uptime_30d": { "type": "number" }, "compliance_grade": { "type": "string" }, "risk_level": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" }, "deep_dive": { "type": "string" }, "source_note": { "type": "string" } },
  },
  outputExample: {
      "verdict": "acceptable",
      "slug": "sipiteno-agent-pre-checks",
      "name": "Sipiteno agent pre-checks",
      "days_back": 30,
      "red_flags": [],
      "signals": [
        "7 distinct prices across endpoints"
      ],
      "flag_count": 1,
      "payto_changes_90d": 0,
      "price_moves_in_window": 0,
      "last_move_pct": null,
      "days_since_last_probe": 0,
      "uptime_30d": 100,
      "compliance_grade": "A",
      "risk_level": "clean",
      "headline": "acceptable: 7 distinct prices across endpoints - fine for small per-call spend, size limits before committing budget",
      "action": "cap exposure: keep first calls small, re-run weekly, and drill into the flagged slice (x402-payto-stability, x402-delist-risk or x402-price-drift)",
      "deep_dive": "slices: x402-payto-stability (wallet swaps), x402-delist-risk (30-day offline wall), x402-price-drift (budget integrity)",
      "source_note": "x402-list.com public API, CC BY 4.0; probes every 5-15 minutes, change log capped at 100 most recent events per type"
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
    let days = 30;
    if (q?.days_back !== undefined) {
      days = Number(q.days_back);
      if (!Number.isFinite(days)) return { ok: false, error: "days_back_not_a_number" };
      if (days < 7 || days > 90) return { ok: false, error: "days_back_out_of_range_7_to_90" };
    }
    out.url = url || undefined;
    out.slug = slug || undefined;
    out.days_back = Math.floor(days);
    return { ok: true, value: out };
  },
  async run(v) {
    const wantedSlug = v.slug || null;
    const host = v.url ? hostOf(v.url) : null;
    let found = null;
    let paytoChanges = 0;
    let paytoEvents = [];
    let priceEvents = [];

    try {
      const search = await getJson(`${API}/services?q=${encodeURIComponent(wantedSlug || host)}&per_page=10`);
      const items = Array.isArray(search?.data) ? search.data : [];
      found =
        items.find((s) => (wantedSlug && s.slug === wantedSlug) || (host && String(s.base_url || "").includes(host))) ||
        items[0] ||
        null;
      if (found) {
        const cutoff = Date.now() - v.days_back * 864e5;
        try {
          const log = await getJson(`${API}/changes?type=payto_changed&per_page=100`);
          paytoEvents = (Array.isArray(log?.data) ? log.data : []).filter((c) => c.slug === found.slug);
          paytoChanges = paytoEvents.length;
        } catch {
          // change log optional
        }
        try {
          const log = await getJson(`${API}/changes?type=price_changed&per_page=100`);
          priceEvents = (Array.isArray(log?.data) ? log.data : [])
            .filter((e) => e.slug === found.slug && Date.parse(e.observed_at || "") >= cutoff)
            .map((e) => ({ observed_at: e.observed_at, pct: pctOf(e) }));
        } catch {
          // change log optional
        }
      }
    } catch (err) {
      return {
        ok: true,
        result: {
          verdict: "source_unavailable",
          red_flags: [],
          signals: [],
          headline: "x402-list.com API unreachable right now, no safety grade possible",
          action: "retry in a few minutes; the directory probes every service every 5-15 minutes so records catch up fast",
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
          red_flags: [],
          signals: ["no service record in the x402-list directory"],
          headline: "not in the directory: no probe history, no conformance grade, no traction record - unmeasured, not automatically unsafe",
          action: "run x402-check-endpoint on their live 402 challenge, pay the smallest possible first call, and re-run this check once they are listed",
          source_note: "x402-list.com public API, CC BY 4.0",
        },
      };
    }

    const a = found.assessment || {};
    const lastChecked = Date.parse(found.last_checked_at || "");
    const daysOffline = Number.isFinite(lastChecked) ? Math.floor((Date.now() - lastChecked) / 864e5) : null;
    const moves = priceEvents.filter((e) => Number.isFinite(e.pct));
    const lastPct = moves.length ? moves[0].pct : null;

    const graded = gradeSafety({
      payto_changes: paytoChanges,
      price_moves: moves.length,
      last_move_pct: lastPct,
      uptime_30d: a.reliability_uptime_30d,
      risk_level: a.risk_level,
      compliance_grade: a.compliance_grade,
      distinct_price_count: a.distinct_price_count,
      days_offline: daysOffline,
    });

    const headline =
      graded.verdict === "safe"
        ? `safe: no red flags for ${found.name} - payTo unchanged, price stable in ${v.days_back} days, ${a.reliability_uptime_30d ?? "n/a"}% uptime 30d, grade ${a.compliance_grade || "n/a"}`
        : graded.verdict === "acceptable"
          ? `acceptable: ${graded.signals[0]} - fine for small per-call spend, size limits before committing budget`
          : `risky: ${graded.red_flags[0]} - do not commit budget before resolving this`;

    const action =
      graded.verdict === "safe"
        ? "safe to integrate: pin the quote with x402-pay-decode on each call and re-run this safety check weekly or before any prepay"
        : graded.verdict === "acceptable"
          ? "cap exposure: keep first calls small, re-run weekly, and drill into the flagged slice (x402-payto-stability, x402-delist-risk or x402-price-drift)"
          : "resolve first: verify the payTo swap or price jump was intentional (seller, /.well-known/x402), and prefer per-call exact payments until cleared";

    return {
      ok: true,
      result: {
        verdict: graded.verdict,
        slug: found.slug,
        name: found.name,
        days_back: v.days_back,
        red_flags: graded.red_flags,
        signals: graded.signals,
        flag_count: graded.flag_count,
        payto_changes_90d: paytoChanges,
        price_moves_in_window: moves.length,
        last_move_pct: lastPct === null ? null : Math.round(lastPct * 10) / 10,
        days_since_last_probe: daysOffline,
        uptime_30d: a.reliability_uptime_30d ?? null,
        compliance_grade: a.compliance_grade ?? null,
        risk_level: a.risk_level ?? null,
        headline,
        action,
        deep_dive:
          "slices: x402-payto-stability (wallet swaps), x402-delist-risk (30-day offline wall), x402-price-drift (budget integrity)",
        source_note: "x402-list.com public API, CC BY 4.0; probes every 5-15 minutes, change log capped at 100 most recent events per type",
      },
    };
  },
};
