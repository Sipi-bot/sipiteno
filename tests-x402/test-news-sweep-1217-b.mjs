// Tests for x402-settlement-survival, x402-shibarium-rail-fit and
// x402-catalog-shortlist (news -> product lane, 17 Dec 2026 sweep).
import { x402SettlementSurvivalTool } from "../api/_lib/x402tools/x402-settlement-survival.mjs";
import { x402ShibariumRailFitTool } from "../api/_lib/x402tools/x402-shibarium-rail-fit.mjs";
import { x402CatalogShortlistTool } from "../api/_lib/x402tools/x402-catalog-shortlist.mjs";

let passed = 0;
let failed = 0;
function ok(cond, name) {
  if (cond) passed++;
  else { failed++; console.error("FAIL:", name); }
}

// ---- settlement survival ----
const S = x402SettlementSurvivalTool;
ok(S.priceAtomic === 2000 && S.priceLabel === "0.002", "survival: price 0.002");
ok(/^Use when /.test(S.description), "survival: Use-when first sentence");
ok(S.description.length <= 500, `survival: description <= 500 (${S.description.length})`);

{
  // 26 days, 1 payer, 45d old, $0.005 -> at_risk
  const v = S.run(S.validate({ days_since_last_settlement: "26", distinct_payers_30d: "1", listing_age_days: "45", price_usd: "0.005" }).value);
  ok(v.verdict === "at_risk", `survival: 26d -> at_risk (got ${v.verdict})`);
  ok(v.runway_days === 4, "survival: runway 30-26=4");
  ok(v.checks.length === 5, "survival: 5 checks");
  ok(v.checks.every((c) => typeof c.pass === "boolean" && c.note), "survival: checks shaped");
}
{
  const v = S.run(S.validate({ days_since_last_settlement: "35", distinct_payers_30d: "0", listing_age_days: "60", price_usd: "0.05" }).value);
  ok(v.verdict === "drop_imminent", "survival: 35d -> drop_imminent");
  ok(v.runway_days === 0, "survival: runway floor 0");
}
{
  const v = S.run(S.validate({ days_since_last_settlement: "3", distinct_payers_30d: "6", listing_age_days: "90", price_usd: "0.004" }).value);
  ok(v.verdict === "healthy", "survival: 3d 6 payers -> healthy");
}
{
  const v = S.run(S.validate({ days_since_last_settlement: "10", distinct_payers_30d: "1", listing_age_days: "40", price_usd: "0.004" }).value);
  ok(v.verdict === "thin_demand", `survival: watch band + thin payers -> thin_demand (got ${v.verdict})`);
}
ok(!S.validate({ days_since_last_settlement: "5.5", distinct_payers_30d: "1", listing_age_days: "40", price_usd: "0.004" }).ok, "survival: non-integer days rejected");
ok(!S.validate({ distinct_payers_30d: "1", listing_age_days: "40", price_usd: "0.004" }).ok, "survival: missing days rejected");
ok(!S.validate({ days_since_last_settlement: "5", distinct_payers_30d: "1", listing_age_days: "40", price_usd: "0" }).ok, "survival: zero price rejected");

// ---- shibarium rail fit ----
const H = x402ShibariumRailFitTool;
ok(H.priceAtomic === 2000, "shibarium: price 0.002");
ok(/^Use when /.test(H.description), "shibarium: Use-when first sentence");
ok(H.description.length <= 500, `shibarium: description <= 500 (${H.description.length})`);
ok(H.outputExample.supported_tokens.length === 6 && H.outputExample.supported_tokens.includes("SHIB"), "shibarium: six tokens");
{
  const v = H.run(H.validate({ base_settlements_30d: "140", price_usd: "0.005", shib_audience: "0", multi_rail_already: "0" }).value);
  ok(v.verdict === "wait_for_demand_signal", `shibarium: volume no audience -> wait (got ${v.verdict})`);
  ok(v.checks.some((c) => c.check === "same_addresses_no_code_change" && c.pass), "shibarium: same-addresses fact check");
}
{
  const v = H.run(H.validate({ base_settlements_30d: "5", price_usd: "0.005", shib_audience: "1", multi_rail_already: "0" }).value);
  ok(v.verdict === "fix_base_first", "shibarium: tiny volume -> fix_base_first even with audience");
}
{
  const v = H.run(H.validate({ base_settlements_30d: "500", price_usd: "0.004", shib_audience: "1", multi_rail_already: "1" }).value);
  ok(v.verdict === "add_shibarium_rail", "shibarium: volume + audience -> add");
}
{
  const v = H.run(H.validate({ base_settlements_30d: "60", price_usd: "0.2", shib_audience: "0", multi_rail_already: "1" }).value);
  ok(v.verdict === "skip_unproven_rail", "shibarium: mid volume no audience -> skip");
}
ok(!H.validate({ base_settlements_30d: "10", price_usd: "0.005", shib_audience: "2", multi_rail_already: "0" }).ok, "shibarium: audience must be 0/1");
ok(!H.validate({ price_usd: "0.005", shib_audience: "0", multi_rail_already: "0" }).ok, "shibarium: missing volume rejected");

// ---- catalog shortlist ----
const C = x402CatalogShortlistTool;
ok(C.priceAtomic === 3000 && C.priceLabel === "0.003", "shortlist: price 0.003");
ok(/^Use when /.test(C.description), "shortlist: Use-when first sentence");
ok(C.description.length <= 500, `shortlist: description <= 500 (${C.description.length})`);
ok(C.outputExample.free_self_registration_catalogs.length === 4, "shortlist: four free self-reg catalogs");
{
  const v = C.run(C.validate({ catalog_listings: "0", settled_ever: "0", use_when_present: "0", description_len: "620", price_usd: "0.004", has_mcp: "1" }).value);
  ok(v.verdict === "invisible_until_first_sale", `shortlist: fresh endpoint -> invisible (got ${v.verdict})`);
  ok(v.submission_plan.length === 4, "shortlist: 4-step plan");
  ok(v.submission_plan[1].status === "blocked_until_first_settlement", "shortlist: CDP blocked until settlement");
  ok(v.submission_plan[2].status === "no_action", "shortlist: read-only catalogs no action");
}
{
  const v = C.run(C.validate({ catalog_listings: "3", settled_ever: "1", use_when_present: "1", description_len: "480", price_usd: "0.005", has_mcp: "1" }).value);
  ok(v.verdict === "fully_distributed", `shortlist: full stack -> fully_distributed (got ${v.verdict})`);
  ok(v.cdp_bazaar_eligible === true, "shortlist: settlement unlocks CDP");
}
{
  const v = C.run(C.validate({ catalog_listings: "2", settled_ever: "1", use_when_present: "0", description_len: "420", price_usd: "0.005", has_mcp: "0" }).value);
  ok(v.verdict === "listed_but_losing_selection", "shortlist: no use-when -> losing selection");
}
{
  const v = C.run(C.validate({ catalog_listings: "2", settled_ever: "1", use_when_present: "1", description_len: "520", price_usd: "0.005", has_mcp: "0" }).value);
  ok(v.verdict === "listed_but_losing_selection", "shortlist: 520 chars > 500 -> losing selection");
}
ok(!C.validate({ catalog_listings: "1", settled_ever: "0", use_when_present: "0", description_len: "400", price_usd: "0.004" }).ok, "shortlist: missing has_mcp rejected");
ok(!C.validate({ catalog_listings: "1", settled_ever: "9", use_when_present: "0", description_len: "400", price_usd: "0.004", has_mcp: "0" }).ok, "shortlist: settled_ever must be 0/1");

// description limits across all three (CDP 500 cap)
for (const t of [S, H, C]) {
  ok(t.description.length <= 500, `${t.slug}: CDP 500-char limit`);
  ok(Object.keys(t.exampleQuery).length === t.required.length, `${t.slug}: exampleQuery covers required`);
}

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
