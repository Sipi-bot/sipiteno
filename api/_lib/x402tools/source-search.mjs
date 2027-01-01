// Source Search: citable search over open, reuse-licensed sources (Wikipedia, Crossref, OpenAlex), no LLM.
// Charging rule: the caller is charged ONLY if at least `min_useful` results pass the usefulness check
// (title + https URL + query terms actually present + deduplicated). Fewer -> 404 no_useful_results, charged:false.
// Upstream licences (checked 2026-12-06):
//   OpenAlex: CC0, commercial reuse and charging users allowed  https://help.openalex.org/api/authentication/
//   Crossref: bibliographic metadata = facts/CC0; abstracts are publisher copyright, so we never return them
//             https://www.crossref.org/documentation/retrieve-metadata/
//   Wikipedia: CC BY-SA 4.0, commercial reuse allowed with attribution + share-alike; UA with contact required
//             https://meta.wikimedia.org/wiki/Wikimedia_Enterprise/FAQ  https://www.mediawiki.org/wiki/Wikimedia_APIs/Rate_limits
// No personal data: author names are not returned.

import { siwxDeclaration, claimFree, releaseFree, logEvent, freeTierInfo, SIWX_KEY } from "../sos-free.mjs";

export const SEARCH_UA = "SipitenoSourceSearch/0.1 (https://sipiteno.com; sales@sipiteno.com) node-fetch";
export const SOURCES = ["wikipedia", "crossref", "openalex"];
const STOP = new Set("a an and are as at be by for from has have how in into is it its of on or that the this to was were what when where which who why will with about over under than vs versus de la le el en und der die das".split(" "));
const TIMEOUT = 5000;

export function contentTerms(q) {
  const norm = String(q || "").toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}\s-]/gu, " ");
  const out = [];
  for (const t of norm.split(/[\s-]+/)) if (t.length >= 2 && !STOP.has(t) && !out.includes(t)) out.push(t);
  return out.slice(0, 12);
}
export function stripHtml(s) {
  return String(s || "").replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&#0?39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
}
// Usefulness: title, https url, and enough query content terms found as whole tokens (or token prefixes for plurals)
// in title+snippet+venue. <=2 terms: all must match; otherwise at least half.
export function tokenMatch(tokens, term) {
  const stem = term.length >= 5 ? term.slice(0, term.length - 2) : null;
  return tokens.some((tk) => tk === term || (term.length >= 3 && tk.startsWith(term) && tk.length - term.length <= 3) || (stem && tk.startsWith(stem) && Math.abs(tk.length - term.length) <= 3));
}
export function isGarbageTitle(t) {
  const s = String(t || "").replace(/\s+/g, " ").trim();
  if (s.length < 8) return true;
  return /^(error|failed|exception|traceback|undefined|null)\b/i.test(s) || /failed to (build|solve|compute|compile)/i.test(s) || /^https?:\/\//i.test(s);
}
export function usefulness(r, terms) {
  if (!r || !r.title || !/^https:\/\//.test(r.url || "")) return { useful: false, matched: 0, reason: "missing_title_or_url" };
  if (isGarbageTitle(r.title)) return { useful: false, matched: 0, reason: "garbage_title" };
  const tokens = contentTerms(r.title + " " + (r.snippet || "") + " " + (r.venue || "")).concat(String(r.title + " " + (r.snippet || "")).toLowerCase().normalize("NFKC").split(/[^\p{L}\p{N}]+/u)).filter(Boolean);
  let matched = 0;
  for (const t of terms) if (tokenMatch(tokens, t)) matched++;
  // Long content terms are treated as required: a made-up word plus a real topic
  // ("flapdoodle ... refrigerated bananas") must not charge just because the real
  // topic words alone reach the half-term threshold.
  const missingLong = terms.filter((t) => t.length >= 6 && !tokenMatch(tokens, t));
  const need = terms.length <= 2 ? terms.length : Math.ceil(terms.length / 2);
  if (missingLong.length) return { useful: false, matched, need, reason: "required_term_missing", missing: missingLong };
  return { useful: matched >= need, matched, need, reason: matched >= need ? null : "query_terms_missing" };
}
const normTitle = (t) => String(t || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export function dedupe(results) {
  const seenDoi = new Set(), seenTitle = new Set(), out = [];
  for (const r of results) {
    const d = r.doi ? r.doi.toLowerCase() : null, t = normTitle(r.title);
    if ((d && seenDoi.has(d)) || (t && seenTitle.has(t))) continue;
    if (d) seenDoi.add(d); if (t) seenTitle.add(t);
    out.push(r);
  }
  return out;
}

async function getJson(fetchImpl, url, headers = {}) {
  const r = await fetchImpl(url, { headers: { "User-Agent": SEARCH_UA, "Api-User-Agent": SEARCH_UA, Accept: "application/json", ...headers }, signal: AbortSignal.timeout(TIMEOUT) });
  if (!r.ok) throw new Error("http_" + r.status);
  return r.json();
}
export function mapWikipedia(j, lang) {
  return ((j && j.query && j.query.search) || []).map((s) => ({
    source: "wikipedia", title: s.title, url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(String(s.title).replace(/ /g, "_"))}`,
    snippet: stripHtml(s.snippet).slice(0, 300), year: s.timestamp ? Number(String(s.timestamp).slice(0, 4)) : null, type: "encyclopedia-article",
    license: "CC BY-SA 4.0", attribution: `Wikipedia contributors, "${s.title}", ${lang}.wikipedia.org (CC BY-SA 4.0)`,
  }));
}
export function mapCrossref(j) {
  return ((j && j.message && j.message.items) || []).map((it) => {
    const doi = it.DOI ? String(it.DOI).toLowerCase() : null;
    const dp = (it.issued && it.issued["date-parts"] && it.issued["date-parts"][0]) || [];
    return {
      source: "crossref", title: stripHtml((it.title || [])[0] || ""), url: doi ? "https://doi.org/" + doi : it.URL || null, doi,
      year: dp[0] || null, venue: stripHtml((it["container-title"] || [])[0] || "") || null, type: it.type || null,
      cited_by: typeof it["is-referenced-by-count"] === "number" ? it["is-referenced-by-count"] : null,
      license: "metadata: facts / CC0 (Crossref); abstract not included", attribution: "Metadata from Crossref (crossref.org)",
    };
  }).filter((r) => r.title);
}
export function mapOpenAlex(j) {
  return ((j && j.results) || []).map((w) => {
    const doi = w.doi ? String(w.doi).replace(/^https?:\/\/doi\.org\//i, "").toLowerCase() : null;
    const loc = w.primary_location || {};
    return {
      source: "openalex", title: stripHtml(w.display_name || ""), url: doi ? "https://doi.org/" + doi : (loc.landing_page_url && /^https:/.test(loc.landing_page_url) ? loc.landing_page_url : w.id ? String(w.id).replace(/^http:/, "https:") : null), doi,
      year: w.publication_year || null, venue: (loc.source && loc.source.display_name) || null, type: w.type || null,
      cited_by: typeof w.cited_by_count === "number" ? w.cited_by_count : null,
      open_access_url: (w.open_access && w.open_access.oa_url) || null,
      license: "CC0 (OpenAlex)", attribution: "Data from OpenAlex (openalex.org), CC0",
    };
  }).filter((r) => r.title);
}

export async function searchAll({ q, sources, limit, lang, year_from }, { fetch: fetchImpl, env = {} }) {
  const per = Math.min(10, limit + 2);
  const enc = encodeURIComponent(q);
  const tasks = {
    wikipedia: () => getJson(fetchImpl, `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&format=json&formatversion=2&srprop=snippet|timestamp&srlimit=${per}&srsearch=${enc}`).then((j) => mapWikipedia(j, lang)),
    crossref: () => getJson(fetchImpl, `https://api.crossref.org/works?rows=${per}&select=DOI,title,issued,container-title,type,URL,is-referenced-by-count&query.bibliographic=${enc}${year_from ? `&filter=from-pub-date:${year_from}` : ""}&mailto=sales@sipiteno.com`).then(mapCrossref),
    openalex: () => getJson(fetchImpl, `https://api.openalex.org/works?per_page=${per}&select=id,doi,display_name,publication_year,cited_by_count,primary_location,type,open_access&search=${enc}${year_from ? `&filter=from_publication_date:${year_from}-01-01` : ""}${env.OPENALEX_API_KEY ? "&api_key=" + encodeURIComponent(env.OPENALEX_API_KEY) : ""}`).then(mapOpenAlex),
  };
  const settled = await Promise.allSettled(sources.map((s) => tasks[s]()));
  const per_source = {}, failed = [], lists = [];
  settled.forEach((s, i) => {
    const name = sources[i];
    if (s.status === "fulfilled") { per_source[name] = s.value.length; lists.push(s.value); }
    else { per_source[name] = null; failed.push({ source: name, error: String((s.reason && s.reason.message) || s.reason).slice(0, 60) }); }
  });
  // round-robin merge so one source cannot crowd out the others
  const merged = [];
  for (let i = 0; i < per; i++) for (const l of lists) if (l[i]) merged.push(l[i]);
  return { merged: dedupe(merged), per_source, failed };
}

export function decideCharge(merged, terms, { limit, min_useful }) {
  const scored = merged.map((r) => ({ r, u: usefulness(r, terms) }));
  const useful = scored.filter((x) => x.u.useful).slice(0, limit).map((x, i) => ({ rank: i + 1, ...x.r, match: { terms_matched: x.u.matched, terms_total: terms.length } }));
  const rejected = scored.filter((x) => !x.u.useful).length;
  return { useful, rejected, charge: useful.length >= min_useful };
}

export function validateQuery(q) {
  const query = String(q.q || q.query || "").trim();
  if (query.length < 3 || query.length > 300) return { ok: false, error: "invalid_query", hint: "q must be 3-300 characters" };
  const terms = contentTerms(query);
  if (!terms.length) return { ok: false, error: "query_has_no_content_terms", hint: "use real keywords, not only stop words" };
  let sources = q.sources ? String(q.sources).toLowerCase().split(",").map((s) => s.trim()).filter(Boolean) : SOURCES.slice();
  if (!sources.length || sources.some((s) => !SOURCES.includes(s))) return { ok: false, error: "invalid_sources", hint: "comma list of: " + SOURCES.join(",") };
  sources = [...new Set(sources)];
  const limit = q.limit === undefined || q.limit === "" ? 5 : Number(q.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 10) return { ok: false, error: "invalid_limit", hint: "1-10" };
  const min_useful = q.min_useful === undefined || q.min_useful === "" ? 1 : Number(q.min_useful);
  if (!Number.isInteger(min_useful) || min_useful < 1 || min_useful > limit) return { ok: false, error: "invalid_min_useful", hint: "1..limit; you are only charged if at least this many useful results are found" };
  const lang = q.lang ? String(q.lang).toLowerCase() : "en";
  if (!/^[a-z]{2,3}$/.test(lang)) return { ok: false, error: "invalid_lang", hint: "Wikipedia language code, e.g. en, de, uk" };
  const year_from = q.year_from ? Number(q.year_from) : null;
  if (year_from !== null && (!Number.isInteger(year_from) || year_from < 1800 || year_from > 2100)) return { ok: false, error: "invalid_year_from" };
  return { ok: true, value: { q: query, terms, sources, limit, min_useful, lang, year_from } };
}

export async function runSearch(v, ctx) {
  const t0 = Date.now();
  let s;
  // Upstream search-provider failure is OUR dependency being down, not a buyer
  // error: return 503 (service unavailable) charged:false with no settlement.
  try { s = await searchAll(v, ctx); } catch (e) {
    return { ok: false, status: 503, error: "sources_unavailable", note: "no source could be queried, so no payment was taken" };
  }
  if (s.failed.length === v.sources.length) return { ok: false, status: 503, error: "sources_unavailable", note: "every source failed, so no payment was taken", body: { sources_failed: s.failed } };
  const d = decideCharge(s.merged, v.terms, v);
  const meta = { query: v.q, terms: v.terms, sources_queried: v.sources, results_per_source: s.per_source, sources_failed: s.failed, candidates: s.merged.length, rejected_not_useful: d.rejected, min_useful: v.min_useful, latency_ms: Date.now() - t0 };
  if (!d.charge) return { ok: false, status: 404, error: "no_useful_results", note: `fewer than ${v.min_useful} useful result(s) found, so no payment was taken`, body: { useful_count: d.useful.length, ...meta } };
  return { ok: true, result: { useful_count: d.useful.length, results: d.useful, ...meta, charge_rule: "charged only because useful_count >= min_useful", licences: "Wikipedia CC BY-SA 4.0 (keep attribution); Crossref metadata facts/CC0; OpenAlex CC0" } };
}

export const sourceSearchTool = {
  slug: "source-search",
  path: "/api/x402/source-search",
  // Use CDP so successful Base payments publish this route to Bazaar.
  // The 2026-12-08 CDP rejection was caused by unsupported extensions; the paid
  // handler now forwards only the bazaar extension.
  facilitator: "cdp",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno Source Search (pay only for useful results)",
  tags: ["search", "citations", "papers", "doi", "wikipedia", "openalex", "crossref", "research", "no-llm"],
  description:
    "Citable search over open sources: Wikipedia, Crossref and OpenAlex (250M+ works). Returns deduplicated results with title, https URL or DOI, year, venue, citation count and a licence line per result. You are charged $0.005 USDC on Base ONLY if at least min_useful results (default 1) contain your query terms; otherwise 404 and nothing is charged. No LLM, no personal data. Free: 20 useful searches per wallet per UTC day.",
  params: {
    q: { description: "Search query, 3-300 characters" },
    sources: { description: "Comma list of wikipedia,crossref,openalex (default all)" },
    limit: { description: "Max useful results to return, 1-10 (default 5)" },
    min_useful: { description: "Charge only if at least this many useful results are found, 1..limit (default 1)" },
    lang: { description: "Wikipedia language code (default en)" },
    year_from: { description: "Optional earliest publication year for papers" },
  },
  required: ["q"],
  exampleQuery: { q: "solid state battery electrolyte", limit: "5", min_useful: "2" },
  outputSchema: {
    type: "object",
    properties: { useful_count: { type: "integer" }, results: { type: "array" }, results_per_source: { type: "object" }, sources_failed: { type: "array" }, "query": { "type": "string" }, "terms": { "type": "array" }, "sources_queried": { "type": "array" }, "candidates": { "type": "number" }, "rejected_not_useful": { "type": "number" }, "min_useful": { "type": "number" }, "latency_ms": { "type": "number" }, "charge_rule": { "type": "string" }, "licences": { "type": "string" } },
    required: ["useful_count", "results"],
  },
  outputExample: {
      "useful_count": 5,
      "results": [
        {
          "rank": 1,
          "source": "wikipedia",
          "title": "Solid-state battery",
          "url": "https://en.wikipedia.org/wiki/Solid-state_battery",
          "snippet": "A solid-state battery (SSB) is an electrical battery that uses a solid electrolyte to conduct ions between the electrodes, instead of the liquid or gel",
          "year": 2026,
          "type": "encyclopedia-article",
          "license": "CC BY-SA 4.0",
          "attribution": "Wikipedia contributors, \"Solid-state battery\", en.wikipedia.org (CC BY-SA 4.0)",
          "match": {
            "terms_matched": 4,
            "terms_total": 4
          }
        },
        {
          "rank": 2,
          "source": "crossref",
          "title": "Visualizing Chemomechanical Degradation of a Solid-State Battery Electrolyte",
          "url": "https://doi.org/10.1021/acsenergylett.9b00816.s001",
          "doi": "10.1021/acsenergylett.9b00816.s001",
          "year": null,
          "venue": null,
          "type": "component",
          "cited_by": 0,
          "license": "metadata: facts / CC0 (Crossref); abstract not included",
          "attribution": "Metadata from Crossref (crossref.org)",
          "match": {
            "terms_matched": 4,
            "terms_total": 4
          }
        },
        {
          "rank": 3,
          "source": "wikipedia",
          "title": "Semi-solid-state battery",
          "url": "https://en.wikipedia.org/wiki/Semi-solid-state_battery",
          "snippet": "lithium-ion batteries (LIB) with liquid electrolytes and all-solid-state batteries (ASSB) using a hybrid solid-liquid semi-solid-state electrolyte. The primary",
          "year": 2026,
          "type": "encyclopedia-article",
          "license": "CC BY-SA 4.0",
          "attribution": "Wikipedia contributors, \"Semi-solid-state battery\", en.wikipedia.org (CC BY-SA 4.0)",
          "match": {
            "terms_matched": 4,
            "terms_total": 4
          }
        },
        {
          "rank": 4,
          "source": "crossref",
          "title": "Quasi-Solid-State NaO2 Battery with Composite Polymer Electrolyte",
          "url": "https://doi.org/10.1021/acsami.4c04613.s001",
          "doi": "10.1021/acsami.4c04613.s001",
          "year": null,
          "venue": null,
          "type": "component",
          "cited_by": 0,
          "license": "metadata: facts / CC0 (Crossref); abstract not included",
          "attribution": "Metadata from Crossref (crossref.org)",
          "match": {
            "terms_matched": 4,
            "terms_total": 4
          }
        },
        {
          "rank": 5,
          "source": "openalex",
          "title": "Understanding solid-state battery electrolytes using atomistic modelling and machine learning",
          "url": "https://doi.org/10.1038/s41578-025-00817-y",
          "doi": "10.1038/s41578-025-00817-y",
          "year": 2025,
          "venue": "Nature Reviews Materials",
          "type": "review",
          "cited_by": 176,
          "open_access_url": null,
          "license": "CC0 (OpenAlex)",
          "attribution": "Data from OpenAlex (openalex.org), CC0",
          "match": {
            "terms_matched": 4,
            "terms_total": 4
          }
        }
      ],
      "query": "solid state battery electrolyte",
      "terms": [
        "solid",
        "state",
        "battery",
        "electrolyte"
      ],
      "sources_queried": [
        "wikipedia",
        "crossref",
        "openalex"
      ],
      "results_per_source": {
        "wikipedia": 7,
        "crossref": 7,
        "openalex": 7
      },
      "sources_failed": [],
      "candidates": 20,
      "rejected_not_useful": 0,
      "min_useful": 2,
      "latency_ms": 3074,
      "charge_rule": "charged only because useful_count >= min_useful",
      "licences": "Wikipedia CC BY-SA 4.0 (keep attribution); Crossref metadata facts/CC0; OpenAlex CC0"
    },
  validate: validateQuery,
  run: (v, ctx) => runSearch(v, ctx),
  extraExtensions: () => ({ [SIWX_KEY]: siwxDeclaration("/api/x402/source-search", Date.now(), `Free Source Search: ${20} useful searches per wallet per UTC day (global cap ${1000}/day, shared with Sign-or-Stop). No payment, no funds moved.`) }),
  freeTier: { info: freeTierInfo, claim: (h, ctx) => claimFree(h, { ...ctx, path: "/api/x402/source-search" }), release: releaseFree },
  onEvent: logEvent,
};

// Free preview: same search, but only titles + sources of the top 3 and the would-charge decision. In-memory rate cap
// per IP (best effort, per instance): 120 per hour (raised 6 Dec for the 50-query relevance check; still a DoS guard). Never settles anything.
const previewHits = new Map();
export async function servePreview(req, res, deps = {}) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "no-store");
  const ip = String((req.headers && (req.headers["x-forwarded-for"] || req.headers["x-real-ip"])) || "local").split(",")[0].trim();
  const now = Date.now(), win = 3600e3, list = (previewHits.get(ip) || []).filter((t) => now - t < win);
  if (list.length >= 120) return res.status(429).json({ error: "preview_limit", limit: "120 previews per hour per IP", paid: sourceSearchTool.path, charged: false });
  list.push(now); previewHits.set(ip, list);
  const raw = req.query || {};
  const known = new Set(Object.keys(sourceSearchTool.params || {})); // drop route keys like tool=slug
  const filtered = Object.fromEntries(Object.entries(raw).filter(([k]) => known.has(k)));
  const q = Object.keys(filtered).length ? filtered : { ...(sourceSearchTool.exampleQuery || {}) }; // same no-param example fallback as the generic preview
  const v = validateQuery(q);
  if (!v.ok) return res.status(400).json({ error: v.error, hint: v.hint, charged: false });
  const out = await runSearch(v.value, { fetch: deps.fetch || fetch, env: deps.env || process.env });
  const src = out.ok ? out.result : out.body || {};
  return res.status(200).json({
    preview: true, charged: false, would_charge: Boolean(out.ok), would_status: out.ok ? 200 : out.status, decision: out.ok ? "paid call would settle $0.005" : (out.error + ": paid call would NOT be charged"),
    useful_count: src.useful_count || 0, top_titles: ((out.ok && src.results) || []).slice(0, 3).map((r) => ({ source: r.source, title: r.title })),
    results_per_source: src.results_per_source, sources_failed: src.sources_failed, rejected_not_useful: src.rejected_not_useful, min_useful: v.value.min_useful,
    // family contract: same payload mirrored under result like every other preview
    result: out.ok ? { useful_count: src.useful_count || 0, top_titles: ((out.ok && src.results) || []).slice(0, 3).map((r) => ({ source: r.source, title: r.title })), results_per_source: src.results_per_source, sources_failed: src.sources_failed, rejected_not_useful: src.rejected_not_useful, min_useful: v.value.min_useful } : undefined,
    paid_endpoint: sourceSearchTool.path,
  });
}
