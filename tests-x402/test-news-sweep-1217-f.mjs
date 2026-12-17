// Tests for x402-promo-agent-exposure, x402-offer-surface-fit and
// x402-chat-commerce-fit (news -> product lane, 17 Dec 2026 sweep f).
import { x402PromoAgentExposureTool } from "../api/_lib/x402tools/x402-promo-agent-exposure.mjs";
import { x402OfferSurfaceFitTool } from "../api/_lib/x402tools/x402-offer-surface-fit.mjs";
import { x402ChatCommerceFitTool } from "../api/_lib/x402tools/x402-chat-commerce-fit.mjs";

let passed = 0;
let failed = 0;
function ok(cond, name) {
  if (cond) passed++;
  else { failed++; console.error("FAIL:", name); }
}

// ---- promo agent exposure ----
const P = x402PromoAgentExposureTool;
ok(P.priceAtomic === 2000, "promo: price 0.002");
ok(/^Use when /.test(P.description), "promo: Use-when first");
ok(P.description.includes("x402-promo-agent-exposure"), "promo: slug in description");
ok(P.description.length <= 450, `promo: description <= 450 (${P.description.length})`);
ok(P.description.endsWith("$0.002 on Base."), "promo: price ending");
ok(P.outputExample.checks.length === 4, "promo: 4 checks");
ok(P.outputExample.verdict === "margin_unsafe_promo", "promo: example verdict");
{
  const v = P.run(P.validate({ promo_depth_pct: "10", stock_units: "2000", agent_audience: "0" }).value);
  ok(v.verdict === "agent_safe_promo", `promo: shallow wide promo no agents -> agent_safe_promo (got ${v.verdict})`);
}
{
  const v = P.run(P.validate({ promo_depth_pct: "15", stock_units: "200", agent_audience: "1" }).value);
  ok(v.verdict === "promo_strip_risk", `promo: agents + thin stock -> promo_strip_risk (got ${v.verdict})`);
}
{
  const v = P.run(P.validate({ promo_depth_pct: "40", stock_units: "5000", agent_audience: "1" }).value);
  ok(v.verdict === "margin_unsafe_promo", "promo: 40% depth -> margin_unsafe_promo");
}
ok(!P.validate({ promo_depth_pct: "10", stock_units: "7.5", agent_audience: "0" }).ok, "promo: stock must be integer");
ok(!P.validate({ stock_units: "100", agent_audience: "0" }).ok, "promo: missing depth rejected");
ok(!P.validate({ promo_depth_pct: "150", stock_units: "100", agent_audience: "0" }).ok, "promo: depth > 100 rejected");

// ---- offer surface fit ----
const O = x402OfferSurfaceFitTool;
ok(O.priceAtomic === 2000, "offer: price 0.002");
ok(/^Use when /.test(O.description), "offer: Use-when first");
ok(O.description.includes("x402-offer-surface-fit"), "offer: slug in description");
ok(O.description.length <= 450, `offer: description <= 450 (${O.description.length})`);
ok(O.description.endsWith("$0.002 on Base."), "offer: price ending");
{
  const v = O.run(O.validate({ avg_order_usd: "60", incentive_depth_pct: "6", repeat_buyers_share_pct: "45", agent_audience: "1" }).value);
  ok(v.verdict === "surface_offers", `offer: full fit -> surface_offers (got ${v.verdict})`);
  ok(v.checks.length === 4, "offer: 4 checks");
}
{
  const v = O.run(O.validate({ avg_order_usd: "10", incentive_depth_pct: "5", repeat_buyers_share_pct: "10", agent_audience: "1" }).value);
  ok(v.verdict === "margin_too_thin", `offer: big incentive small orders -> margin_too_thin (got ${v.verdict})`);
}
{
  const v = O.run(O.validate({ avg_order_usd: "60", incentive_depth_pct: "6", repeat_buyers_share_pct: "45", agent_audience: "0" }).value);
  ok(v.verdict === "watchlist_offers", "offer: math ok no agents -> watchlist_offers");
}
ok(!O.validate({ avg_order_usd: "60", incentive_depth_pct: "1", repeat_buyers_share_pct: "101", agent_audience: "0" }).ok, "offer: repeat pct > 100 rejected");
ok(!O.validate({ incentive_depth_pct: "1", repeat_buyers_share_pct: "40", agent_audience: "0" }).ok, "offer: missing order rejected");

// ---- chat commerce fit ----
const C = x402ChatCommerceFitTool;
ok(C.priceAtomic === 2000, "chat: price 0.002");
ok(/^Use when /.test(C.description), "chat: Use-when first");
ok(C.description.includes("x402-chat-commerce-fit"), "chat: slug in description");
ok(C.description.length <= 450, `chat: description <= 450 (${C.description.length})`);
ok(C.description.endsWith("$0.002 on Base."), "chat: price ending");
{
  const v = C.run(C.validate({ audience_on_chat: "1", catalog_data_ready: "1", support_capacity: "1", avg_order_usd: "35" }).value);
  ok(v.verdict === "launch_chat_channel", `chat: full fit -> launch_chat_channel (got ${v.verdict})`);
  ok(v.checks.length === 4, "chat: 4 checks");
}
{
  const v = C.run(C.validate({ audience_on_chat: "0", catalog_data_ready: "1", support_capacity: "1", avg_order_usd: "35" }).value);
  ok(v.verdict === "direct_store_first", "chat: no audience -> direct_store_first");
}
{
  const v = C.run(C.validate({ audience_on_chat: "1", catalog_data_ready: "0", support_capacity: "0", avg_order_usd: "5" }).value);
  ok(v.verdict === "prepare_then_launch", `chat: audience but gaps -> prepare_then_launch (got ${v.verdict})`);
}
ok(!C.validate({ audience_on_chat: "2", catalog_data_ready: "1", support_capacity: "1", avg_order_usd: "35" }).ok, "chat: flag must be 0/1");
ok(!C.validate({ catalog_data_ready: "1", support_capacity: "1", avg_order_usd: "35" }).ok, "chat: missing audience rejected");

// determinism
for (const [name, T] of [["promo", P], ["offer", O], ["chat", C]]) {
  const v = T.run(T.validate(T.exampleQuery).value);
  ok(JSON.stringify(v) === JSON.stringify(T.outputExample), `${name}: outputExample determinism`);
}

console.log(`${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
