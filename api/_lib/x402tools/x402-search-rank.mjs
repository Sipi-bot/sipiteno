import { assertPublicHttpUrl } from "../ssrf-guard.mjs";
// x402-search-rank: seller-side findability audit - when an agent searches
// the catalogs for what you sell, do you appear? Discovery is the whole game:
// x402-list's /best endpoint is the ranked-verdict engine agents use to pick
// a service for a need, and agent-tools.cloud merges 40+ source catalogs into
// one search. This tool sends a real buyer query (your category keywords) to
// both public search APIs and reports your position in each. Verdicts:
// findable_top (top 3 in at least one), findable (in top N somewhere),
// buried (listed but past the cutoff everywhere), invisible (nowhere),
// source_unavailable. Keyless, CC BY 4.0 attribution for x402-list.
// $0.002 on Base. Preview at /api/x402/x402-search-rank-preview.

const XLIST = "https://x402-list.com/api/v1/best";
const ATC = "https://agent-tools.cloud/api/v1/search";
const UA = "sipiteno-search-rank/1.0 (attribution: x402-list.com, CC BY 4.0)";

function hostOf(raw) {
  try {
    const u = new URL(String(raw).includes("://") ? String(raw) : "https://" + String(raw));
    return u.hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

// Pure grading, separated from fetch so tests run offline.
// positions = [{source, position|null}] where position is 1-based or null
// if the seller did not appear in the returned window; cutoff = how deep we looked.
export function gradeRank(positions, cutoff) {
  const found = positions.filter((p) => Number.isFinite(p.position));
  const best = found.length ? Math.min(...found.map((p) => p.position)) : null;
  const verdict =
    best !== null && best <= 3
      ? "findable_top"
      : best !== null && best <= cutoff
        ? "findable"
        : found.length > 0
          ? "buried"
          : "invisible";
  const signals = positions.map((p) =>
    p.position === null ? `${p.source}: not in the top ${p.cutoff} results` : `${p.source}: position ${p.position}`
  );
  return { verdict, best_position: best, positions, signals };
}

async function getJson(url) {
  const r = await fetch(await assertPublicHttpUrl(url), { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error(`catalog_http_${r.status}`);
  return r.json();
}

export const searchRankTool = {
  slug: "x402-search-rank",
  path: "/api/x402/x402-search-rank",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Search Rank",
  tags: ["distribution", "seo", "ai-agents"],
  description:
    "x402-search-rank: when an agent searches the catalogs for what you sell, do you appear? Sends your buyer query to x402-list /best (the ranked-verdict engine) and agent-tools.cloud search, reports your position in each, and grades findable_top / findable / buried / invisible. Send url or slug plus q. $0.002 on Base.",
  params: {
    url: { description: "seller origin or endpoint URL, e.g. https://seller.example.com - or use slug" },
    slug: { description: "x402-list.com service slug, e.g. sipiteno-agent-pre-checks" },
    q: { description: "the buyer query an agent would search, e.g. 'weather api' or 'sanctions screening'" },
    limit: { description: "how deep to look in each catalog, 5-25, default 10" },
  },
  required: ["q"],
  exampleQuery: { slug: "sipiteno-agent-pre-checks", q: "pre-payment check x402" },
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string" }, best_position: { type: ["number", "null"] }, "q": { "type": "string" }, "cutoff": { "type": "number" }, "positions": { "type": "array" }, "signals": { "type": "array" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" } },
  },
  outputExample: {
      "verdict": "invisible",
      "q": "pre-payment check x402",
      "cutoff": 10,
      "best_position": null,
      "positions": [
        {
          "source": "x402-list /best",
          "cutoff": 10,
          "position": null
        },
        {
          "source": "agent-tools.cloud",
          "cutoff": 10,
          "position": null
        }
      ],
      "signals": [
        "x402-list /best: not in the top 10 results",
        "agent-tools.cloud: not in the top 10 results"
      ],
      "headline": "invisible: not in the top 10 for \"pre-payment check x402\" - agents searching this phrase cannot find you at all",
      "action": "get discovered: make sure you are listed at all (x402-list.com/submit), add capability tags in your manifest, and check x402-directory-coverage to confirm which catalogs carry you",
      "source_note": "x402-list.com /best (CC BY 4.0) + agent-tools.cloud /api/v1/search; both are the discovery surfaces agents actually query at runtime",
      "context_note": "findability trilogy: x402-search-rank (do agents find you), x402-directory-coverage (which catalogs carry you), x402-discovery-files (can crawlers read you)"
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
    const query = String(q?.q || "").trim();
    if (query.length < 2) return { ok: false, error: "q_too_short" };
    if (query.length > 120) return { ok: false, error: "q_too_long" };
    let limit = 10;
    if (q?.limit !== undefined) {
      limit = Number(q.limit);
      if (!Number.isFinite(limit)) return { ok: false, error: "limit_not_a_number" };
      if (limit < 5 || limit > 25) return { ok: false, error: "limit_out_of_range_5_to_25" };
    }
    out.url = url || undefined;
    out.slug = slug || undefined;
    out.q = query;
    out.limit = Math.floor(limit);
    return { ok: true, value: out };
  },
  async run(v) {
    const wantedSlug = v.slug || null;
    const host = v.url ? hostOf(v.url) : null;

    let xlistRank = null;
    let atcRank = null;
    let sourceNote = "x402-list.com /best (CC BY 4.0) + agent-tools.cloud /api/v1/search";

    const tasks = [
      getJson(`${XLIST}?q=${encodeURIComponent(v.q)}&limit=${v.limit}`)
        .then((j) => {
          const recs = Array.isArray(j?.data?.recommendations) ? j.data.recommendations : [];
          xlistRank = { source: "x402-list /best", cutoff: v.limit, position: null };
          const i = recs.findIndex((r) => (wantedSlug && r.slug === wantedSlug) || (host && String(r.base_url || "").includes(host)));
          if (i >= 0) xlistRank.position = i + 1;
        })
        .catch(() => {}),
      getJson(`${ATC}?q=${encodeURIComponent(v.q)}`)
        .then((j) => {
          const items = (Array.isArray(j?.services) ? j.services : []).slice(0, v.limit);
          atcRank = { source: "agent-tools.cloud", cutoff: v.limit, position: null };
          const i = items.findIndex((s) => {
            const u = String(s.url || "");
            return (wantedSlug && u.includes(wantedSlug)) || (host && u.includes(host));
          });
          if (i >= 0) atcRank.position = i + 1;
        })
        .catch(() => {}),
    ];
    await Promise.all(tasks);
    const positions = [xlistRank, atcRank].filter(Boolean);
    if (positions.length === 0) {
      return {
        ok: true,
        result: {
          verdict: "source_unavailable",
          best_position: null,
          signals: [],
          headline: "both catalog search APIs unreachable right now, no rank audit possible",
          action: "retry in a few minutes; both are keyless public endpoints",
          source_note: sourceNote,
        },
      };
    }
    const graded = gradeRank(positions, v.limit);
    const headline =
      graded.verdict === "findable_top"
        ? `findable_top: position ${graded.best_position} for "${v.q}" - agents pick from the top of this list, keep the record strong (uptime, conformance, traction)`
        : graded.verdict === "findable"
          ? `findable: listed for "${v.q}" at position ${graded.best_position} (cutoff ${v.limit}) - visible to agents that read deep, not to skimmers`
          : graded.verdict === "buried"
            ? `buried: listed but past position ${v.limit} everywhere - agents effectively never see you for this query`
            : `invisible: not in the top ${v.limit} for "${v.q}" - agents searching this phrase cannot find you at all`;
    const action =
      graded.verdict === "findable_top"
        ? "defend the position: keep uptime above 95%, conformance grade A/B, and widen the endpoint list in /.well-known/x402 so the ranked engine keeps scoring you high"
        : graded.verdict === "findable"
          ? `climb: improve the signals the ranker reads (uptime, conformance grade, on-chain traction) and re-run with a more specific query to find winnable niches`
          : graded.verdict === "buried"
            ? `differentiate: target a narrower buyer query where competition is thin (run this tool on several queries to map the open ones), and strengthen traction signals`
            : `get discovered: make sure you are listed at all (x402-list.com/submit), add capability tags in your manifest, and check x402-directory-coverage to confirm which catalogs carry you`;
    return {
      ok: true,
      result: {
        verdict: graded.verdict,
        q: v.q,
        cutoff: v.limit,
        best_position: graded.best_position,
        positions: graded.positions,
        signals: graded.signals,
        headline,
        action,
        source_note: sourceNote + "; both are the discovery surfaces agents actually query at runtime",
        context_note:
          "findability trilogy: x402-search-rank (do agents find you), x402-directory-coverage (which catalogs carry you), x402-discovery-files (can crawlers read you)",
      },
    };
  },
};
