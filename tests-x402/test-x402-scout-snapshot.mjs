// Unit tests for x402-scout-snapshot (validate + run against mocked catalogs).
import { scoutSnapshotTool, __resetScoutCache } from "../api/_lib/x402tools/x402-scout-snapshot.mjs";

const ok = (c, m) => { if (!c) { console.error("FAIL " + m); process.exitCode = 1; } else console.log("PASS " + m); };
const t = scoutSnapshotTool;

const dirPage = { entries: [
  { endpoint: "https://a.com/x1", name: "A one", provider_name: "a.com", price_usdc: 0.002, category: "data" },
  { endpoint: "https://b.com/y1", name: "B one", provider_name: "b.com", price_usdc: 0.01, category: "finance" },
] };
const pbbPage = { listings: [
  { endpoint_url: "https://a.com/p1", name: "A p", provider_name: { name: "a.com" }, price_usdc: 0.004, category: "data.crypto" },
] };
const up = (u) => u.includes("402directory")
  ? new Response(JSON.stringify(dirPage))
  : new Response(JSON.stringify(pbbPage));

ok(t.validate({}).ok && t.validate({}).value.domain === null, "validate: no domain -> ok, domain null");
ok(t.validate({ domain: "a.com" }).value.domain === "a.com", "validate: domain normalized");
ok(!t.validate({ domain: "not a domain" }).ok, "validate: bad domain -> 400");
ok(t.validate({ domain: "https://a.com/path" }).value.domain === "a.com", "validate: strips scheme+path");

const r = await t.run({ domain: "a.com" }, { fetch: up });
ok(r.ok === true, "run: ok on mocked catalogs");
ok(r.market.total_listings === 3 && r.market.directory_listings === 2 && r.market.paidbybots_listings === 1, "run: totals aggregate both catalogs");
ok(r.market.distinct_sellers === 2, "run: distinct sellers");
ok(r.market.top_sellers[0].seller === "a.com", "run: top seller by count");
ok(r.domain_footprint && r.domain_footprint.total === 2 && r.domain_footprint.directory === 1 && r.domain_footprint.paidbybots === 1, "run: footprint counts across catalogs");
ok(/new/.test(r.domain_footprint.verdict), "run: verdict for small seller (2 listings -> new)");
// established case: a.com reaches 5+ listings total
const dirBig = { entries: [
  ...Array.from({ length: 19 }, (_, i) => ({ endpoint: `https://a.com/x${i}`, provider_name: "a.com", price_usdc: 0.002, category: "data" })),
  { endpoint: "https://b.com/y1", provider_name: "b.com", price_usdc: 0.01, category: "finance" },
] };
__resetScoutCache();
const rBig = await t.run({ domain: "a.com" }, { fetch: (u) => u.includes("402directory") ? new Response(JSON.stringify(dirBig)) : new Response(JSON.stringify(pbbPage)) });
ok(rBig.domain_footprint.total === 20 && /established/.test(rBig.domain_footprint.verdict), "run: verdict for multi-listing seller");
const rNone = await t.run({ domain: "zzz.io" }, { fetch: up });
ok(rNone.domain_footprint.total === 0 && /absent/.test(rNone.domain_footprint.verdict), "run: absent verdict");
const rNoDom = await t.run({}, { fetch: up });
ok(rNoDom.domain_footprint === null, "run: no domain -> null footprint");

const down = () => { throw new Error("ECONNREFUSED"); };
__resetScoutCache();
const rd = await t.run({}, { fetch: down });
ok(rd.ok === false && rd.status === 502 && /no payment was taken/.test(rd.note), "run: catalogs down -> structured 502, never throws");

__resetScoutCache();
const partial = (u) => u.includes("402directory") ? new Response("nope", { status: 503 }) : new Response(JSON.stringify(pbbPage));
const rp = await t.run({}, { fetch: partial });
ok(rp.ok === true && rp.sources_partial.includes("402directory") && rp.market.paidbybots_listings === 1, "run: partial sources still return ok with sources_partial");

ok(JSON.stringify(t.outputExample).length > 10 && t.description.length <= 500, "contract: description <= 500 chars");
