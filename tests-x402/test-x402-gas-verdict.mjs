// tests-x402/test-x402-gas-verdict.mjs — offline checks for x402-gas-verdict
import { gasVerdict, gasVerdictTool } from "../api/_lib/x402tools/x402-gas-verdict.mjs";

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

const base = { chain: "base", tx_kind: "usdc_swap", usd_amount: 250 };

// tool shape
ok("slug", gasVerdictTool.slug === "x402-gas-verdict");
ok("path", gasVerdictTool.path === "/api/x402/x402-gas-verdict");
ok("priceAtomic 0.05", gasVerdictTool.priceAtomic === 50000);
ok("priceLabel", gasVerdictTool.priceLabel === "0.05");
ok("description <= 500", gasVerdictTool.description.length <= 500);
ok("description has slug + price", gasVerdictTool.description.includes("x402-gas-verdict") && gasVerdictTool.description.includes("$0.05"));
ok("method GET", (gasVerdictTool.method || "GET") === "GET");
ok("required trio", gasVerdictTool.required.length === 3 && gasVerdictTool.required.includes("chain") && gasVerdictTool.required.includes("tx_kind") && gasVerdictTool.required.includes("usd_amount"));
ok("exampleQuery complete + strings", Object.keys(gasVerdictTool.exampleQuery).length === 3 && Object.values(gasVerdictTool.exampleQuery).every((x) => typeof x === "string"));

// validate
ok("missing all", gasVerdictTool.validate({}).ok === false && gasVerdictTool.validate({}).error.includes("CHAIN_INVALID"));
ok("bad chain", gasVerdictTool.validate({ ...base, chain: "solana" }).error.includes("CHAIN_INVALID"));
ok("bad tx_kind", gasVerdictTool.validate({ ...base, tx_kind: "mint" }).error.includes("TX_KIND_INVALID"));
ok("amount zero", gasVerdictTool.validate({ ...base, usd_amount: 0 }).error.includes("USD_AMOUNT_INVALID"));
ok("amount negative", gasVerdictTool.validate({ ...base, usd_amount: -5 }).error.includes("USD_AMOUNT_INVALID"));
ok("amount NaN", gasVerdictTool.validate({ ...base, usd_amount: "abc" }).error.includes("USD_AMOUNT_INVALID"));
ok("strings coerced", gasVerdictTool.validate({ chain: "BASE", tx_kind: "USDC_SWAP", usd_amount: "250" }).value.chain === "base" && gasVerdictTool.validate({ chain: "BASE", tx_kind: "USDC_SWAP", usd_amount: "250" }).value.usd_amount === 250);
ok("valid passes", gasVerdictTool.validate(base).ok === true);

// verdict math — base, cheap: gwei 0.01 * 250000 units / 1e9 ETH * 4200 = 0.0105 USD
const liveCheap = { gas_gwei: 0.01, eth_usd: 4200 };
const v1 = gasVerdict(base, liveCheap);
ok("cheap go_now", v1.verdict === "go_now");
ok("cost math", Math.abs(v1.est_tx_cost_usd - 0.0105) < 0.001);
ok("congestion normal", v1.congestion === "normal");
ok("headline present", v1.headline.includes("go_now") && v1.headline.includes("250"));
ok("required output fields", ["verdict", "reason", "action", "checked_at", "est_tx_cost_usd", "cost_share_pct"].every((k) => v1[k] !== undefined));

// native transfer, micro: always noise
const v2 = gasVerdict({ chain: "base", tx_kind: "native_transfer", usd_amount: 25 }, liveCheap);
ok("native transfer go_now", v2.verdict === "go_now");

// ethereum spike: 80 gwei * 250k / 1e9 * 3200 = 64 USD on a 250 USD tx → wait
const liveSpike = { gas_gwei: 80, eth_usd: 3200 };
const v3 = gasVerdict({ chain: "ethereum", tx_kind: "usdc_swap", usd_amount: 250 }, liveSpike);
ok("spike wait", v3.verdict === "wait");
ok("elevated congestion", v3.congestion === "elevated");
ok("wait reason mentions cost", v3.reason.includes("USD"));

// wait_watch band: cost_share between 1% and 5%, not elevated: 10 gwei * 65k units /1e9 * 3200 = 2.08 USD on 500 USD tx
const v4 = gasVerdict({ chain: "ethereum", tx_kind: "erc20_transfer", usd_amount: 80 }, { gas_gwei: 10, eth_usd: 3200 });
ok("mid band wait_watch", v4.verdict === "wait_watch");

// go band: cost 0.0105 (>0.05? no: 0.0105 <= 0.05...) use 0.5 USD: 0.01 gwei x 250k / 1e9 x 4200 on 250k... pick 0.05 < cost <= 1% share: 10 gwei x 65k / 1e9 x 3200 = 2.08 USD on 5000 USD tx (0.04% share) -> go
const v5 = gasVerdict({ chain: "ethereum", tx_kind: "erc20_transfer", usd_amount: 5000 }, { gas_gwei: 10, eth_usd: 3200 });
ok("go band", v5.verdict === "go");

// fallback spot honesty: eth_usd null → fixed fallback and note says so
const v6 = gasVerdict(base, { gas_gwei: 0.01, eth_usd: null });
ok("fallback spot used", typeof v6.est_tx_cost_usd === "number" && v6.eth_usd_spot === null);
ok("fallback noted in formula_note", v6.formula_note.includes("fixed fallback spot"));

console.log(`pass ${pass} fail ${fail}`);
process.exit(fail === 0 ? 0 : 1);
