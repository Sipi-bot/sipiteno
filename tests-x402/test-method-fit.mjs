// tests-x402/test-method-fit.mjs — offline checks for x402-method-fit
import { methodFit, methodFitTool } from "../api/_lib/x402tools/x402-method-fit.mjs";

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };
const NOW = Date.parse("2026-12-29T21:00:00.000Z");

// tool shape
ok("slug", methodFitTool.slug === "x402-method-fit");
ok("path", methodFitTool.path === "/api/x402/x402-method-fit");
ok("priceAtomic 0.05", methodFitTool.priceAtomic === 50000);
ok("description <= 500", methodFitTool.description.length <= 500);
ok("description has slug + price", methodFitTool.description.includes("x402-method-fit") && methodFitTool.description.includes("$0.05"));
ok("method GET", (methodFitTool.method || "GET") === "GET");
ok("exampleQuery strings", Object.values(methodFitTool.exampleQuery).every((x) => typeof x === "string"));
ok("no formal-verification claim", !methodFitTool.description.toLowerCase().includes("formal verification"));
ok("payTo never hardcodes a different wallet", !methodFitTool.description.includes("0xe30f"));

// validate
ok("missing url", methodFitTool.validate({}).ok === false);
ok("http not https", methodFitTool.validate({ url: "http://example.com/api" }).ok === false);
ok("https ok", methodFitTool.validate({ url: "https://example.com/api/paid" }).ok === true);

// 1. POST-only wall: 405 on GET -> method_blocked (the core finding class)
const v405 = methodFit({ url: "https://example.com/api/paid" }, { status: 405, source: null, req: null }, NOW);
ok("405 blocked", v405.verdict === "method_blocked" && v405.confidence === "high");
ok("405 get_status", v405.get_status === 405);
ok("405 headline", v405.headline.includes("POST-only wall"));
ok("405 action mentions GET challenge", v405.actions[0].includes("challenge on GET"));

// 2. 501 also blocked
const v501 = methodFit({ url: "https://example.com/api/paid" }, { status: 501, source: null, req: null }, NOW);
ok("501 blocked", v501.verdict === "method_blocked");

// 3. 200 without monetization -> no_wall
const v200 = methodFit({ url: "https://example.com/api/paid" }, { status: 200, source: null, req: null }, NOW);
ok("200 no_wall", v200.verdict === "no_wall");
ok("200 action", v200.actions[0].includes("monetize"));

// 4. unreachable -> unverifiable
const vnull = methodFit({ url: "https://example.com/api/paid" }, null, NOW);
ok("null unverifiable", vnull.verdict === "unverifiable" && vnull.confidence === "low");

// 5. 402 with complete challenge -> method_fit high
const goodReq = { scheme: "exact", network: "eip155:8453", amount: "50000", payTo: "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2" };
const vfit = methodFit({ url: "https://example.com/api/paid" }, { status: 402, source: "challenge_body", req: goodReq, acceptsCount: 1, x402Version: 2 }, NOW);
ok("fit verdict", vfit.verdict === "method_fit" && vfit.confidence === "high");
ok("wall criterion verified", vfit.criteria.some((c) => c.criterion === "wall_visible_to_get_buyers" && c.status === "verified"));
ok("terms complete", vfit.criteria.some((c) => c.criterion === "quoted_terms_complete" && c.status === "verified"));
ok("no actions", vfit.actions.length === 0);
ok("challenge_source", vfit.challenge_source === "challenge_body");

// 6. 402 unparsable -> method_partial
const vpartial = methodFit({ url: "https://example.com/api/paid" }, { status: 402, source: null, req: null }, NOW);
ok("402 partial", vpartial.verdict === "method_partial" && vpartial.confidence === "medium");
ok("partial action mentions challenge", vpartial.actions[0].includes("standard x402 challenge"));

// 7. 402 challenge missing payTo -> fit medium with fix action
const noPayTo = { scheme: "exact", network: "base", amount: "50000" };
const vnopto = methodFit({ url: "https://example.com/api/paid" }, { status: 402, source: "payment_required_header", req: noPayTo, acceptsCount: 1, x402Version: 1 }, NOW);
ok("missing payTo -> medium fit", vnopto.verdict === "method_fit" && vnopto.confidence === "medium");
ok("payTo fix action", vnopto.actions[0].includes("payTo"));

// 8. malformed payTo (non-EVM) -> partial terms
const badPayTo = { scheme: "exact", network: "base", amount: "50000", payTo: "not-an-address" };
const vbad = methodFit({ url: "https://example.com/api/paid" }, { status: 402, source: "challenge_body", req: badPayTo, acceptsCount: 1 }, NOW);
ok("bad payTo -> terms partial", vbad.criteria.some((c) => c.criterion === "quoted_terms_complete" && c.status === "partial"));

// 9. meta fields always present
ok("meta on blocked", Boolean(v405.checked_at) && Boolean(v405.source) && Boolean(v405.formula_note));
ok("meta on fit", Boolean(vfit.checked_at) && vfit.checked_at === "2026-12-29T21:00:00.000Z");

// 10. run() error paths (no network) - inject fetch that throws
const runErr = await methodFitTool.run({ url: "https://example.com/api/paid" }, { fetch: async () => { throw new Error("ECONNREFUSED"); } });
ok("unreachable run", runErr.ok === false && runErr.status === 502 && runErr.charged === false);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
