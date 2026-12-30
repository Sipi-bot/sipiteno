// tests-x402/test-seller-score-wall.mjs — offline checks for the seller-score live wall check
// (PAYMENT-REQUIRED header / WWW-Authenticate / challenge body now count in the score)
import { sellerScoreTool } from "../api/_lib/x402tools/x402-seller-score.mjs";

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

const blobFor = (accepts) => Buffer.from(JSON.stringify({ x402Version: 1, accepts })).toString("base64");

function makeRes(status, headers, body, contentType = "text/plain") {
  return {
    status,
    ok: status < 400,
    headers: { get: (n) => headers[n.toLowerCase()] ?? null },
    text: async () => body,
    json: async () => JSON.parse(body),
  };
}

const CATALOG_JSON = (rows, count = rows.length) => JSON.stringify({ count, results: rows });
const listing = (url) => ({ endpoint_url: url, status: "listed", category: "utilities", price_amount: "0.005" });

// mock fetch: catalog first, then per-URL probe responses
function mockFetch(responses) {
  return async (url) => {
    if (String(url).startsWith("https://nohumans.directory/")) {
      return makeRes(200, { "content-type": "application/json" }, CATALOG_JSON(Object.entries(responses).map(([u]) => listing(u))));
    }
    return responses[url] || makeRes(404, {}, "not found");
  };
}

// 1. header-only seller: PAYMENT-REQUIRED blob wall counts in score
const hdrWall = mockFetch({
  "https://headerwall.example/api/paid": makeRes(402, {
    "payment-required": blobFor([{ scheme: "exact", network: "base", amount: "50000", payTo: "0x" + "c".repeat(40) }]),
  }, "text/plain"),
});
const r1 = await sellerScoreTool.run({ domain: "headerwall.example" }, { fetch: hdrWall });
ok("header seller ok", r1.ok === true);
ok("wall_check present", r1.result.wall_check && r1.result.wall_check.walls_found === 1);
ok("via header counted", r1.result.wall_check.via_header === 1);
ok("verdict mentions header", r1.result.verdict.includes("payment_required_header"));
ok("scheme/network surfaced", r1.result.wall_check.schemes.includes("exact") && r1.result.wall_check.networks.includes("base"));

// 2. WWW-Authenticate-only seller counts
const waWall = mockFetch({
  "https://wawall.example/api/paid": makeRes(402, {
    "www-authenticate": 'x402 scheme="exact", network="base", amount="2500", payTo="0x' + "d".repeat(40) + '"',
  }, "text/plain"),
});
const r2 = await sellerScoreTool.run({ domain: "wawall.example" }, { fetch: waWall });
ok("www-auth wall found", r2.result.wall_check.walls_found === 1 && r2.result.wall_check.via_www_authenticate === 1);
ok("payto from www-auth", r2.result.wall_check.probes[0].wall.payto === "0x" + "d".repeat(40));

// 3. challenge body wall counts
const bodyWall = mockFetch({
  "https://bodywall.example/api/paid": makeRes(402, { "content-type": "application/json" }, JSON.stringify({
    x402Version: 2,
    accepts: [{ scheme: "exact", network: "eip155:8453", amount: "50000", payTo: "0x" + "e".repeat(40) }],
  })),
});
const r3 = await sellerScoreTool.run({ domain: "bodywall.example" }, { fetch: bodyWall });
ok("body wall found", r3.result.wall_check.walls_found === 1 && r3.result.wall_check.via_challenge_body === 1);

// 4. no wall: honest verdict, no invented terms
const noWall = mockFetch({
  "https://dead.example/api/paid": makeRes(404, {}, "nope"),
});
const r4 = await sellerScoreTool.run({ domain: "dead.example" }, { fetch: noWall });
ok("no wall verdict honest", r4.result.wall_check.walls_found === 0 && r4.result.verdict.includes("did not answer with a parsable x402 challenge"));

// 5. absent from catalog: no probe, wall_check stays null
const empty = mockFetch({});
const r5 = await sellerScoreTool.run({ domain: "unknown.example" }, { fetch: empty });
ok("absent -> wall_check null", r5.ok === true && r5.result.wall_check === null);
ok("absent verdict", r5.result.verdict.startsWith("absent:"));

// 6. probe error swallowed, score still resolves
const boom = async (url) => { if (String(url).startsWith("https://nohumans.")) return makeRes(200, { "content-type": "application/json" }, CATALOG_JSON([listing("https://boom.example/api")])); throw new Error("conn reset"); };
const r6 = await sellerScoreTool.run({ domain: "boom.example" }, { fetch: boom });
ok("probe error swallowed", r6.ok === true && r6.result.wall_check && r6.result.wall_check.walls_found === 0);

// 7. probe cap at 2 endpoints
const many = mockFetch({
  "https://one.many.example/1": makeRes(402, { "payment-required": blobFor([{ scheme: "exact", network: "base", amount: "1", payTo: "0x" + "1".repeat(40) }]) }),
  "https://two.many.example/2": makeRes(402, { "payment-required": blobFor([{ scheme: "exact", network: "base", amount: "1", payTo: "0x" + "2".repeat(40) }]) }),
  "https://three.many.example/3": makeRes(402, { "payment-required": blobFor([{ scheme: "exact", network: "base", amount: "1", payTo: "0x" + "3".repeat(40) }]) }),
});
const r7 = await sellerScoreTool.run({ domain: "many.example" }, { fetch: many });
ok("probe cap 2", r7.result.wall_check.probed === 2);

// 8. tool shape unchanged where it matters
ok("price unchanged $0.005", sellerScoreTool.priceAtomic === 5000);
ok("description <= 500", sellerScoreTool.description.length <= 500);
ok("description mentions PAYMENT-REQUIRED", sellerScoreTool.description.includes("PAYMENT-REQUIRED"));
ok("no other-wallet hardcode in description", !sellerScoreTool.description.includes("0xe30f"));


// url= alias (30 Dec 2026, bug reported by repeat buyer Agorean: listing says url=, tool wanted domain=)
ok("url alias accepted", sellerScoreTool.validate({ url: "seller.com" }).ok === true);
ok("url alias full https URL normalizes", sellerScoreTool.validate({ url: "https://seller.com/api/x402/t" }).ok === true && sellerScoreTool.validate({ url: "https://seller.com/api/x402/t" }).value.domain === "seller.com");
ok("domain still primary", sellerScoreTool.validate({ domain: "seller.com" }).value.domain === "seller.com");
ok("domain wins over url when both set", sellerScoreTool.validate({ domain: "a.com", url: "b.com" }).value.domain === "a.com");
ok("paramAliases maps url to domain for preview/paid wrappers", sellerScoreTool.paramAliases && sellerScoreTool.paramAliases.url === "domain");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
