// tests-x402/test-x402-workspace-mcp-quota-fit.mjs - #603: Google Workspace
// agent-access quota / tier fit. News anchor: Google quotas page (updated
// 2026-12-09) + Workspace Updates post 2026-11-24; external agents on direct
// REST held to Standard quotas from 2027-02-01; Scaled Tier bills Gmail/
// Calendar/Drive MCP from the first request from 2027-04-01. Hand math
// checked against the tool.
import { x402WorkspaceMcpQuotaFitTool } from "../api/_lib/x402tools/x402-workspace-mcp-quota-fit.mjs";

let pass = 0, fail = 0;
const ok = (n, c) => { if (c) pass++; else { fail++; console.log("FAIL:", n); } };

const Q = { mcp_requests_per_day: "24000", products_count: "3", direct_rest_requests_per_day: "8000", scaled_tier_now: "1", internal_only: "0" };

// --- validation ---
for (const [label, bad, err] of [
  ["missing mcp volume", { ...Q, mcp_requests_per_day: undefined }, "missing_mcp_requests_per_day"],
  ["fractional volume", { ...Q, mcp_requests_per_day: "1.5" }, "bad_mcp_requests_per_day"],
  ["zero products", { ...Q, products_count: "0" }, "bad_products_count"],
  ["nine products", { ...Q, products_count: "9" }, "bad_products_count"],
  ["negative rest", { ...Q, direct_rest_requests_per_day: "-1" }, "bad_direct_rest_requests_per_day"],
  ["bad tier flag", { ...Q, scaled_tier_now: "2" }, "bad_scaled_tier_now"],
  ["bad internal flag", { ...Q, internal_only: "2" }, "bad_internal_only"],
  ["missing internal flag", { ...Q, internal_only: "" }, "missing_internal_only"],
]) {
  const v = x402WorkspaceMcpQuotaFitTool.validate(bad);
  ok(`validate rejects ${label} -> ${err}`, !v.ok && v.error === err);
}
ok("validate accepts the example query", x402WorkspaceMcpQuotaFitTool.validate(Q).ok);

// --- example: 24000/3 = 8000 per product, over quota, external, REST traffic ---
const v1 = x402WorkspaceMcpQuotaFitTool.validate(Q).value;
const r1 = x402WorkspaceMcpQuotaFitTool.run(v1);
ok("per product = ceil(24000/3) = 8000", r1.per_product_requests_per_day === 8000);
ok("capacity total = 15000", r1.standard_capacity_total_daily === 15000);
ok("headroom = -9000", r1.headroom_requests_per_day === -9000);
ok("verdict move_to_scaled_tier", r1.verdict === "move_to_scaled_tier");
ok("rest downgrade risk flagged", r1.rest_downgrade_risk === true);
ok("billing date 2027-04-01", r1.scaled_mcp_billing_starts === "2027-04-01");
ok("trap calls out REST cap regardless of paid tier", /REGARDLESS of your paid tier/.test(r1.money_note));
ok("action names MCP migration", /migrate the 8000\/day direct-REST/.test(r1.action));
ok("headline carries verdict", /move_to_scaled_tier/.test(r1.headline));

// --- internal exception path ---
const v2 = x402WorkspaceMcpQuotaFitTool.validate({ ...Q, internal_only: "1", direct_rest_requests_per_day: "0" }).value;
const r2 = x402WorkspaceMcpQuotaFitTool.run(v2);
ok("internal over-quota -> apply_internal_exception", r2.verdict === "apply_internal_exception");
ok("internal note says free", /free/.test(r2.money_note));
ok("no rest trap without REST traffic", r2.rest_downgrade_risk === false);
ok("exceeded days still computed when over", r2.quota_exceeded_in_days >= 1);

// --- within free tier ---
const v3 = x402WorkspaceMcpQuotaFitTool.validate({ mcp_requests_per_day: "6000", products_count: "3", direct_rest_requests_per_day: "0", scaled_tier_now: "0", internal_only: "0" }).value;
const r3 = x402WorkspaceMcpQuotaFitTool.run(v3);
ok("6000/3 = 2000 per product inside quota", r3.per_product_requests_per_day === 2000);
ok("verdict within_free_tier", r3.verdict === "within_free_tier");
ok("headroom +9000", r3.headroom_requests_per_day === 9000);
ok("exceeded days -1 when inside", r3.quota_exceeded_in_days === -1);
ok("capacity pct 40", r3.capacity_pct_used === 40);

// --- watch path at 80%+ ---
const v4 = x402WorkspaceMcpQuotaFitTool.validate({ mcp_requests_per_day: "13200", products_count: "3", direct_rest_requests_per_day: "0", scaled_tier_now: "0", internal_only: "0" }).value;
const r4 = x402WorkspaceMcpQuotaFitTool.run(v4);
ok("13200/15000 = 88% -> watch_free_tier_cap", r4.verdict === "watch_free_tier_cap");
ok("watch note names the billing switch", /2027-04-01/.test(r4.money_note));

// --- REST trap on scaled tier even when MCP fits ---
const v5 = x402WorkspaceMcpQuotaFitTool.validate({ mcp_requests_per_day: "3000", products_count: "2", direct_rest_requests_per_day: "4000", scaled_tier_now: "1", internal_only: "0" }).value;
const r5 = x402WorkspaceMcpQuotaFitTool.run(v5);
ok("3000/2 = 1500 within quota", r5.verdict === "within_free_tier");
ok("rest trap still flagged on paid tier", r5.rest_downgrade_risk === true);
ok("trap language present", /will throttle even while you pay/.test(r5.money_note));

console.log(`workspace-mcp-quota-fit: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
