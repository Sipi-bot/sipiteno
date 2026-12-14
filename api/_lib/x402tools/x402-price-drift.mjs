import { assertPublicHttpUrl } from "../ssrf-guard.mjs";
// x402-price-drift: did the seller you budgeted quietly change their price?
// Buyers pin an assumed price per seller, then agents keep calling for weeks
// while the seller edits prices - x402-list's public change log holds 3,662+
// price_changed events (diffed on every probe, with old and new prices per
// endpoint). Margin math built on a stale price silently breaks. This tool
// pulls the seller's price_changed timeline from the keyless x402-list API
// (CC BY 4.0) for your look-back window, compares old vs new prices, and
// grades one verdict. Verdicts: price_stable (no changes in window),
// price_moved (exactly one), price_escalating (2+ moves in window, or the
// last move raised the price 50%+), not_listed, source_unavailable.
// $0.002 on Base. Preview at /api/x402/x402-price-drift-preview.

const API = "https://x402-list.com/api/v1";
const UA = "sipiteno-price-drift/1.0 (attribution: x402-list.com, CC BY 4.0)";

function hostOf(raw) {
  try {
    const u = new URL(String(raw).includes("://") ? String(raw) : "https://" + String(raw));
    return u.hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

// Pure grading: changes = [{age_days, pct}] where pct is signed price change
// percent (new vs old), separated from fetch so tests run offline.
export function gradeDrift(changes, days_back) {
  const moves = changes.filter((c) => Number.isFinite(c.pct));
  if (moves.length === 0) {
    return {
      verdict: "price_stable",
      signals: [`no price changes observed in the last ${days_back} days`],
      moves: 0,
      last_pct: null,
    };
  }
  const last = moves[0];
  const raises = moves.filter((c) => c.pct > 0);
  const signals = [`price changed ${moves.length} time${moves.length === 1 ? "" : "s"} in the last ${days_back} days`];
  if (moves.length >= 2) signals.push(`${moves.length >= 3 ? "3+ edits" : "two edits"} inside one window means the price is actively being tuned`);
  if (last.pct >= 50) signals.push(`the most recent change was +${last.pct.toFixed(0)}%`);
  const verdict = moves.length >= 2 || last.pct >= 50 ? "price_escalating" : "price_moved";
  return { verdict, signals, moves: moves.length, last_pct: Math.round(last.pct * 10) / 10 };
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

async function getJson(url) {
  const r = await fetch(await assertPublicHttpUrl(url), { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error(`x402_list_http_${r.status}`);
  return r.json();
}

export const priceDriftTool = {
  slug: "x402-price-drift",
  path: "/api/x402/x402-price-drift",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Price Drift",
  tags: ["budgeting", "trust", "ai-agents"],
  description:
    "x402-price-drift: did the seller you budgeted quietly change their price? Pulls their price_changed timeline from x402-list's public change log for your look-back window, compares old vs new prices per endpoint. Verdicts price_stable / price_moved / price_escalating / not_listed. Send url or slug, optional days_back 7-90. $0.002 on Base.",
  params: {
    url: { description: "seller origin or endpoint URL, e.g. https://seller.example.com - or use slug" },
    slug: { description: "x402-list.com service slug, e.g. sipiteno-agent-pre-checks" },
    days_back: { description: "look-back window in days, 7-90, default 30" },
  },
  required: [],
  exampleQuery: { url: "https://sipiteno.com" },
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string" }, moves_in_window: { type: "number" }, "slug": { "type": "string" }, "name": { "type": "string" }, "days_back": { "type": "number" }, "last_move_pct": { "type": ["string", "null"] }, "events": { "type": "array" }, "signals": { "type": "array" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" } },
  },
  outputExample: {
      "verdict": "price_stable",
      "slug": "sipiteno-agent-pre-checks",
      "name": "Sipiteno agent pre-checks",
      "days_back": 30,
      "moves_in_window": 0,
      "last_move_pct": null,
      "events": [],
      "signals": [
        "no price changes observed in the last 30 days"
      ],
      "headline": "stable: no price edits on record for Sipiteno agent pre-checks in 30 days - your budgeted per-call price still holds",
      "action": "keep the budget: re-run weekly or after any seller announcement; pair with x402-payto-stability so wallet swaps cannot ride under a calm price chart",
      "source_note": "x402-list.com public change log (CC BY 4.0); price changes are diffed on every 5-15 minute probe, window capped at 100 most recent events",
      "context_note": "buyer trust triad: x402-payto-stability (wallet swaps), x402-delist-risk (listing survival), x402-price-drift (budget integrity)"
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
    let events = [];
    try {
      const search = await getJson(`${API}/services?q=${encodeURIComponent(wantedSlug || host)}&per_page=10`);
      const items = Array.isArray(search?.data) ? search.data : [];
      found =
        items.find((s) => (wantedSlug && s.slug === wantedSlug) || (host && String(s.base_url || "").includes(host))) ||
        items[0] ||
        null;
      if (found) {
        const log = await getJson(`${API}/changes?type=price_changed&per_page=100`);
        const cutoff = Date.now() - v.days_back * 864e5;
        events = (Array.isArray(log?.data) ? log.data : [])
          .filter((e) => e.slug === found.slug && Date.parse(e.observed_at || "") >= cutoff)
          .map((e) => ({
            observed_at: e.observed_at,
            pct: pctOf(e),
            summary: Array.isArray(e.summary?.priceChanges)
              ? e.summary.priceChanges.map((p) => ({ endpoint: p.endpoint, old: p.oldPrice, new: p.newPrice }))
              : undefined,
          }));
      }
    } catch (err) {
      return {
        ok: true,
        result: {
          verdict: "source_unavailable",
          signals: [],
          headline: "x402-list.com change log unreachable right now, no drift grade possible",
          action: "retry in a few minutes; prices are diffed on every probe, so the timeline catches up fast",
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
          headline: "not in the directory: no price-change history exists, budget from their live 402 challenge instead",
          action: "run x402-check-endpoint to read the actual challenge and pin the price yourself, then re-check weekly once they are listed",
          source_note: "x402-list.com public API, CC BY 4.0",
        },
      };
    }
    const changes = events.map((e) => ({ pct: e.pct }));
    const graded = gradeDrift(changes, v.days_back);
    const headline =
      graded.verdict === "price_stable"
        ? `stable: no price edits on record for ${found.name} in ${v.days_back} days - your budgeted per-call price still holds`
        : graded.verdict === "price_moved"
          ? `moved once: one price edit in ${v.days_back} days${graded.last_pct != null ? ` (${graded.last_pct >= 0 ? "+" : ""}${graded.last_pct}% avg)` : ""} - normal tuning, but re-pin your budget to the new price`
          : `escalating: ${graded.signals[0].replace(/^[a-z]/, (c) => c.toUpperCase())} - treat every new quote as unverified until you re-check, and cap per-call exposure`;
    const action =
      graded.verdict === "price_stable"
        ? `keep the budget: re-run weekly or after any seller announcement; pair with x402-payto-stability so wallet swaps cannot ride under a calm price chart`
        : graded.verdict === "price_moved"
          ? `re-pin the budget now: pull their current 402 challenge (x402-check-endpoint), update your per-call ceiling, and re-run this drift check monthly`
          : `stop assuming: stop assuming the old price; hard-code an upper bound on per-call spend and watch x402-pay-decode output on every quote until the seller settles on a price`;
    return {
      ok: true,
      result: {
        verdict: graded.verdict,
        slug: found.slug,
        name: found.name,
        days_back: v.days_back,
        moves_in_window: graded.moves,
        last_move_pct: graded.last_pct,
        events,
        signals: graded.signals,
        headline,
        action,
        source_note: "x402-list.com public change log (CC BY 4.0); price changes are diffed on every 5-15 minute probe, window capped at 100 most recent events",
        context_note:
          "buyer trust triad: x402-payto-stability (wallet swaps), x402-delist-risk (listing survival), x402-price-drift (budget integrity)",
      },
    };
  },
};
