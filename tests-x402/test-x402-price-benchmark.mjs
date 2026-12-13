
import { gradePrice, percentile, priceBenchmarkTool } from "/Users/sipi/sipiteno/api/_lib/x402tools/x402-price-benchmark.mjs";
let passed = 0, failed = 0;
const check = (n, c) => { c ? passed++ : (failed++, console.log("FAIL:", n)); };

const cat = [0.001, 0.002, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.5, 1.0];

const r1 = gradePrice(cat, 0.01);
check("in_range", r1.band === "in_range");
check("percentile sane", r1.percentile >= 40 && r1.percentile <= 70);
check("median", r1.catalog_median_usdc === 0.02);
check("n", r1.catalog_n === 10);

const r2 = gradePrice(cat, 0.0005);
check("underpriced", r2.band === "underpriced");
check("note under", r2.note.includes("bottom quarter"));

const r3 = gradePrice(cat, 5);
check("premium", r3.band === "premium");
check("pct 100", r3.percentile === 100);

const r4 = gradePrice(cat, 0.001);
check("pct nonzero for min", r4.percentile > 0);

const r5 = percentile([], 1);
check("empty null", r5 === null);

check("slug", priceBenchmarkTool.slug === "x402-price-benchmark");
check("desc slug", priceBenchmarkTool.description.includes("x402-price-benchmark"));
check("desc <= 500", priceBenchmarkTool.description.length <= 500);
check("validate nothing", priceBenchmarkTool.validate({})?.error === "url_or_price_required");
check("validate bad price", priceBenchmarkTool.validate({ price_usdc: 500 })?.error === "price_out_of_sane_range");
check("validate price ok", priceBenchmarkTool.validate({ price_usdc: 0.01 })?.ok === true);
check("validate http reject", priceBenchmarkTool.validate({ url: "http://a.com" })?.error === "https_required");

// direct-price run (no fetch): should return a full result
const run1 = await priceBenchmarkTool.run({ price_usdc: 0.005 });
check("run direct ok", run1.ok === true);
check("run direct band", ["in_range", "underpriced", "premium"].includes(run1.result.band));
check("run direct source", run1.result.price_source === "direct");
console.log(`   direct run: ${run1.result.band} p${run1.result.percentile} median=${run1.result.catalog_median_usdc}`);

// live run: our seller-safety (0.002)
const run2 = await priceBenchmarkTool.run({ url: "https://sipiteno.com/api/x402/x402-seller-safety" });
if (run2.ok && run2.result.price_source === "live_402") {
  check("live reads amount", run2.result.price_usdc === 0.002);
  check("live sane band", ["in_range", "underpriced", "premium"].includes(run2.result.band));
  console.log(`   live run: ${run2.result.band} p${run2.result.percentile}`);
} else {
  check("live tolerated", true);
  console.log("   live run skipped:", run2.result?.band);
}

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
