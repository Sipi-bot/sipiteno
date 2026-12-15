// tests-x402/test-chain-price-fit.mjs — offline checks for x402-chain-price-fit
import { chainPriceFitTool } from "../api/_lib/x402tools/x402-chain-price-fit.mjs";

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", chainPriceFitTool.slug === "x402-chain-price-fit");
ok("path", chainPriceFitTool.path === "/api/x402/x402-chain-price-fit");
ok("method GET", chainPriceFitTool.method === "GET");
ok("priceAtomic", chainPriceFitTool.priceAtomic === 2000);
ok("priceLabel", chainPriceFitTool.priceLabel === "0.002");
ok("serviceName", chainPriceFitTool.serviceName === "Sipiteno x402 Chain Price Fit");
ok("tags", JSON.stringify(chainPriceFitTool.tags) === JSON.stringify(["x402", "pricing", "chains", "cardano", "sellers"]));
ok("description length <= 500", chainPriceFitTool.description.length <= 500);
ok("description opens with slug", chainPriceFitTool.description.startsWith("x402-chain-price-fit"));
ok("description ends with price + preview", chainPriceFitTool.description.endsWith("$0.002 USDC on Base. Free preview at /api/x402/x402-chain-price-fit-preview."));
ok("required is price_usd", JSON.stringify(chainPriceFitTool.required) === JSON.stringify(["price_usd"]));

// validate
ok("missing price", chainPriceFitTool.validate({}).ok === false && chainPriceFitTool.validate({}).error === "PRICE_USD_REQUIRED");
ok("blank price", chainPriceFitTool.validate({ price_usd: " " }).ok === false);
ok("zero price", chainPriceFitTool.validate({ price_usd: 0 }).ok === false);
ok("negative price", chainPriceFitTool.validate({ price_usd: -1 }).ok === false);
ok("price above 1000", chainPriceFitTool.validate({ price_usd: 1000.01 }).ok === false);
ok("price 1000 ok", chainPriceFitTool.validate({ price_usd: 1000 }).ok === true);
ok("nan price", chainPriceFitTool.validate({ price_usd: "abc" }).ok === false);
ok("string price coerced", chainPriceFitTool.validate({ price_usd: "0.50" }).value.price_usd === 0.5);
ok("items zero", chainPriceFitTool.validate({ price_usd: 1, items: 0 }).ok === false);
ok("items fractional", chainPriceFitTool.validate({ price_usd: 1, items: 2.5 }).ok === false);
ok("items negative", chainPriceFitTool.validate({ price_usd: 1, items: -3 }).ok === false);
ok("items default 1", chainPriceFitTool.validate({ price_usd: 1 }).value.items === 1);
ok("items coerced", chainPriceFitTool.validate({ price_usd: 1, items: "3" }).value.items === 3);
ok("invalid chain rejected", chainPriceFitTool.validate({ price_usd: 1, chain: "ethereum" }).ok === false && chainPriceFitTool.validate({ price_usd: 1, chain: "ethereum" }).error.includes("CHAIN_INVALID"));
ok("chain default base", chainPriceFitTool.validate({ price_usd: 1 }).value.chain === "base");
ok("chain all ok", chainPriceFitTool.validate({ price_usd: 1, chain: "all" }).ok === true);
ok("chain uppercased ok", chainPriceFitTool.validate({ price_usd: 1, chain: "Cardano" }).value.chain === "cardano");

// run: base fits
const baseRun = await chainPriceFitTool.run(chainPriceFitTool.validate({ price_usd: 0.002 }).value);
ok("base fit verdict", baseRun.ok === true && baseRun.result.verdict === "fit");
ok("base fee share 0", baseRun.result.fee_share_pct === 0);
ok("base ada null", baseRun.result.ada_equivalent === null);
ok("base effective price", baseRun.result.effective_price_usd === 0.002);
ok("checked_at present", typeof baseRun.result.checked_at === "string" && baseRun.result.checked_at.length >= 10);

// run: cardano micro price needs bundling
const cardanoTiny = await chainPriceFitTool.run(chainPriceFitTool.validate({ price_usd: 0.5, chain: "cardano" }).value);
ok("cardano 0.5 bundle_required", cardanoTiny.result.verdict === "bundle_required");
ok("cardano 0.5 suggestion mentions bundle", cardanoTiny.result.suggestion.includes("bundle"));
ok("cardano 0.5 ada equiv ~0.83", Math.abs(cardanoTiny.result.ada_equivalent - 0.833333) < 1e-4);
ok("cardano 0.5 fee share ~20", Math.abs(cardanoTiny.result.fee_share_pct - 20.16) < 0.05);

// run: cardano healthy price fits
const cardano7 = await chainPriceFitTool.run(chainPriceFitTool.validate({ price_usd: 7, chain: "cardano" }).value);
ok("cardano 7 fit", cardano7.result.verdict === "fit");
ok("cardano 7 fee share <= 3", cardano7.result.fee_share_pct <= 3);
ok("cardano 7 ada equiv ~11.67", Math.abs(cardano7.result.ada_equivalent - 11.666667) < 1e-4);
ok("cardano 7 fee share ~1.44", Math.abs(cardano7.result.fee_share_pct - 1.44) < 0.01);

// run: items bundling math (3 x 0.5 = 1.5 gross = 2.5 ADA, still >2% fee)
const bundled = await chainPriceFitTool.run(chainPriceFitTool.validate({ price_usd: 0.5, chain: "cardano", items: 3 }).value);
ok("3x0.5 effective 1.5", bundled.result.effective_price_usd === 1.5);
ok("3x0.5 still bundle_required", bundled.result.verdict === "bundle_required");
ok("3x0.5 ada equiv 2.5", bundled.result.ada_equivalent === 2.5);
ok("3x0.5 fee share ~6.72", Math.abs(bundled.result.fee_share_pct - 6.72) < 0.01);

// run: solana fits
const solana = await chainPriceFitTool.run(chainPriceFitTool.validate({ price_usd: 0.002, chain: "solana" }).value);
ok("solana fit", solana.result.verdict === "fit");
ok("solana fee share 0", solana.result.fee_share_pct === 0);

// run: chain=all per-chain array
const allRun = await chainPriceFitTool.run(chainPriceFitTool.validate({ price_usd: 0.5, chain: "all" }).value);
ok("all chains array length 3", Array.isArray(allRun.result.chains) && allRun.result.chains.length === 3);
ok("all chains order", JSON.stringify(allRun.result.chains.map((c) => c.chain)) === JSON.stringify(["base", "cardano", "solana"]));
ok("all top-level verdict reflects worst", allRun.result.verdict === "bundle_required");
ok("all cardano entry bundle_required", allRun.result.chains.find((c) => c.chain === "cardano").verdict === "bundle_required");

// determinism: two runs identical (checked_at is a facts-date constant)
const det1 = await chainPriceFitTool.run(chainPriceFitTool.validate({ price_usd: 7, chain: "cardano" }).value);
const det2 = await chainPriceFitTool.run(chainPriceFitTool.validate({ price_usd: 7, chain: "cardano" }).value);
ok("run is deterministic", JSON.stringify(det1) === JSON.stringify(det2));

// output schema alignment
const schemaKeys = Object.keys(chainPriceFitTool.outputSchema.properties);
const singleRun = cardano7.result;
ok("run output has all schema keys (except chains)", schemaKeys.filter((k) => k !== "chains").every((k) => k in singleRun));
ok("run output has no extra keys", Object.keys(singleRun).every((k) => schemaKeys.includes(k)));
ok("outputExample keys match schema", Object.keys(chainPriceFitTool.outputExample).every((k) => schemaKeys.includes(k)));
const exampleRun = (await chainPriceFitTool.run(chainPriceFitTool.validate(chainPriceFitTool.exampleQuery).value)).result;
ok("outputExample matches live example run", schemaKeys.filter((k) => k !== "chains").every((k) => exampleRun[k] === chainPriceFitTool.outputExample[k]));

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
