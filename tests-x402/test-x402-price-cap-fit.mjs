// tests-x402/test-x402-price-cap-fit.mjs - #604: price vs agent-client
// caps ($1 default x402 client cap, $0.50 MPP card min, $0.01 whole-cent
// settlement) + discovery-loop detection. News anchor: x402 Daily ep. 23
// 2026-12-16 - The Pillar checkout live since 2026-10-19 at $4, zero
// payments by 2026-12-15, 1,371 MCP calls in one day. Hand math checked.
import { x402PriceCapFitTool } from "../api/_lib/x402tools/x402-price-cap-fit.mjs";

let pass = 0, fail = 0;
const ok = (n, c) => { if (c) pass++; else { fail++; console.log("FAIL:", n); } };

const Q = { price_usd: "4", mcp_calls_30d: "1400", paid_calls_30d: "0", catalog_listings: "0" };

// --- validation ---
for (const [label, bad, err] of [
  ["missing price", { ...Q, price_usd: undefined }, "missing_price_usd"],
  ["zero price", { ...Q, price_usd: "0" }, "bad_price_usd"],
  ["price over max", { ...Q, price_usd: "5000" }, "bad_price_usd"],
  ["fractional mcp calls", { ...Q, mcp_calls_30d: "1.5" }, "bad_mcp_calls_30d"],
  ["missing paid calls", { ...Q, paid_calls_30d: "" }, "missing_paid_calls_30d"],
  ["negative listings", { ...Q, catalog_listings: "-2" }, "bad_catalog_listings"],
]) {
  const v = x402PriceCapFitTool.validate(bad);
  ok(`validate rejects ${label} -> ${err}`, !v.ok && v.error === err);
}
ok("validate accepts the example query", x402PriceCapFitTool.validate(Q).ok);

// --- example: The Pillar case - $4 price, traffic, zero paid ---
const v1 = x402PriceCapFitTool.validate(Q).value;
const r1 = x402PriceCapFitTool.run(v1);
ok("verdict discovery_loop", r1.verdict === "discovery_loop");
ok("cap exceeded flagged", r1.within_client_default_cap === false);
ok("discovery loop true", r1.discovery_loop_detected === true);
ok("note cites The Pillar", /\$4 slot/.test(r1.money_note));
ok("action mentions upto/split and catalog entry", /upto/.test(r1.action) && /catalog/.test(r1.action));
ok("checks array has 5 rows", r1.checks.length === 5);
ok("client cap check failed", r1.checks[0].pass === false);
ok("headline shows ABOVE", /ABOVE/.test(r1.headline));

// --- discovery loop but compliant price ---
const v2 = x402PriceCapFitTool.validate({ price_usd: "0.5", mcp_calls_30d: "200", paid_calls_30d: "0", catalog_listings: "1" }).value;
const r2 = x402PriceCapFitTool.run(v2);
ok("loop with fair price still discovery_loop", r2.verdict === "discovery_loop");
ok("fair-price loop action pushes checkout cross-link", /cross-link every MCP/.test(r2.action));

// --- above cap without loop ---
const v3 = x402PriceCapFitTool.validate({ price_usd: "2.5", mcp_calls_30d: "300", paid_calls_30d: "12", catalog_listings: "3" }).value;
const r3 = x402PriceCapFitTool.run(v3);
ok("paid calls present, no loop", r3.discovery_loop_detected === false);
ok("verdict above_default_cap", r3.verdict === "above_default_cap");
ok("above-cap action offers upto/session", /upto or session/.test(r3.action));

// --- sub-card-min note ---
const v4 = x402PriceCapFitTool.validate({ price_usd: "0.005", mcp_calls_30d: "300", paid_calls_30d: "10", catalog_listings: "2" }).value;
const r4 = x402PriceCapFitTool.run(v4);
ok("card closed under $0.50", r4.mpp_card_payable === false);
ok("card check failed", r4.checks[1].pass === false);
ok("whole-cent settlement flagged", r4.checks[2].pass === false);
ok("compliant verdict still given (inside $1 cap, demand ok)", r4.verdict === "cap_compliant");
ok("cap_compliant note explains card closure", /only stablecoin wallets/.test(r4.money_note));

// --- no demand path ---
const v5 = x402PriceCapFitTool.validate({ price_usd: "0.01", mcp_calls_30d: "4", paid_calls_30d: "0", catalog_listings: "1" }).value;
const r5 = x402PriceCapFitTool.run(v5);
ok("low traffic -> no_demand_yet", r5.verdict === "no_demand_yet");
ok("no-demand action says fix distribution", /distribution/.test(r5.action));

// --- compliant healthy case ---
const v6 = x402PriceCapFitTool.validate({ price_usd: "0.75", mcp_calls_30d: "500", paid_calls_30d: "60", catalog_listings: "4" }).value;
const r6 = x402PriceCapFitTool.run(v6);
ok("healthy case cap_compliant", r6.verdict === "cap_compliant");
ok("card ok at 0.75", r6.mpp_card_payable === true);
ok("all checks pass", r6.checks.every((c) => c.pass === true));

console.log(`price-cap-fit: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
