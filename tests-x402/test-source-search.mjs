import "./fixtures/legacy-settlement-proof.mjs";
// Tests for source-search: usefulness rule, charge decision, paid flow (mocked facilitator), live upstream corpus.
// Run: node tests-x402/test-source-search.mjs   (live=1 adds real Wikipedia/Crossref/OpenAlex calls)
import handler from "../api/x402/[tool].mjs";
import { contentTerms, usefulness, isGarbageTitle, dedupe, decideCharge, validateQuery, mapCrossref, mapWikipedia, mapOpenAlex, runSearch } from "../api/_lib/x402tools/source-search.mjs";
import { createSIWxPayload, encodeSIWxHeader } from "@x402/extensions/sign-in-with-x";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
const PAYTO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
const LIVE = process.env.live === "1";
const realFetch = globalThis.fetch;
let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? passes++ : fails++; };
function mkRes() { return { code: 0, h: {}, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, end() { return this; }, setHeader(k, v) { this.h[k.toLowerCase()] = v; } }; }
const sig = Buffer.from(JSON.stringify({ x402Version: 2, payload: { signature: "0x" }, accepted: {} })).toString("base64");
function fakeDb({ down = false, globalCap = 1000 } = {}) {
  const rows = []; let id = 0;
  const today = () => new Date().toISOString().slice(0, 10);
  return {
    rows,
    async handle(fn, a) {
      if (down) throw new Error("ECONNREFUSED");
      if (a.p_key !== "test-db-key") return { ok: false, reason: "forbidden" };
      if (fn === "sos_claim_free") {
        if (rows.some((r) => r.nonce === a.p_nonce_hash)) return { ok: false, reason: "nonce_reused" };
        const w = rows.filter((r) => r.day === today() && r.wallet === a.p_wallet_hash).length;
        if (w >= 20) return { ok: false, reason: "wallet_quota", wallet_used: w };
        const g = rows.filter((r) => r.day === today()).length;
        if (g >= globalCap) return { ok: false, reason: "global_cap" };
        rows.push({ id: ++id, day: today(), wallet: a.p_wallet_hash, nonce: a.p_nonce_hash });
        return { ok: true, id, wallet_used: w + 1, global_used: g + 1 };
      }
      if (fn === "sos_release_free") { const r = rows.find((x) => x.id === a.p_id); if (r) { r.day = "1970-01-01"; r.wallet = "released"; } return { ok: !!r }; }
      if (fn === "sos_log_event") return { ok: true };
    },
  };
}
import crypto from "node:crypto";
const { privateKey: cdpTestKey } = crypto.generateKeyPairSync("ed25519");
const cdpTestJwk = cdpTestKey.export({ format: "jwk" });
const CDP_TEST_ENV = {
  X402_BASE_FACILITATOR: "cdp",
  CDP_API_KEY_ID: "test-cdp-key",
  CDP_API_KEY_SECRET: Buffer.concat([Buffer.from(cdpTestJwk.d, "base64url"), Buffer.from(cdpTestJwk.x, "base64url")]).toString("base64"),
};
async function call(query, { upstream, settle = { success: true, transaction: "0xtx", network: "eip155:8453" }, headers = { "payment-signature": sig }, db, env = { SIPI_X402_PAY_TO_WALLET: PAYTO } } = {}) {
  const calls = [];
  const f = async (url, init = {}) => {
    const u = String(url);
    if (u.includes("facilitator") || u.includes("/platform/v2/x402/")) { const ep = u.split("/").pop(); calls.push(ep); return new Response(JSON.stringify(ep === "verify" ? { isValid: true, payer: "0xabc" } : settle)); }
    if (u.includes("/rest/v1/rpc/")) { const fn = u.split("/").pop(); calls.push(fn); if (!db) return new Response("{}"); return new Response(JSON.stringify(await db.handle(fn, JSON.parse(init.body || "{}")))); }
    const host = new URL(u).hostname; if (host.includes("sipiteno") || host.includes("supabase")) return new Response("{}");
    calls.push("upstream:" + new URL(u).hostname);
    return upstream(u, init);
  };
  const res = mkRes();
  await handler({ method: "GET", headers, query: { tool: "source-search", ...query } }, res, { fetch: f, env: { ...CDP_TEST_ENV, ...env }, now: Date.parse("2027-01-01T16:00:00Z") });
  return { res, calls, db };
}
const J = (o) => new Response(JSON.stringify(o), { headers: { "content-type": "application/json" } });
const wiki = (titles) => J({ query: { search: titles.map((t) => ({ title: t, snippet: t + " <span>article</span>", timestamp: "2025-01-01T00:00:00Z" })) } });
const cr = (titles) => J({ message: { items: titles.map((t, i) => ({ DOI: "10.1/x" + i, title: [t], issued: { "date-parts": [[2021]] }, "container-title": ["J"], type: "journal-article", "is-referenced-by-count": 3 })) } });
const oa = (titles) => J({ results: titles.map((t, i) => ({ id: "https://openalex.org/W" + i, doi: "https://doi.org/10.1/x" + i, display_name: t, publication_year: 2021, cited_by_count: 2 })) });

// unit
ok(JSON.stringify(contentTerms("What is the solid-state battery?")) === JSON.stringify(["solid", "state", "battery"]), "contentTerms drops stop words, splits hyphens");
ok(usefulness({ title: "Solid state battery review", url: "https://x.org" }, ["solid", "state", "battery"]).useful, "useful when terms present");
ok(!usefulness({ title: "Cooking pasta", url: "https://x.org" }, ["solid", "state", "battery"]).useful, "not useful when terms absent");
ok(!usefulness({ title: "Solid state battery", url: "http://x.org" }, ["solid"]).useful, "not useful without https url");
ok(!usefulness({ title: "ERROR abcxxyyzz123 cache", url: "https://x.org" }, ["zzzzqqq", "xxyyzz"]).useful, "substring inside junk token does not count");
ok(usefulness({ title: "Solid-state batteries: a review", url: "https://x.org" }, ["solid", "state", "battery"]).useful, "plural batteries matches battery");
ok(!usefulness({ title: "History of Rome", url: "https://x.org" }, ["kyiv", "history"]).useful, "2-term query needs both terms");
ok(dedupe([{ title: "A b", doi: "10.1/A" }, { title: "a B", doi: null }, { title: "Other", doi: "10.1/a" }]).length === 1, "dedupe by DOI and normalised title");
ok(validateQuery({ q: "the of and" }).error === "query_has_no_content_terms", "stop-word-only query -> 400 (free)");
ok(validateQuery({ q: "battery", min_useful: "6", limit: "5" }).error === "invalid_min_useful", "min_useful > limit rejected");
ok(validateQuery({ q: "battery", sources: "google" }).error === "invalid_sources", "unknown source rejected");
ok(mapCrossref({ message: { items: [{ DOI: "10.1/X", title: ["T"], abstract: "<jats:p>secret</jats:p>" }] } })[0].abstract === undefined, "Crossref abstract never returned (publisher copyright)");
ok(mapOpenAlex({ results: [{ display_name: "T", authorships: [{ author: { display_name: "Jane Doe" } }] }] })[0].authorships === undefined, "no author names returned (no personal data)");
ok(mapWikipedia({ query: { search: [{ title: "Kyiv", snippet: "x" }] } }, "uk")[0].license === "CC BY-SA 4.0", "Wikipedia result carries CC BY-SA attribution");
ok(decideCharge([{ title: "Battery", url: "https://a" }], ["battery"], { limit: 5, min_useful: 2 }).charge === false, "1 useful < min_useful 2 -> no charge");
ok(isGarbageTitle("ERROR: failed to build: failed to solve: failed to compute cache key"), "ERROR/failed-to-build title is garbage");
ok(!usefulness({ title: "Modified Atmosphere (MA) Refrigerated Storage of Bananas", url: "https://x.org" }, ["flapdoodle", "theorem", "refrigerated", "bananas"]).useful, "invented long term flapdoodle missing -> not useful");
ok(!usefulness({ title: "Aza-Cibalackrot: Turning on Singlet Fission Through Crystal Engineering", url: "https://x.org" }, ["inventedium", "crystal", "fission", "toaster"]).useful, "inventedium + toaster missing -> not useful");
ok(!usefulness({ title: "Photosynthesis and Our Planet", url: "https://x.org" }, ["unicorn", "photosynthesis", "planet", "zorblax"]).useful, "unicorn and zorblax missing -> not useful");
ok(usefulness({ title: "Solid-state battery electrolytes", url: "https://x.org" }, ["solid", "state", "battery", "electrolyte"]).useful, "all long real terms present still useful");
ok(usefulness({ title: "Black hole information paradox", url: "https://x.org" }, ["black", "hole", "information", "paradox"]).useful, "real 4-term query still useful");

ok(!isGarbageTitle("Solid-state battery electrolytes"), "normal title is not garbage");
ok(!usefulness({ title: "ERROR: failed to build cache key", url: "https://x.org", snippet: "zzzzqqq xxyyzz" }, ["zzzzqqq", "xxyyzz"]).useful, "garbage title is not useful even if tokens match");


// paid flow, mocked upstreams
let r = await call({ q: "solid state battery" }, { upstream: (u) => (u.includes("wikipedia") ? wiki(["Solid-state battery"]) : u.includes("crossref") ? cr(["Solid state battery electrolytes"]) : oa(["Solid state battery anodes"])) });
ok(r.res.code === 200 && r.calls[0] === "verify" && r.calls[r.calls.length - 1] === "settle" && r.res.body.x402.paid === true && r.res.body.useful_count === 2, "CHARGED path (same DOI from Crossref+OpenAlex deduped to 1): useful results -> verify > upstreams > settle, 200 (" + r.calls.join(">") + ")");
r = await call({ q: "solid state battery" }, { upstream: (u) => (u.includes("wikipedia") ? wiki(["Pasta"]) : u.includes("crossref") ? cr(["Opera history"]) : oa([])) });
ok(r.res.code === 404 && !r.calls.includes("settle") && r.res.body.charged === false && r.res.body.error === "no_useful_results", "NOT CHARGED: only irrelevant results -> 404, settle never called");
r = await call({ q: "solid state battery" }, { upstream: () => J({}) });
ok(r.res.code === 404 && !r.calls.includes("settle") && r.res.body.charged === false, "NOT CHARGED: empty results -> 404, no settle");
r = await call({ q: "solid state battery" }, { upstream: () => { throw new Error("down"); } });
ok(r.res.code === 503 && !r.calls.includes("settle") && r.res.body.charged === false, "NOT CHARGED: all sources down -> 503, no settle");
r = await call({ q: "solid state battery", min_useful: "3" }, { upstream: (u) => (u.includes("wikipedia") ? wiki(["Solid-state battery"]) : J({})) });
ok(r.res.code === 404 && !r.calls.includes("settle") && r.res.body.useful_count === 1, "NOT CHARGED: 1 useful < min_useful 3 -> 404");
r = await call({ q: "solid state battery" }, { upstream: (u) => (u.includes("wikipedia") ? wiki(["Solid-state battery"]) : (() => { throw new Error("down"); })()) });
ok(r.res.code === 200 && r.calls.includes("settle") && r.res.body.sources_failed.length === 2, "partial outage but useful result -> charged, failures reported");
r = await call({ q: "solid state battery" }, { headers: {}, upstream: () => { throw new Error("must not run"); } });
ok(r.res.code === 402 && r.res.body.accepts[0].amount === "5000" && r.res.body.accepts[0].payTo === PAYTO && !r.calls.some((c) => c.startsWith("upstream")), "no payment -> 402 challenge $0.005 to our payTo, search not run");
r = await call({ q: "ab" }, { upstream: () => { throw new Error("no"); } });
ok(r.res.code === 400 && !r.calls.includes("verify"), "invalid query -> 400 before verify");
r = await call({ q: "solid state battery" }, { settle: { success: false, errorReason: "x" }, upstream: (u) => wiki(["Solid-state battery"]) });
ok(r.res.code === 503 && r.res.body.charged === "unknown", "unrecognized settle failure -> 503 charged unknown, result withheld");


// SIWX free tier (mocked DB + upstreams)
const FREE_ENV = { SIPI_X402_PAY_TO_WALLET: PAYTO, SOS_SUPABASE_URL: "https://db.example", SOS_SUPABASE_KEY: "pub", SOS_DB_KEY: "test-db-key" };
const acct = privateKeyToAccount(generatePrivateKey());
async function siwxHeader(account = acct, mutate) {
  const c = await call({ q: "solid state battery" }, { headers: {}, upstream: () => { throw new Error("no"); }, env: FREE_ENV });
  const d = c.res.body.extensions["sign-in-with-x"];
  const ext = { ...d.info, chainId: d.supportedChains[0].chainId, type: d.supportedChains[0].type };
  if (mutate) mutate(ext);
  const p = await createSIWxPayload(ext, account, "https://sipiteno.com/api/x402/source-search");
  return encodeSIWxHeader(p);
}
const usefulUp = (u) => (u.includes("wikipedia") ? wiki(["Solid-state battery"]) : u.includes("crossref") ? cr(["Solid state battery electrolytes"]) : oa([]));
const junkUp = (u) => (u.includes("wikipedia") ? wiki(["Pasta"]) : u.includes("crossref") ? cr(["Opera history"]) : oa([]));
r = await call({ q: "solid state battery" }, { headers: {}, upstream: () => { throw new Error("must not run"); }, env: FREE_ENV });
ok(r.res.code === 402 && r.res.body.extensions["sign-in-with-x"] && r.res.body.free_tier.per_wallet_per_day === 20 && r.res.body.free_tier.global_per_day === 1000, "402 advertises SIWX + free tier 20/1000");
const fdb = fakeDb();
r = await call({ q: "solid state battery" }, { headers: { "sign-in-with-x": await siwxHeader() }, upstream: usefulUp, db: fdb, env: FREE_ENV });
ok(r.res.code === 200 && r.res.body.x402.free === true && r.res.body.x402.paid === false && r.res.body.x402.free_calls_left_today === 19 && !r.calls.includes("verify") && !r.calls.includes("settle") && r.calls.includes("sos_claim_free"), "valid SIWX + useful results -> 200 free, no facilitator, 19 left");
r = await call({ q: "solid state battery" }, { headers: { "sign-in-with-x": await siwxHeader() }, upstream: junkUp, db: fdb, env: FREE_ENV });
ok(r.res.code === 404 && r.res.body.charged === false && r.res.body.free_call_used === false && r.calls.includes("sos_release_free") && fdb.rows.filter((x) => x.day !== "1970-01-01").length === 1, "SIWX + no useful results -> 404, free slot released");
const h1 = await siwxHeader();
r = await call({ q: "solid state battery" }, { headers: { "sign-in-with-x": h1 }, upstream: usefulUp, db: fdb, env: FREE_ENV });
ok(r.res.code === 200, "second free useful call ok");
r = await call({ q: "solid state battery" }, { headers: { "sign-in-with-x": h1 }, upstream: usefulUp, db: fdb, env: FREE_ENV });
ok(r.res.code === 402 && r.res.body.error === "siwx_nonce_reused", "replayed SIWX nonce -> 402");
r = await call({ q: "solid state battery" }, { headers: { "sign-in-with-x": await siwxHeader() }, upstream: usefulUp, db: fakeDb({ down: true }), env: FREE_ENV });
ok(r.res.code === 402 && r.res.body.error === "free_tier_unavailable", "counter DB down -> fail closed 402");
r = await call({ q: "solid state battery" }, { headers: { "sign-in-with-x": await siwxHeader() }, upstream: usefulUp, env: { SIPI_X402_PAY_TO_WALLET: PAYTO } });
ok(r.res.code === 402 && r.res.body.error === "free_tier_not_configured", "free tier not configured -> 402");

if (LIVE) {
  const corpus = [
    ["solid state battery electrolyte", true], ["CRISPR off-target effects", true], ["Byzantine fault tolerance consensus", true],
    ["transformer attention mechanism", true], ["Kyiv history", true], ["photosynthesis efficiency C4 plants", true],
    ["microplastics drinking water", true], ["EU VAT one stop shop", true], ["x402 payment protocol", null],
    ["qzxv plorbt wranglefex", false], ["zzzzqqq xxyyzz", false], ["vbnmqwerty asdfghjklz", false],
  ];
  const log = [];
  for (const [q, expect] of corpus) {
    const t = Date.now();
    const out = await runSearch(validateQuery({ q }).value, { fetch: realFetch, env: process.env });
    const charged = Boolean(out.ok);
    const body = out.ok ? out.result : out.body || {};
    log.push({ q, charged, useful: body.useful_count || 0, per_source: body.results_per_source, failed: (body.sources_failed || []).map((f) => f.source + ":" + f.error), ms: Date.now() - t, top: out.ok ? out.result.results[0].title.slice(0, 70) : null });
    if (expect !== null) ok(charged === expect, `live "${q}": charged=${charged} (useful ${body.useful_count || 0})`);
    await new Promise((s) => setTimeout(s, 1200));
  }
  console.log(JSON.stringify(log, null, 1));
}
console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
