// tests-x402/test-x402-trade-verdict.mjs — offline checks for x402-trade-verdict
import { combineTradeVerdict, tradeVerdictTool } from "../api/_lib/x402tools/x402-trade-verdict.mjs";

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

const tokenClean = { verdict: "ok", flags: { avoid: [], review: [], info: [] }, liquidity_quote_side_usd: 1000000 };
const gasQuiet = { est_tx_cost_usd: 0.002, verdict: "go_now" };

// tool shape
ok("slug", tradeVerdictTool.slug === "x402-trade-verdict");
ok("path", tradeVerdictTool.path === "/api/x402/x402-trade-verdict");
ok("priceAtomic 0.05", tradeVerdictTool.priceAtomic === 50000);
ok("priceLabel", tradeVerdictTool.priceLabel === "0.05");
ok("description <= 500", tradeVerdictTool.description.length <= 500);
ok("description slug+price", tradeVerdictTool.description.includes("x402-trade-verdict") && tradeVerdictTool.description.includes("$0.05"));
ok("required pair", tradeVerdictTool.required.length === 2);
ok("exampleQuery complete + strings", Object.keys(tradeVerdictTool.exampleQuery).length === 2 && Object.values(tradeVerdictTool.exampleQuery).every((x) => typeof x === "string"));

// validate
ok("bad address", tradeVerdictTool.validate({ address: "0x123", usd_amount: 5 }).error.includes("ADDRESS_INVALID"));
ok("amount zero", tradeVerdictTool.validate({ address: "0x" + "8".repeat(40), usd_amount: 0 }).error.includes("USD_AMOUNT_INVALID"));
ok("valid passes", tradeVerdictTool.validate({ address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", usd_amount: "500" }).ok === true);

// all clean -> trade_now
const v1 = combineTradeVerdict({ usd_amount: 500 }, tokenClean, gasQuiet);
ok("clean trade_now", v1.verdict === "trade_now");
ok("action sign now", v1.action.includes("sign now"));
ok("max size 1% of depth", v1.limits.max_size_usd === 10000);
ok("headline has numbers", v1.headline.includes("500") && v1.headline.includes("1000000"));

// token avoid dominates everything (even gas wait)
const v2 = combineTradeVerdict({ usd_amount: 500 }, { verdict: "avoid", flags: { avoid: ["no_liquidity_found_and_source_unverified"], review: [], info: [] }, liquidity_quote_side_usd: 0 }, { est_tx_cost_usd: 5, verdict: "wait" });
ok("avoid wins", v2.verdict === "avoid");
ok("avoid action", v2.action.startsWith("do not trade"));
ok("avoid reason cites flags", v2.reason.includes("no_liquidity_found"));

// gas wait -> trade_with_limits + recheck flag
const v3 = combineTradeVerdict({ usd_amount: 500 }, tokenClean, { est_tx_cost_usd: 6.4, verdict: "wait" });
ok("gas wait -> limits", v3.verdict === "trade_with_limits");
ok("recheck flag", v3.limits.recheck_gas_before_sign === true);
ok("gas timing recorded", v3.limits.gas_timing === "wait");

// oversized trade -> limits with sizing action
const v4 = combineTradeVerdict({ usd_amount: 50000 }, tokenClean, gasQuiet);
ok("oversize -> limits", v4.verdict === "trade_with_limits");
ok("cap action", v4.action.includes("cut the trade"));
ok("cap equals 1% depth", v4.action.includes("10000"));

// token review without blocking flags -> still limits
const v5 = combineTradeVerdict({ usd_amount: 500 }, { verdict: "review", flags: { avoid: [], review: ["upgradeable_proxy_logic_can_change"], info: [] }, liquidity_quote_side_usd: 1000000 }, gasQuiet);
ok("token review -> limits", v5.verdict === "trade_with_limits");
ok("review reason mentions flag", v5.reason.includes("upgradeable_proxy"));

// unknown depth -> limits
const v6 = combineTradeVerdict({ usd_amount: 500 }, { verdict: "ok", flags: { avoid: [], review: [], info: [] }, liquidity_quote_side_usd: null }, gasQuiet);
ok("unknown depth -> limits", v6.verdict === "trade_with_limits");
ok("unknown depth reason", v6.reason.includes("depth"));

// required output fields everywhere
const v7 = combineTradeVerdict({ usd_amount: 100 }, tokenClean, gasQuiet);
ok("required fields", ["verdict", "reason", "action", "limits", "headline", "checked_at"].every((k) => v7[k] !== undefined));

console.log(`pass ${pass} fail ${fail}`);
process.exit(fail === 0 ? 0 : 1);
