// SIP-616 (t4235u): Flagship MPP 402 must advertise Tempo exact pricing alongside Stripe in ONE
// WWW-Authenticate header value; /api/mcp lists paid Flagship Compliance & Trust tools first and
// keeps the 5 legacy consulting tools after them.
import assert from "node:assert/strict";
import http from "node:http";
import { servePaid } from "../api/_lib/x402-paid.mjs";
import { FLAGSHIP_10 } from "../api/_lib/flagship-10.mjs";
import { readFileSync } from "node:fs";

const NEW_WALLET = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
let passed = 0;
const ok = (c, m) => { assert.ok(c, m); passed++; console.log("  PASS:", m); };

function decodeReq(challenge) {
  const m = String(challenge).match(/request="([^"]+)"/);
  if (!m) return null;
  return JSON.parse(Buffer.from(m[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
}
function splitChallenges(h) {
  return String(h || "").split(/, (?=Payment )/);
}

async function probe(tool) {
  const srv = http.createServer(async (req, res) => {
    res.status = (c) => { res.statusCode = c; return res; };
    res.json = (b) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(b)); return res; };
    const u = new URL(req.url, "http://x");
    req.query = Object.fromEntries(u.searchParams);
    await servePaid(tool, req, res, {});
  });
  await new Promise((r) => srv.listen(0, r));
  const r = await fetch("http://127.0.0.1:" + srv.address().port + tool.path);
  const body = await r.json();
  const out = { status: r.status, wa: r.headers.get("www-authenticate"), body };
  srv.close();
  return out;
}

process.env.SIPI_X402_PAY_TO_WALLET = NEW_WALLET;
process.env.TEMPO_RAIL = "on";
process.env.STRIPE_SECRET_KEY = "sk_test_sip616_dummy";
delete process.env.STRIPE_MPP_RAIL;

console.log("=== Flagship 10: Tempo exact + Stripe in one WWW-Authenticate value ===");
for (const f of FLAGSHIP_10) {
  const mod = await import("../api/_lib/x402tools/" + f.slug + ".mjs");
  const tool = Object.values(mod).find((v) => v && typeof v === "object" && v.slug === f.slug);
  const r = await probe(tool);
  ok(r.status === 402, f.slug + ": unpaid returns 402");
  ok(typeof r.wa === "string", f.slug + ": WWW-Authenticate present");
  const parts = splitChallenges(r.wa);
  const tempo = parts.find((p) => p.includes('method="tempo"'));
  const stripe = parts.find((p) => p.includes('method="stripe"'));
  ok(Boolean(tempo), f.slug + ": Tempo challenge present in WWW-Authenticate");
  ok(Boolean(stripe), f.slug + ": Stripe challenge present in WWW-Authenticate");
  const treq = decodeReq(tempo);
  const expected = String(Math.round(Number(f.priceLabel) * 1e6));
  ok(treq && String(treq.amount) === expected, f.slug + ": Tempo amount " + (treq && treq.amount) + " equals exact price " + expected);
  ok(treq && String(treq.recipient).toLowerCase() === NEW_WALLET.toLowerCase(), f.slug + ": Tempo recipient is new wallet");
  ok(r.body.accepts.every((a) => String(a.payTo).toLowerCase() === NEW_WALLET.toLowerCase()), f.slug + ": x402 payTo is new wallet");
  ok(r.body.mpp && r.body.mpp.www_authenticate === tempo, f.slug + ": body mpp matches header Tempo challenge");
}

console.log("=== Non-Flagship: Tempo still advertised ===");
{
  const mod = await import("../api/_lib/x402tools/endpoint-trust.mjs");
  const tool = Object.values(mod).find((v) => v && typeof v === "object" && v.slug === "trust-check");
  const r = await probe(tool);
  const tempo = splitChallenges(r.wa).find((p) => p.includes('method="tempo"'));
  ok(r.status === 402 && tempo && String(decodeReq(tempo).amount) === "5000", "trust-check: Tempo exact 0.005 in WWW-Authenticate");
}

console.log("=== /api/mcp tool order ===");
const mcpSrc = readFileSync(new URL("../api/mcp.js", import.meta.url), "utf8");
const toolsBlock = mcpSrc.slice(mcpSrc.indexOf("const TOOLS = ["), mcpSrc.indexOf("\n];", mcpSrc.indexOf("const TOOLS = [")));
const names = [...toolsBlock.matchAll(/^  \{ name: "([a-z0-9_]+)"/gm)].map((m) => m[1]);
const legacy = ["search_services", "get_country_info", "estimate_expansion_costs", "get_competitors", "request_strategy_call"];
const flag = ["sanctions_screen", "vat_check", "vendor_legal_audit", "domain_trust", "x402_buyer_conformance_suite", "x402_trust_check"];
ok(names.length === 12, "tools/list keeps all 12 tools (got " + names.length + ")");
ok(flag.every((n, i) => names[i] === n), "paid Flagship Compliance & Trust tools first: " + names.slice(0, 6).join(","));
ok(legacy.every((n) => names.includes(n)), "all 5 legacy consulting tools still present");
ok(Math.min(...legacy.map((n) => names.indexOf(n))) > Math.max(...flag.map((n) => names.indexOf(n))), "legacy tools listed after the Flagship tools");
ok(mcpSrc.includes('version: "1.2.0"') && mcpSrc.includes('serverInfo: { name: "sipiteno-mcp", version: "1.2.0" }'), "GET and initialize versions bumped to 1.2.0");
ok(legacy.every((n) => mcpSrc.includes('case "' + n + '"')), "legacy tool handlers still present");

console.log("\nALL " + passed + " SIP-616 CHECKS PASSED");
