// Sanctions Name Screen: fuzzy-match a person, company, vessel or aircraft name against the U.S. Treasury OFAC
// SDN list and the OFAC Consolidated (non-SDN) list, downloaded live from OFAC's Sanctions List Service
// (U.S. government work, public domain). Lists are cached in memory for 6 hours. Names are never stored or logged.
// EU / UN / UK lists are NOT included yet (licence and format review pending).
import { latinVariants, scriptProfile, transliterateToLatin } from "../transliterate.mjs";

const BASE = "https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/";
const FILES = { sdn: "SDN.CSV", alt: "ALT.CSV", add: "ADD.CSV", cprim: "CONS_PRIM.CSV", calt: "CONS_ALT.CSV", cadd: "CONS_ADD.CSV" };
const TTL_MS = 6 * 3600e3;
const STALE_MAX_MS = 72 * 3600e3;

// RFC4180-ish CSV parser (OFAC files: double-quoted fields, "-0-" for empty).
export function parseCsv(text) {
  const rows = []; let row = []; let f = ""; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
      else f += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(f); f = "";
      if (row.length > 1 || row[0].trim() !== "") rows.push(row);
      row = [];
    } else f += c;
  }
  if (f !== "" || row.length) { row.push(f); rows.push(row); }
  return rows.map((r) => r.map((x) => { const t = x.trim(); return t === "-0-" ? "" : t; }));
}

const STOP = new Set("the of and de del la le el al bin ibn".split(" "));
const ENTITY_SUFFIX = new Set("ltd limited llc l l c inc incorporated corp corporation co company jsc ojsc pjsc cjsc ooo oao zao gmbh ag sa s a sarl srl spa bv nv plc pte pty lp llp fze fzco fzc fz tov tov. as ab oy kg group holding holdings international trading".split(" "));
export function normName(s) {
  return String(s || "")
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/ß/g, "ss").replace(/[æ]/g, "ae").replace(/[ø]/g, "o").replace(/[ł]/g, "l").replace(/[đ]/g, "d")
    .replace(/[''`´]/g, "").replace(/[^a-z0-9\u0400-\u04ff\u0600-\u06ff\u4e00-\u9fff]+/g, " ").trim();
}
export function tokens(s, { entity = false } = {}) {
  const folded = transliterateToLatin(s);
  const t = normName(folded).split(" ").filter(Boolean).filter((w) => !STOP.has(w));
  const core = entity ? t.filter((w) => !ENTITY_SUFFIX.has(w)) : t;
  return core.length ? core : t;
}

function tokenSets(s, entity) {
  const sets = [];
  const seen = new Set();
  for (const variant of latinVariants(s)) {
    const t = tokens(variant, { entity });
    const key = t.join(" ");
    if (!t.length || seen.has(key)) continue;
    seen.add(key);
    sets.push(t);
  }
  const orig = normName(s).split(" ").filter(Boolean).filter((w) => !STOP.has(w));
  const origCore = entity ? orig.filter((w) => !ENTITY_SUFFIX.has(w)) : orig;
  const origTokens = origCore.length ? origCore : orig;
  const origKey = origTokens.join(" ");
  if (origTokens.length && !seen.has(origKey)) sets.push(origTokens);
  return sets.length ? sets : [[]];
}

function bestNameScore(querySets, candidateSets) {
  let best = 0;
  for (const qt of querySets) {
    for (const ct of candidateSets) {
      const s = nameScore(qt, ct);
      if (s > best) best = s;
    }
  }
  return best;
}
export function jaroWinkler(a, b) {
  if (a === b) return 1;
  const la = a.length, lb = b.length;
  if (!la || !lb) return 0;
  const win = Math.max(0, Math.floor(Math.max(la, lb) / 2) - 1);
  const ma = new Array(la).fill(false), mb = new Array(lb).fill(false);
  let m = 0;
  for (let i = 0; i < la; i++) {
    const lo = Math.max(0, i - win), hi = Math.min(lb - 1, i + win);
    for (let j = lo; j <= hi; j++) if (!mb[j] && a[i] === b[j]) { ma[i] = mb[j] = true; m++; break; }
  }
  if (!m) return 0;
  let t = 0, k = 0;
  for (let i = 0; i < la; i++) if (ma[i]) { while (!mb[k]) k++; if (a[i] !== b[k]) t++; k++; }
  const jaro = (m / la + m / lb + (m - t / 2) / m) / 3;
  let p = 0; while (p < 4 && p < la && p < lb && a[p] === b[p]) p++;
  return jaro + p * 0.1 * (1 - jaro);
}
// Order-insensitive token match: every query token is paired with its best candidate token.
// Score is weighted by token length and penalised for candidate tokens left unmatched.
export function nameScore(qt, ct) {
  if (!qt.length || !ct.length) return 0;
  const used = new Set(); let sum = 0, wsum = 0;
  for (const q of qt) {
    let best = 0, bj = -1;
    for (let j = 0; j < ct.length; j++) {
      if (used.has(j)) continue;
      const c = ct[j];
      let s = jaroWinkler(q, c);
      if (s < 1 && (q.length === 1 || c.length === 1)) s = q[0] === c[0] && q.length !== c.length ? 0.75 : 0; // initial vs full word
      else if (s < 1 && Math.min(q.length, c.length) <= 4) s -= 0.1; // short tokens: one letter off matters more
      if (s > best) { best = s; bj = j; }
    }
    if (bj >= 0 && best >= 0.8) used.add(bj); else best = Math.min(best, 0.5);
    const w = Math.max(2, q.length);
    sum += best * w; wsum += w;
  }
  let s = sum / wsum;
  const unmatched = ct.length - used.size;
  if (unmatched > 0) s *= Math.pow(0.93, unmatched);
  if (qt.length === 1 && ct.length > 1) s *= 0.9; // one-word query against a multi-word name
  if (ct.every((c) => c.length === 1) && !qt.every((q) => q.length === 1)) s *= 0.8; // candidate is only initials
  const qj = qt.join(""), cj = ct.join("");
  const ratio = Math.min(qj.length, cj.length) / Math.max(qj.length, cj.length);
  const joined = ratio >= 0.75 && Math.min(qj.length, cj.length) >= 4 ? jaroWinkler(qj, cj) * (qt.length === ct.length ? 0.98 : 0.92) : 0;
  return Math.round(Math.max(0, Math.max(s, joined)) * 1000) / 1000;
}

const typeOf = (t) => { const x = String(t || "").toLowerCase(); return x === "individual" ? "individual" : x === "vessel" ? "vessel" : x === "aircraft" ? "aircraft" : "entity"; };
function dobYears(remarks) {
  const ys = new Set(); const re = /DOB[^;]*?((?:19|20)\d{2})(?:\s*to\s*((?:19|20)\d{2}))?/gi; let m;
  while ((m = re.exec(remarks || ""))) { const a = +m[1], b = m[2] ? +m[2] : a; for (let y = a; y <= Math.min(b, a + 10); y++) ys.add(y); }
  return [...ys];
}
export function buildIndex(files) {
  const entries = new Map();
  const addPrim = (rows, list) => {
    for (const r of rows) {
      if (!/^\d+$/.test(r[0] || "")) continue;
      const key = list + ":" + r[0];
      const type = typeOf(r[2]);
      entries.set(key, { list, uid: Number(r[0]), name: r[1], type, programs: (r[3] || "").split(/\]?\s*\[|;/).map((x) => x.replace(/[[\]]/g, "").trim()).filter(Boolean), remarks: r[11] || "", countries: new Set(), dob_years: dobYears(r[11]), names: [{ n: r[1], kind: "primary", t: tokens(r[1], { entity: type !== "individual" }), tSets: tokenSets(r[1], type !== "individual") }] });
    }
  };
  const addAlt = (rows, list) => {
    for (const r of rows) {
      const e = entries.get(list + ":" + r[0]); if (!e || !r[3]) continue;
      e.names.push({ n: r[3], kind: (r[2] || "aka").toLowerCase(), weak: /weak/i.test(r[4] || ""), t: tokens(r[3], { entity: e.type !== "individual" }), tSets: tokenSets(r[3], e.type !== "individual") });
    }
  };
  const addAdd = (rows, list) => {
    for (const r of rows) { const e = entries.get(list + ":" + r[0]); if (e && r[4]) e.countries.add(r[4]); }
  };
  addPrim(files.sdn, "SDN"); addPrim(files.cprim || [], "CONSOLIDATED");
  addAlt(files.alt, "SDN"); addAlt(files.calt || [], "CONSOLIDATED");
  addAdd(files.add || [], "SDN"); addAdd(files.cadd || [], "CONSOLIDATED");
  return [...entries.values()];
}

export function screenName(index, { name, type, country, dobYear, minScore }) {
  const isInd = type === "individual";
  const qtSets = tokenSets(name, type ? !isInd : false);
  const qtESets = tokenSets(name, true);
  const hits = [];
  for (const e of index) {
    if (type && type !== "any" && e.type !== type) continue;
    let best = 0, bn = null;
    const qSets = e.type === "individual" ? qtSets : qtESets;
    for (const nm of e.names) {
      const candSets = nm.tSets || [nm.t];
      const s = bestNameScore(qSets, candSets) * (nm.weak ? 0.95 : 1);
      if (s > best) { best = s; bn = nm; }
    }
    if (best < minScore) continue;
    let adj = best; const notes = [];
    const ctry = [...e.countries];
    if (country && ctry.length) { if (ctry.some((c) => normName(c) === normName(country))) { adj = Math.min(1, adj + 0.02); notes.push("country_matches"); } else { adj -= 0.05; notes.push("country_differs"); } }
    if (dobYear && e.dob_years.length) { if (e.dob_years.includes(dobYear)) { adj = Math.min(1, adj + 0.03); notes.push("birth_year_matches"); } else { adj -= 0.1; notes.push("birth_year_differs"); } }
    if (adj < minScore) continue;
    hits.push({ list: e.list === "SDN" ? "OFAC SDN" : "OFAC Consolidated (non-SDN)", uid: e.uid, name: e.name, matched_name: bn.n, matched_name_kind: bn.weak ? "weak aka" : bn.kind, type: e.type, programs: e.programs, countries: ctry.slice(0, 6), birth_years: e.dob_years.slice(0, 6), score: Math.round(adj * 1000) / 1000, notes });
  }
  hits.sort((a, b) => b.score - a.score);
  return hits;
}

// Parsed OFAC lists live in module memory so warm invocations skip the 3-6s download+parse.
let CACHE = null; // { at, index, lastModified, counts }
export function _setCache(c) { CACHE = c; }
async function getText(fetchImpl, file) {
  const r = await fetchImpl(BASE + file, { headers: { "User-Agent": "SipitenoBot/1.0 (+https://sipiteno.com)" }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(file + "_http_" + r.status);
  const lm = r.headers && r.headers.get ? r.headers.get("last-modified") : null;
  return { text: await r.text(), lm };
}
export async function loadLists(fetchImpl, now = Date.now()) {
  if (CACHE && now - CACHE.at < TTL_MS) return { ...CACHE, cache: "fresh" };
  try {
    const keys = Object.keys(FILES);
    const got = await Promise.all(keys.map((k) => getText(fetchImpl, FILES[k]).catch((e) => { if (k === "cadd" || k === "add") return { text: "", lm: null, soft: true }; throw e; })));
    const files = {}; keys.forEach((k, i) => { files[k] = parseCsv(got[i].text); });
    if (files.sdn.length < 1000) throw new Error("sdn_list_too_short_" + files.sdn.length);
    const index = buildIndex(files);
    const lm = got[0].lm ? new Date(got[0].lm).toISOString() : null;
    CACHE = { at: now, index, lastModified: lm, counts: { sdn: index.filter((e) => e.list === "SDN").length, consolidated: index.filter((e) => e.list !== "SDN").length, names: index.reduce((a, e) => a + e.names.length, 0) } };
    return { ...CACHE, cache: "refreshed" };
  } catch (e) {
    if (CACHE && now - CACHE.at < STALE_MAX_MS) return { ...CACHE, cache: "stale", staleReason: String(e.message || e).slice(0, 80) };
    throw e;
  }
}

const TYPES = ["individual", "entity", "vessel", "aircraft", "any"];
export const sanctionsScreenTool = {
  slug: "sanctions-screen",
  path: "/api/x402/sanctions-screen",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno Sanctions Name Screen (OFAC)",
  tags: ["sanctions", "ofac", "sdn", "aml", "kyc", "kyb", "compliance", "screening"],
  description:
    "Screen a person, company, vessel or aircraft name against the U.S. Treasury OFAC SDN and Consolidated (non-SDN) lists before onboarding, paying or shipping. Fuzzy, order-insensitive matching over primary names and aliases, with optional type, country and birth-year filters. Lists pulled live from OFAC, cached 6 h; names are not stored. Returns potential_match or no_match plus scored hits. EU/UN/UK lists not included. $0.005 USDC on Base. Not charged if OFAC is unreachable.",
  params: {
    name: { description: "Name to screen, e.g. 'Viktor Bout' or 'Banco Nacional de Cuba' (2-120 chars)", example: "Viktor Bout" },
    type: { description: "Optional: individual, entity, vessel, aircraft or any (default any)", enum: TYPES, example: "individual" },
    country: { description: "Optional country name to rank hits, e.g. Russia", example: "Russia" },
    birth_year: { description: "Optional birth year for individuals, e.g. 1967", pattern: "^(19|20)\\d{2}$", example: "1967" },
    min_score: { description: "Optional minimum score 0.80-0.99 for returned hits (default 0.88)", pattern: "^0\\.(8|9)\\d{0,2}$", example: "0.88" },
  },
  required: ["name"],
  exampleQuery: { name: "Viktor Bout", type: "individual" },
  outputSchema: {
    type: "object",
    properties: {
      query: { type: "object" }, verdict: { type: "string", enum: ["potential_match", "no_match", "inconclusive"] }, top_score: { type: "number" },
      hits: { type: "array", items: { type: "object" } }, lists: { type: "object" }, checked_at: { type: "string" }, "hits_total": { "type": "number" }, "note": { "type": "string" } },
    required: ["query", "verdict", "top_score", "hits", "lists", "checked_at"],
  },
  outputExample: {
    query: { name: "Viktor Bout", type: "individual", min_score: 0.88 }, verdict: "potential_match", top_score: 0.93,
    hits: [{ list: "OFAC SDN", uid: 8279, name: "BOUT, Viktor Anatolijevitch", matched_name: "BOUT, Viktor Anatolijevitch", matched_name_kind: "primary", type: "individual", programs: ["DRCONGO"], countries: [], birth_years: [1967, 1970], score: 0.93, notes: [] }],
    hits_total: 1, lists: { source: "U.S. Treasury OFAC Sanctions List Service (SDN + Consolidated)", last_modified: "2026-12-02T14:33:12.000Z", sdn_entries: 18000, consolidated_entries: 400, cache: "fresh" },
    checked_at: "2026-12-05T08:00:00.000Z", note: "A fuzzy name match is a lead for human review, not a determination. Confirm with date of birth, address and ID before acting. EU, UN and UK lists are not included.",
  },
  validate(q) {
    if (!q || q.name === undefined || q.name === null || String(q.name).trim() === "") {
      return { ok: false, error: "missing_name", hint: "name=2-120 characters, e.g. name=Viktor%20Bout" };
    }
    const name = String(q.name || "").replace(/\s+/g, " ").trim();
    if (name.length < 2 || name.length > 120) return { ok: false, error: "invalid_name", hint: "name=2-120 characters, e.g. name=Viktor%20Bout" };
    if ([...name].filter((ch) => /\p{L}|\p{N}/u.test(ch)).length < 2) return { ok: false, error: "invalid_name", hint: "name needs at least 2 letters or digits" };
    const type = q.type ? String(q.type).toLowerCase() : "any";
    if (!TYPES.includes(type)) return { ok: false, error: "invalid_type", hint: "type=individual|entity|vessel|aircraft|any" };
    let birthYear = null;
    if (q.birth_year !== undefined && q.birth_year !== "") { birthYear = Number(q.birth_year); if (!/^(19|20)\d{2}$/.test(String(q.birth_year))) return { ok: false, error: "invalid_birth_year", hint: "birth_year=4-digit year, e.g. 1967" }; }
    let minScore = 0.88;
    if (q.min_score !== undefined && q.min_score !== "") { minScore = Number(q.min_score); if (!(minScore >= 0.8 && minScore <= 0.99)) return { ok: false, error: "invalid_min_score", hint: "min_score between 0.80 and 0.99" }; }
    const country = q.country ? String(q.country).trim().slice(0, 60) : null;
    return { ok: true, value: { name, type, country, birthYear, minScore } };
  },
  async run(v, { fetch: fetchImpl } = {}) {
    if (!v || typeof v !== "object" || typeof v.minScore !== "number") {
      const c = this.validate(v && typeof v === "object" ? v : {});
      if (!c.ok) return { ok: false, status: 400, error: c.error, hint: c.hint, note: "no payment was taken" };
      v = c.value;
    }
    const { name, type, country, birthYear, minScore } = v;
    let L;
    try { L = await loadLists(fetchImpl); } catch (e) {
      return { ok: false, status: 502, error: "ofac_unreachable", note: "The OFAC list service did not answer, so no payment was taken. Retry later.", details: String(e.message || e).slice(0, 100) };
    }
    const hits = screenName(L.index, { name, type: type === "any" ? null : type, country, dobYear: birthYear, minScore });
    const top = hits.length ? hits[0].score : 0;
    const POTENTIAL = 0.92;
    const profile = scriptProfile(name);
    const unsupported = profile.unsupported.length > 0;
    let verdict = top >= POTENTIAL ? "potential_match" : "no_match";
    let warning = null;
    if (unsupported && verdict !== "potential_match") {
      verdict = "inconclusive";
      warning = "This name uses a script that cannot be transliterated or matched reliably (supported: Latin, Cyrillic, Greek). Do not treat this as a clean no_match.";
    }
    return {
      ok: true,
      result: {
        query: { name, type, ...(country ? { country } : {}), ...(birthYear ? { birth_year: birthYear } : {}), min_score: minScore },
        verdict,
        top_score: top,
        hits: hits.slice(0, 10),
        hits_total: hits.length,
        lists: { source: "U.S. Treasury OFAC Sanctions List Service (SDN + Consolidated)", last_modified: L.lastModified, sdn_entries: L.counts.sdn, consolidated_entries: L.counts.consolidated, names_screened: L.counts.names, cache: L.cache, ...(L.staleReason ? { stale_reason: L.staleReason } : {}) },
        checked_at: new Date().toISOString(),
        ...(warning ? { warning } : {}),
        note: "A fuzzy name match is a lead for human review, not a determination. Confirm with date of birth, address and ID before acting. potential_match means a hit scored 0.92 or more; hits between min_score and 0.92 are shown for review. EU, UN and UK lists are not included.",
      },
    };
  },
};
