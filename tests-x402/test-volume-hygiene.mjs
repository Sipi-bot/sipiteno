// tests-x402/test-volume-hygiene.mjs — offline checks for x402-volume-hygiene
import { volumeHygiene, volumeVerdict, volumeHygieneTool } from "../api/_lib/x402tools/x402-volume-hygiene.mjs";

const base = {
  raw_volume_usd: 135700000,
  raw_tx_count: 178300000,
  wash_test_share_pct: 89,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", volumeHygieneTool.slug === "x402-volume-hygiene");
ok("path", volumeHygieneTool.path === "/api/x402/x402-volume-hygiene");
ok("priceAtomic", volumeHygieneTool.priceAtomic === 2000);
ok("priceLabel", volumeHygieneTool.priceLabel === "0.002");
ok("serviceName", volumeHygieneTool.serviceName === "Sipiteno Volume Hygiene Check");
ok("tags", volumeHygieneTool.tags.length === 2 && volumeHygieneTool.tags.includes("agent-tools") && volumeHygieneTool.tags.includes("x402"));
ok("description length <= 500", volumeHygieneTool.description.length <= 500);
ok("description has slug", volumeHygieneTool.description.includes("x402-volume-hygiene"));
ok("required three", volumeHygieneTool.required.length === 3 && ["raw_volume_usd", "raw_tx_count", "wash_test_share_pct"].every((k) => volumeHygieneTool.required.includes(k)));
ok("exampleQuery all strings", Object.values(volumeHygieneTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing volume", volumeHygieneTool.validate({ raw_tx_count: "10", wash_test_share_pct: "10" }).error === "RAW_VOLUME_USD_REQUIRED");
ok("blank volume", volumeHygieneTool.validate({ raw_volume_usd: " ", raw_tx_count: "10", wash_test_share_pct: "10" }).error === "RAW_VOLUME_USD_REQUIRED");
ok("negative volume", volumeHygieneTool.validate({ raw_volume_usd: -1, raw_tx_count: "10", wash_test_share_pct: "10" }).error === "RAW_VOLUME_USD_INVALID (POSITIVE NUMBER)");
ok("zero volume", volumeHygieneTool.validate({ raw_volume_usd: 0, raw_tx_count: "10", wash_test_share_pct: "10" }).error === "RAW_VOLUME_USD_INVALID (POSITIVE NUMBER)");
ok("missing tx", volumeHygieneTool.validate({ raw_volume_usd: "100" }).error === "RAW_TX_COUNT_REQUIRED");
ok("non-integer tx", volumeHygieneTool.validate({ raw_volume_usd: "100", raw_tx_count: 10.5, wash_test_share_pct: "10" }).error === "RAW_TX_COUNT_INVALID (INTEGER >= 1)");
ok("zero tx", volumeHygieneTool.validate({ raw_volume_usd: "100", raw_tx_count: 0, wash_test_share_pct: "10" }).error === "RAW_TX_COUNT_INVALID (INTEGER >= 1)");
ok("missing share", volumeHygieneTool.validate({ raw_volume_usd: "100", raw_tx_count: "10" }).error === "WASH_TEST_SHARE_PCT_REQUIRED");
ok("share below 0", volumeHygieneTool.validate({ ...base, wash_test_share_pct: -0.5 }).error === "WASH_TEST_SHARE_PCT_INVALID (NUMBER 0-100)");
ok("share above 100", volumeHygieneTool.validate({ ...base, wash_test_share_pct: 100.5 }).error === "WASH_TEST_SHARE_PCT_INVALID (NUMBER 0-100)");
ok("valid passes", volumeHygieneTool.validate(base).ok === true);
ok("strings coerced", volumeHygieneTool.validate({ raw_volume_usd: "135700000", raw_tx_count: "178300000", wash_test_share_pct: "89" }).value.wash_test_share_pct === 89);

// hand fixture: 135700000 * 0.11 = 14927000; 178300000 * 0.11 = 19613000; ratio 9.09 (wash_heavy)
const r = volumeHygiene(base);
ok("adjusted_volume 14927000", r.adjusted_volume === 14927000);
ok("adjusted_tx 19613000", r.adjusted_tx === 19613000);
ok("inflation_ratio 9.09", r.inflation_ratio === 9.09);
ok("fixture verdict wash_heavy", r.verdict === "wash_heavy");
ok("headline includes slug", r.headline.includes("x402-volume-hygiene") || r.headline.includes("wash_heavy"));
ok("money_note cites Artemis precedent", r.money_note.includes("Artemis") && r.money_note.includes("$135.7M") && r.money_note.includes("$15.0M"));

// verdict branches
const clean = volumeHygiene({ ...base, wash_test_share_pct: 5 });
ok("clean verdict", clean.verdict === "clean");
ok("clean adjusted math", clean.adjusted_volume === r2(135700000 * 0.95) && clean.inflation_ratio === 1.05);
ok("clean headline", clean.headline.startsWith("clean"));

const inflated = volumeHygiene({ ...base, wash_test_share_pct: 40 });
ok("inflated verdict", inflated.verdict === "inflated");
ok("inflated adjusted math", inflated.adjusted_volume === r2(135700000 * 0.6));

const washHeavy = volumeHygiene({ ...base, wash_test_share_pct: 40.5 });
ok("wash_heavy boundary", washHeavy.verdict === "wash_heavy");

// verdict helper boundaries
ok("share 0 clean", volumeVerdict(0) === "clean");
ok("share 10 clean", volumeVerdict(10) === "clean");
ok("share 10.5 inflated", volumeVerdict(10.5) === "inflated");
ok("share 40 inflated", volumeVerdict(40) === "inflated");
ok("share 40.1 wash_heavy", volumeVerdict(40.1) === "wash_heavy");
ok("share 100 wash_heavy", volumeVerdict(100) === "wash_heavy");

// share bounds: 0 = no filtering
const zeroShare = volumeHygiene({ ...base, wash_test_share_pct: 0 });
ok("share 0 adjusted = raw", zeroShare.adjusted_volume === 135700000 && zeroShare.adjusted_tx === 178300000);
ok("share 0 ratio 1", zeroShare.inflation_ratio === 1);
ok("share 0 verdict clean", zeroShare.verdict === "clean");

// share 100: adjusted rounds to 0, ratio uncountable -> raw volume, schema stays numeric
const fullShare = volumeHygiene({ ...base, wash_test_share_pct: 100 });
ok("share 100 adjusted_volume 0", fullShare.adjusted_volume === 0);
ok("share 100 adjusted_tx 0", fullShare.adjusted_tx === 0);
ok("share 100 ratio = raw (uncountable)", fullShare.inflation_ratio === 135700000);
ok("share 100 ratio is a number", typeof fullShare.inflation_ratio === "number");
ok("share 100 verdict wash_heavy", fullShare.verdict === "wash_heavy");
ok("share 100 headline notes uncountable", fullShare.headline.includes("uncountable"));

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(volumeHygieneTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in volumeHygieneTool.outputExample));
ok("outputExample numbers are numbers", ["raw_volume_usd", "raw_tx_count", "wash_test_share_pct", "adjusted_volume", "adjusted_tx", "inflation_ratio"].every((k) => typeof volumeHygieneTool.outputExample[k] === "number"));
const exampleRun = await volumeHygieneTool.run(volumeHygieneTool.validate(volumeHygieneTool.exampleQuery).value);
ok("example run matches outputExample", schemaKeys.every((k) => exampleRun[k] === volumeHygieneTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

// r2 helper re-declared for inline expectations
function r2(x) { return Math.round(x * 100) / 100; }

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
