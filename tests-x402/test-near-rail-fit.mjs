// tests-x402/test-near-rail-fit.mjs — offline checks for near-rail-fit
import { nearRailFit, nearRailFitTool, extractRequirements } from "../api/_lib/x402tools/near-rail-fit.mjs";

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };
const NOW = Date.parse("2026-12-29T17:00:00.000Z");

// tool shape
ok("slug", nearRailFitTool.slug === "near-rail-fit");
ok("path", nearRailFitTool.path === "/api/x402/near-rail-fit");
ok("priceAtomic 0.05", nearRailFitTool.priceAtomic === 50000);
ok("priceLabel", nearRailFitTool.priceLabel === "0.05");
ok("description <= 500", nearRailFitTool.description.length <= 500);
ok("description has slug + price", nearRailFitTool.description.includes("near-rail-fit") && nearRailFitTool.description.includes("$0.05"));
ok("method GET", (nearRailFitTool.method || "GET") === "GET");
ok("exampleQuery strings", Object.values(nearRailFitTool.exampleQuery).every((x) => typeof x === "string"));
ok("no formal-verification claim", !nearRailFitTool.description.toLowerCase().includes("formal verification"));
ok("payTo never hardcodes a different wallet", !nearRailFitTool.description.includes("0xe30f"));

// validate
ok("missing url", nearRailFitTool.validate({}).ok === false);
ok("http not https", nearRailFitTool.validate({ url: "http://example.com/api" }).ok === false);
ok("https ok", nearRailFitTool.validate({ url: "https://example.com/api/paid" }).ok === true);

// extractRequirements: challenge body wins
const bodyJson = JSON.stringify({
  x402Version: 2,
  accepts: [{ scheme: "exact", network: "eip155:8453", amount: "50000", asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", payTo: "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85", maxTimeoutSeconds: 60 }],
});
const ex1 = extractRequirements({ status: 402, bodyText: bodyJson, contentType: "application/json", payRequiredB64: "", wwwAuthenticate: "" });
ok("body source", ex1.source === "challenge_body" && ex1.req.network === "eip155:8453" && ex1.x402Version === 2);

// extractRequirements: PAYMENT-REQUIRED blob fallback
const blob = Buffer.from(JSON.stringify({ x402Version: 1, accepts: [{ scheme: "exact", network: "base", amount: "50000", payTo: "0x" + "a".repeat(40) }] })).toString("base64");
const ex2 = extractRequirements({ status: 402, bodyText: "not json", contentType: "text/plain", payRequiredB64: blob, wwwAuthenticate: "" });
ok("blob source", ex2.source === "payment_required_header" && ex2.req.network === "base");

// extractRequirements: WWW-Authenticate fallback
const ex3 = extractRequirements({ status: 402, bodyText: "", contentType: "text/plain", payRequiredB64: "", wwwAuthenticate: 'x402 scheme="exact", network="base", amount="50000", payTo="0x' + "b".repeat(40) + '"' });
ok("www source", ex3.source === "www_authenticate" && (ex3.req.payTo || ex3.req.payto).length === 42);

// verdicts
const goodEvidence = { status: 402, source: "challenge_body", acceptsCount: 1, x402Version: 2, req: { scheme: "exact", network: "eip155:8453", amount: "50000", asset: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", payTo: "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85" } };
const v1 = nearRailFit({ url: "https://example.com/api" }, goodEvidence, NOW);
ok("rail_fit", v1.verdict === "rail_fit" && v1.confidence === "high");
ok("network normalized to base", v1.declared_network === "base" && v1.intents_settleable === true);
ok("payto valid", v1.payto_valid === true);
ok("asset matched usdc", v1.criteria.some((c) => c.criterion === "asset_matches_network_usdc" && c.note.includes("native USDC")));
ok("no actions needed", v1.actions.length === 0);

// undeclared network -> rail_partial medium
const v2 = nearRailFit({ url: "https://example.com/api" }, { status: 402, source: "challenge_body", acceptsCount: 1, x402Version: 2, req: { scheme: "exact", amount: "50000", payTo: "0x" + "c".repeat(40) } }, NOW);
ok("rail_partial", v2.verdict === "rail_partial" && v2.confidence === "medium");
ok("network unverifiable", v2.criteria.some((c) => c.criterion === "network_declared" && c.status === "unverifiable"));
ok("action asks for network", v2.actions.some((a) => a.includes("add accepts[0].network")));

// wrong network -> rail_blocked high
const v3 = nearRailFit({ url: "https://example.com/api" }, { status: 402, source: "challenge_body", acceptsCount: 1, x402Version: 2, req: { scheme: "exact", network: "eip155:9999", amount: "50000", payTo: "0x" + "d".repeat(40) } }, NOW);
ok("rail_blocked", v3.verdict === "rail_blocked" && v3.confidence === "high");
ok("action on wrong network", v3.actions.some((a) => a.includes("Intents-settleable set")));

// bad payTo -> rail_blocked with fix
const v4 = nearRailFit({ url: "https://example.com/api" }, { status: 402, source: "challenge_body", acceptsCount: 1, x402Version: 2, req: { scheme: "exact", network: "base", amount: "50000", payTo: "not-an-address" } }, NOW);
ok("rail_blocked on bad payTo", v4.verdict === "rail_blocked" && v4.payto_valid === false);
ok("action fixes payTo", v4.actions.some((a) => a.includes("fix accepts[0].payTo")));

// non-exact scheme -> rail_partial
const v5 = nearRailFit({ url: "https://example.com/api" }, { status: 402, source: "www_authenticate", acceptsCount: 1, x402Version: null, req: { scheme: "bearer", network: "base", amount: "50000", payTo: "0x" + "e".repeat(40) } }, NOW);
ok("rail_partial on non-exact scheme", v5.verdict === "rail_partial" && v5.actions.some((a) => a.includes('declare scheme "exact"')));

// no wall: 402 but unparsable
const v6 = nearRailFit({ url: "https://example.com/api" }, { status: 402, source: null }, NOW);
ok("rail_blocked on unparsable 402", v6.verdict === "rail_blocked");
ok("402 action emits challenge", v6.actions.some((a) => a.includes("emit a standard x402 challenge")));

// no wall: 200
const v7 = nearRailFit({ url: "https://example.com/api" }, null, NOW);
ok("unverifiable without evidence", v7.verdict === "unverifiable" && v7.confidence === "low");

// eip155:56 (BSC) is settleable
const v8 = nearRailFit({ url: "https://example.com/api" }, { status: 402, source: "challenge_body", acceptsCount: 2, x402Version: 2, req: { scheme: "exact", network: "eip155:56", amount: "50000000000000", payTo: "0x" + "f".repeat(40) } }, NOW);
ok("bsc settleable", v8.declared_network === "bsc" && v8.intents_settleable === true && v8.verdict === "rail_fit");

// honesty: positioning note present, no fabrication fields
ok("positioning note", v1.positioning_note.includes("not formal verification"));
ok("checked_at iso", /^\d{4}-\d{2}-\d{2}T/.test(v1.checked_at));
ok("formula note lists verdicts", ["rail_fit", "rail_partial", "rail_blocked", "no_wall", "unverifiable"].every((x) => v1.formula_note.includes(x)));

console.log(`\nnear-rail-fit offline: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
