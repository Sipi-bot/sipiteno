// tests-x402/test-xrpl-micropay-fit.mjs — offline checks for x402-xrpl-micropay-fit
import { micropayFit, micropayFitTool, buildMicropayFit } from "../api/_lib/x402tools/x402-xrpl-micropay-fit.mjs";

const base = { requests_per_day: 5000, per_request_value_usd: 0.05, xrp_price_usd: 2.5, settlement_overhead_seconds: 0.5 };
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", micropayFitTool.slug === "x402-xrpl-micropay-fit");
ok("priceAtomic", micropayFitTool.priceAtomic === 2000);
ok("priceLabel", micropayFitTool.priceLabel === "0.002");
ok("description length", micropayFitTool.description.length <= 450);
ok("description has slug", micropayFitTool.description.includes("x402-xrpl-micropay-fit"));
ok("required present", Array.isArray(micropayFitTool.required) && micropayFitTool.required.length >= 2);
ok("exampleQuery all strings", Object.values(micropayFitTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing rpd", micropayFitTool.validate({ ...base, requests_per_day: undefined }).error === "REQUESTS_PER_DAY_REQUIRED");
ok("bad rpd", micropayFitTool.validate({ ...base, requests_per_day: 0 }).error === "REQUESTS_PER_DAY_INVALID (integer >= 1)");
ok("fractional rpd", micropayFitTool.validate({ ...base, requests_per_day: 1.5 }).error === "REQUESTS_PER_DAY_INVALID (integer >= 1)");
ok("missing value", micropayFitTool.validate({ ...base, per_request_value_usd: "" }).error === "PER_REQUEST_VALUE_USD_REQUIRED");
ok("bad value", micropayFitTool.validate({ ...base, per_request_value_usd: -1 }).error === "PER_REQUEST_VALUE_USD_INVALID (positive number)");
ok("bad xrp", micropayFitTool.validate({ ...base, xrp_price_usd: "x" }).error === "XRP_PRICE_USD_INVALID (positive number)");
ok("bad overhead", micropayFitTool.validate({ ...base, settlement_overhead_seconds: -2 }).error === "SETTLEMENT_OVERHEAD_SECONDS_INVALID (non-negative number)");
ok("valid passes", micropayFitTool.validate(base).ok === true);
ok("defaults applied", micropayFitTool.validate({ requests_per_day: "10", per_request_value_usd: "0.05" }).value.xrp_price_usd === 2.5 && micropayFitTool.validate({ requests_per_day: "10", per_request_value_usd: "0.05" }).value.settlement_overhead_seconds === 0);
ok("string coercion", micropayFitTool.validate({ requests_per_day: "5000", per_request_value_usd: "0.05" }).value.requests_per_day === 5000);

// hand fixture: fee .000025; daily .125; share 250 -> 0.05%; overhead 0.69h -> viable
const f = micropayFit(base);
ok("fixture fee_per_tx", f.fee_per_tx_usd === 0.000025);
ok("fixture daily_fee", f.daily_fee_usd === 0.125);
ok("fixture fee_share_pct", f.fee_share_pct === 0.05);
ok("fixture overhead_hours", f.overhead_hours === 0.69);
ok("fixture verdict", f.verdict === "micropay_viable");

// verdict branches
ok("batch via overhead", micropayFit({ ...base, settlement_overhead_seconds: 2.5 }).verdict === "batch_first");
ok("batch via share", micropayFit({ requests_per_day: 1000, per_request_value_usd: 0.001, xrp_price_usd: 2.5, settlement_overhead_seconds: 0 }).verdict === "batch_first");
ok("batch share value", micropayFit({ requests_per_day: 1000, per_request_value_usd: 0.001, xrp_price_usd: 2.5, settlement_overhead_seconds: 0 }).fee_share_pct === 2.5);
ok("skip both fail", micropayFit({ requests_per_day: 5000, per_request_value_usd: 0.0001, xrp_price_usd: 2.5, settlement_overhead_seconds: 10 }).verdict === "skip");
ok("boundary viable at 1pct/1h", micropayFit({ requests_per_day: 3600, per_request_value_usd: 0.0025, xrp_price_usd: 2.5, settlement_overhead_seconds: 1 }).verdict === "micropay_viable");
ok("boundary batch at 10pct", micropayFit({ requests_per_day: 1000, per_request_value_usd: 0.00025, xrp_price_usd: 2.5, settlement_overhead_seconds: 0 }).verdict === "batch_first");
ok("high xrp kills share", micropayFit({ ...base, xrp_price_usd: 100 }).verdict === "batch_first");

// build outputs
const r = buildMicropayFit(base);
ok("build verdict", r.verdict === "micropay_viable");
ok("viable headline", r.headline.startsWith("micropay_viable"));
ok("money_note cites panel", r.money_note.includes("0.014") && r.money_note.includes("extreme volumes"));
ok("action present", typeof r.action === "string" && r.action.length > 10);
ok("skip headline", buildMicropayFit({ requests_per_day: 5000, per_request_value_usd: 0.0001, xrp_price_usd: 2.5, settlement_overhead_seconds: 10 }).headline.startsWith("skip"));
ok("batch headline", buildMicropayFit({ ...base, settlement_overhead_seconds: 2.5 }).headline.startsWith("batch_first"));

// outputExample / schema
const schemaKeys = Object.keys(micropayFitTool.outputSchema.properties);
ok("example keys match schema", schemaKeys.length === 8 && Object.keys(micropayFitTool.outputExample).every((k) => schemaKeys.includes(k)));
ok("example numbers numeric", typeof micropayFitTool.outputExample.fee_per_tx_usd === "number" && typeof micropayFitTool.outputExample.fee_share_pct === "number");
ok("example verdict viable", micropayFitTool.outputExample.verdict === "micropay_viable");
ok("schema requires verdict", micropayFitTool.outputSchema.required.includes("verdict") && micropayFitTool.outputSchema.type === "object");

// exampleQuery lands micropay_viable
ok("exampleQuery validates", micropayFitTool.validate(micropayFitTool.exampleQuery).ok === true);
ok("exampleQuery lands viable", micropayFit(micropayFitTool.validate(micropayFitTool.exampleQuery).value).verdict === "micropay_viable");

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
