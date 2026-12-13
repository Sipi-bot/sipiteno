// tests-x402/test-xrpl-rail-choice.mjs — offline checks for x402-xrpl-rail-choice
import { railChoice, xrplRailChoiceTool } from "../api/_lib/x402tools/x402-xrpl-rail-choice.mjs";

const base = {
  amount_usd: "4.50",
  max_settlement_seconds: "10",
  volatility_tolerance_pct: "1",
  receipt_required: "0",
  xrp_price_usd: "2.5",
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", xrplRailChoiceTool.slug === "x402-xrpl-rail-choice");
ok("priceAtomic", xrplRailChoiceTool.priceAtomic === 2000);
ok("priceLabel", xrplRailChoiceTool.priceLabel === "0.002");
ok("description length", xrplRailChoiceTool.description.length <= 450);
ok("description has slug", xrplRailChoiceTool.description.includes("x402-xrpl-rail-choice"));
ok("required present", Array.isArray(xrplRailChoiceTool.required) && xrplRailChoiceTool.required.length >= 3);
ok("exampleQuery all strings", Object.values(xrplRailChoiceTool.exampleQuery).every((x) => typeof x === "string"));

// validate: required + ranges
ok("missing amount", xrplRailChoiceTool.validate({ ...base, amount_usd: undefined }).error === "AMOUNT_USD_REQUIRED");
ok("zero amount", xrplRailChoiceTool.validate({ ...base, amount_usd: "0" }).error === "AMOUNT_USD_INVALID");
ok("negative amount", xrplRailChoiceTool.validate({ ...base, amount_usd: "-5" }).error === "AMOUNT_USD_INVALID");
ok("nan amount", xrplRailChoiceTool.validate({ ...base, amount_usd: "x" }).error === "AMOUNT_USD_INVALID");
ok("missing deadline", xrplRailChoiceTool.validate({ ...base, max_settlement_seconds: undefined }).error === "MAX_SETTLEMENT_SECONDS_REQUIRED");
ok("zero deadline", xrplRailChoiceTool.validate({ ...base, max_settlement_seconds: "0" }).error === "MAX_SETTLEMENT_SECONDS_INVALID");
ok("negative deadline", xrplRailChoiceTool.validate({ ...base, max_settlement_seconds: "-2" }).error === "MAX_SETTLEMENT_SECONDS_INVALID");
ok("vol below range", xrplRailChoiceTool.validate({ ...base, volatility_tolerance_pct: "-0.1" }).error === "VOLATILITY_TOLERANCE_PCT_INVALID");
ok("vol above range", xrplRailChoiceTool.validate({ ...base, volatility_tolerance_pct: "10.1" }).error === "VOLATILITY_TOLERANCE_PCT_INVALID");
ok("vol nan", xrplRailChoiceTool.validate({ ...base, volatility_tolerance_pct: "high" }).error === "VOLATILITY_TOLERANCE_PCT_INVALID");
ok("bad receipt flag", xrplRailChoiceTool.validate({ ...base, receipt_required: "yes" }).error === "RECEIPT_REQUIRED_INVALID");
ok("zero xrp price", xrplRailChoiceTool.validate({ ...base, xrp_price_usd: "0" }).error === "XRP_PRICE_USD_INVALID");
ok("valid passes", xrplRailChoiceTool.validate(base).ok === true);
ok("strings coerced", (() => { const v = xrplRailChoiceTool.validate(base).value; return v.amount_usd === 4.5 && v.max_settlement_seconds === 10 && v.receipt_required === "0" && v.xrp_price_usd === 2.5; })());

// hand fixtures
const r = railChoice(base);
ok("xrp_units 1.8", r.xrp_units === 1.8);
ok("fee 0.000025", r.xrp_fee_usd === 0.000025);
ok("vol cost 0.045", r.volatility_cost_usd === 0.045);
ok("not too slow", r.too_slow === false);
ok("landing verdict rail_xrp", r.verdict === "rail_xrp");
ok("verdict starts headline", r.headline.startsWith("rail_xrp"));
ok("money_note present", typeof r.money_note === "string" && r.money_note.length > 20);
ok("action present", typeof r.action === "string" && r.action.length > 20);

// verdict branches incl boundaries
ok("either band", railChoice({ ...base, amount_usd: "1", volatility_tolerance_pct: "10" }).verdict === "rail_either");
ok("vol exactly 0.05 stays xrp", railChoice({ ...base, amount_usd: "5", volatility_tolerance_pct: "1" }).verdict === "rail_xrp");
ok("vol exactly 0.50 stays either", railChoice({ ...base, amount_usd: "50", volatility_tolerance_pct: "1" }).verdict === "rail_either");
ok("vol above 0.50 forces rlusd", railChoice({ ...base, amount_usd: "100", volatility_tolerance_pct: "1" }).verdict === "rail_rlusd");
ok("receipt forces rlusd", railChoice({ ...base, receipt_required: "1" }).verdict === "rail_rlusd");
ok("3s deadline forces rlusd", railChoice({ ...base, max_settlement_seconds: "3" }).verdict === "rail_rlusd");
ok("exactly 4s not forced", railChoice({ ...base, max_settlement_seconds: "4" }).verdict === "rail_xrp");
ok("rlusd headline", railChoice({ ...base, receipt_required: "1" }).headline.startsWith("rail_rlusd"));

// rounding dp
ok("units 6dp", Number.isInteger(Math.round(railChoice({ ...base, amount_usd: "1", xrp_price_usd: "3" }).xrp_units * 1e6)));
ok("fee 8dp", Number.isInteger(Math.round(railChoice({ ...base, xrp_price_usd: "2.333" }).xrp_fee_usd * 1e8)));
ok("vol 4dp", Number.isInteger(Math.round(railChoice({ ...base, amount_usd: "19.99", volatility_tolerance_pct: "3" }).volatility_cost_usd * 1e4)));

// outputExample matches outputSchema types, no null
const schemaProps = xrplRailChoiceTool.outputSchema.properties;
ok("example keys in schema", Object.keys(xrplRailChoiceTool.outputExample).every((k) => schemaProps[k] !== undefined));
ok("example types match schema", Object.entries(xrplRailChoiceTool.outputExample).every(([k, val]) => {
  const t = schemaProps[k].type;
  return t === "string" ? typeof val === "string" : t === "number" ? typeof val === "number" : t === "boolean" ? typeof val === "boolean" : false;
}));
ok("no null in example", Object.values(xrplRailChoiceTool.outputExample).every((x) => x !== null));
ok("required subset of example", xrplRailChoiceTool.outputSchema.required.every((k) => xrplRailChoiceTool.outputExample[k] !== undefined));

// run() end-to-end on strings
xrplRailChoiceTool.run(xrplRailChoiceTool.validate({ ...base, receipt_required: "1" }).value).then((out) => {
  ok("run end-to-end rlusd", out.verdict === "rail_rlusd" && out.too_slow === false);
  console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
  process.exit(fail ? 1 : 0);
});
