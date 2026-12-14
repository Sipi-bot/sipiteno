// tests-x402/test-session-replay-cost.mjs — offline checks for x402-session-replay-cost
import { sessionReplayCost, sessionReplayCostTool } from "../api/_lib/x402tools/x402-session-replay-cost.mjs";

const base = {
  sessions_per_month: 400000,
  recorded_pct: 95,
  cost_per_1k_sessions_usd: 0.5,
  retention_months: 12,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", sessionReplayCostTool.slug === "x402-session-replay-cost");
ok("path", sessionReplayCostTool.path === "/api/x402/x402-session-replay-cost");
ok("method", sessionReplayCostTool.method === "GET");
ok("priceAtomic", sessionReplayCostTool.priceAtomic === 2000);
ok("priceLabel", sessionReplayCostTool.priceLabel === "0.002");
ok("serviceName set", typeof sessionReplayCostTool.serviceName === "string" && sessionReplayCostTool.serviceName.length > 3);
ok("tags array", Array.isArray(sessionReplayCostTool.tags) && sessionReplayCostTool.tags.includes("agent-tools"));
ok("description length <= 500", sessionReplayCostTool.description.length <= 500);
ok("description has slug", sessionReplayCostTool.description.includes("x402-session-replay-cost"));
ok("description has verdicts", sessionReplayCostTool.description.includes("sample_replays") && sessionReplayCostTool.description.includes("shorten_retention") && sessionReplayCostTool.description.includes("record_ok"));
ok("required four", sessionReplayCostTool.required.length === 4 && sessionReplayCostTool.required.includes("sessions_per_month") && sessionReplayCostTool.required.includes("recorded_pct") && sessionReplayCostTool.required.includes("cost_per_1k_sessions_usd") && sessionReplayCostTool.required.includes("retention_months"));
ok("exampleQuery all strings", Object.values(sessionReplayCostTool.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery covers required", sessionReplayCostTool.required.every((k) => k in sessionReplayCostTool.exampleQuery));

// validate errors
ok("missing sessions", sessionReplayCostTool.validate({}).error === "SESSIONS_PER_MONTH_INVALID (integer >= 100)");
ok("sessions zero", sessionReplayCostTool.validate({ ...base, sessions_per_month: 0 }).error === "SESSIONS_PER_MONTH_INVALID (integer >= 100)");
ok("sessions negative", sessionReplayCostTool.validate({ ...base, sessions_per_month: -5 }).error === "SESSIONS_PER_MONTH_INVALID (integer >= 100)");
ok("sessions below floor", sessionReplayCostTool.validate({ ...base, sessions_per_month: 99 }).error === "SESSIONS_PER_MONTH_INVALID (integer >= 100)");
ok("sessions non-integer", sessionReplayCostTool.validate({ ...base, sessions_per_month: 400.5 }).error === "SESSIONS_PER_MONTH_INVALID (integer >= 100)");
ok("missing recorded_pct", sessionReplayCostTool.validate({ sessions_per_month: 400000 }).error === "RECORDED_PCT_INVALID (number 0..100)");
ok("recorded_pct negative", sessionReplayCostTool.validate({ ...base, recorded_pct: -1 }).error === "RECORDED_PCT_INVALID (number 0..100)");
ok("recorded_pct over 100", sessionReplayCostTool.validate({ ...base, recorded_pct: 101 }).error === "RECORDED_PCT_INVALID (number 0..100)");
ok("missing cost_per_1k", sessionReplayCostTool.validate({ sessions_per_month: 400000, recorded_pct: 95 }).error === "COST_PER_1K_SESSIONS_USD_INVALID (positive number)");
ok("cost_per_1k zero", sessionReplayCostTool.validate({ ...base, cost_per_1k_sessions_usd: 0 }).error === "COST_PER_1K_SESSIONS_USD_INVALID (positive number)");
ok("cost_per_1k negative", sessionReplayCostTool.validate({ ...base, cost_per_1k_sessions_usd: -0.5 }).error === "COST_PER_1K_SESSIONS_USD_INVALID (positive number)");
ok("missing retention", sessionReplayCostTool.validate({ sessions_per_month: 400000, recorded_pct: 95, cost_per_1k_sessions_usd: 0.5 }).error === "RETENTION_MONTHS_INVALID (integer 1..36)");
ok("retention zero", sessionReplayCostTool.validate({ ...base, retention_months: 0 }).error === "RETENTION_MONTHS_INVALID (integer 1..36)");
ok("retention over 36", sessionReplayCostTool.validate({ ...base, retention_months: 37 }).error === "RETENTION_MONTHS_INVALID (integer 1..36)");
ok("retention non-integer", sessionReplayCostTool.validate({ ...base, retention_months: 6.5 }).error === "RETENTION_MONTHS_INVALID (integer 1..36)");
ok("storage mb negative", sessionReplayCostTool.validate({ ...base, storage_per_session_mb: -1 }).error === "STORAGE_PER_SESSION_MB_INVALID (number >= 0)");
ok("storage price negative", sessionReplayCostTool.validate({ ...base, storage_price_per_gb_usd: -0.01 }).error === "STORAGE_PRICE_PER_GB_USD_INVALID (number >= 0)");
ok("valid passes", sessionReplayCostTool.validate(base).ok === true);
ok("strings coerced", sessionReplayCostTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.sessions_per_month === 400000);

// defaults
const defaults = sessionReplayCostTool.validate({ sessions_per_month: "400000", recorded_pct: "95", cost_per_1k_sessions_usd: "0.5", retention_months: "12" }).value;
ok("default storage mb 2", defaults.storage_per_session_mb === 2);
ok("default storage price 0.023", defaults.storage_price_per_gb_usd === 0.023);

// hand fixture (exampleQuery): 400k sessions at 95% -> 380000 recorded;
// capture 380000/1000*0.5 = 190; storage 380000*2/1024*12 = 8906.25 GB;
// carry 8906.25*0.023 = 204.84; total 394.84; full capture 415.63; saving 5
const r = sessionReplayCost(sessionReplayCostTool.validate(base).value);
ok("recorded_sessions 380000", r.recorded_sessions === 380000);
ok("capture_cost_usd 190", r.capture_cost_usd === 190);
ok("storage_gb 8906.25", r.storage_gb === 8906.25);
ok("storage_carry_usd 204.84", r.storage_carry_usd === 204.84);
ok("total_monthly_usd 394.84", r.total_monthly_usd === 394.84);
ok("full_capture_alternative_usd 415.63", r.full_capture_alternative_usd === 415.63);
ok("sampled_saving_pct 5", r.sampled_saving_pct === 5);
ok("fixture verdict sample_replays", r.verdict === "sample_replays");
ok("headline mentions 394.84", r.headline.includes("394.84"));
ok("headline mentions 415.63", r.headline.includes("415.63"));
ok("money_note expensive default", r.money_note.includes("expensive default"));

// sample_replays boundary: pct 90 exactly + total > 100 -> sample_replays; pct 89 -> record_ok
const pct90 = sessionReplayCost(sessionReplayCostTool.validate({ sessions_per_month: 100000, recorded_pct: 90, cost_per_1k_sessions_usd: 1.5, retention_months: 1 }).value);
ok("pct90 verdict sample_replays", pct90.verdict === "sample_replays");
ok("pct90 total 139.04", pct90.total_monthly_usd === 139.04);
const pct89 = sessionReplayCost(sessionReplayCostTool.validate({ sessions_per_month: 100000, recorded_pct: 89, cost_per_1k_sessions_usd: 1.5, retention_months: 1 }).value);
ok("pct89 verdict record_ok", pct89.verdict === "record_ok");

// total > 100 threshold: pct 90 but total 94.04 <= 100 -> not sample_replays
const totalEdge = sessionReplayCost(sessionReplayCostTool.validate({ sessions_per_month: 100000, recorded_pct: 90, cost_per_1k_sessions_usd: 1, retention_months: 1 }).value);
ok("total <= 100 not sample_replays", totalEdge.verdict === "record_ok");
ok("totalEdge total 94.04", totalEdge.total_monthly_usd === 94.04);

// storage math: 1M sessions at 100%, mb 5, price 0.01, retention 6 ->
// capture 500; gb 1000000*5/1024*6 = 29296.88; carry 292.97; total 792.97
const storage = sessionReplayCost(sessionReplayCostTool.validate({ sessions_per_month: 1000000, recorded_pct: 100, cost_per_1k_sessions_usd: 0.5, retention_months: 6, storage_per_session_mb: 5, storage_price_per_gb_usd: 0.01 }).value);
ok("storage recorded 1000000", storage.recorded_sessions === 1000000);
ok("storage capture 500", storage.capture_cost_usd === 500);
ok("storage gb 29296.88", storage.storage_gb === 29296.88);
ok("storage carry 292.97", storage.storage_carry_usd === 292.97);
ok("storage total 792.97", storage.total_monthly_usd === 792.97);

// sampled_saving_pct edge: recorded_pct 100 -> saving 0, total equals full alternative
ok("recorded 100 saving 0", storage.sampled_saving_pct === 0);
ok("recorded 100 total equals full", storage.total_monthly_usd === storage.full_capture_alternative_usd);

// shorten_retention branch: pct 50 keeps total low; retention 7 + carry 62.89 > 50 -> shorten_retention
const shorten = sessionReplayCost(sessionReplayCostTool.validate({ sessions_per_month: 100000, recorded_pct: 50, cost_per_1k_sessions_usd: 0.1, retention_months: 7, storage_per_session_mb: 8 }).value);
ok("shorten gb 2734.38", shorten.storage_gb === 2734.38);
ok("shorten carry 62.89", shorten.storage_carry_usd === 62.89);
ok("shorten total 67.89", shorten.total_monthly_usd === 67.89);
ok("shorten verdict shorten_retention", shorten.verdict === "shorten_retention");
ok("shorten money_note dead weight", shorten.money_note.includes("dead weight"));
ok("shorten headline mentions 62.89", shorten.headline.includes("62.89"));

// retention boundary: same inputs at retention 6 (carry 53.91 > 50 but window not > 6) -> record_ok
const keep6 = sessionReplayCost(sessionReplayCostTool.validate({ sessions_per_month: 100000, recorded_pct: 50, cost_per_1k_sessions_usd: 0.1, retention_months: 6, storage_per_session_mb: 8 }).value);
ok("keep6 verdict record_ok", keep6.verdict === "record_ok");
ok("keep6 carry 53.91", keep6.storage_carry_usd === 53.91);

// record_ok branch: small scale -> total 0.07, cheap
const small = sessionReplayCost(sessionReplayCostTool.validate({ sessions_per_month: 1000, recorded_pct: 50, cost_per_1k_sessions_usd: 0.1, retention_months: 1 }).value);
ok("small recorded 500", small.recorded_sessions === 500);
ok("small capture 0.05", small.capture_cost_usd === 0.05);
ok("small gb 0.98", small.storage_gb === 0.98);
ok("small carry 0.02", small.storage_carry_usd === 0.02);
ok("small total 0.07", small.total_monthly_usd === 0.07);
ok("small verdict record_ok", small.verdict === "record_ok");
ok("small money_note priced sanely", small.money_note.includes("insight per dollar"));

// rounding fixture: 123456 sessions, 33% -> 40740 recorded; capture 15.07;
// gb 40740*2.5/1024*7 = 696.24; carry 696.24*0.019 = 13.23; total 28.30;
// full: capture 45.68, gb 2109.84, carry 40.09, total 85.77; saving 67
const rounding = sessionReplayCost(sessionReplayCostTool.validate({ sessions_per_month: 123456, recorded_pct: 33, cost_per_1k_sessions_usd: 0.37, retention_months: 7, storage_per_session_mb: 2.5, storage_price_per_gb_usd: 0.019 }).value);
ok("rounding recorded 40740", rounding.recorded_sessions === 40740);
ok("rounding capture 15.07", rounding.capture_cost_usd === 15.07);
ok("rounding gb 696.24", rounding.storage_gb === 696.24);
ok("rounding carry 13.23", rounding.storage_carry_usd === 13.23);
ok("rounding total 28.30", rounding.total_monthly_usd === 28.3);
ok("rounding full total 85.77", rounding.full_capture_alternative_usd === 85.77);
ok("rounding saving 67", rounding.sampled_saving_pct === 67);
ok("rounding verdict record_ok", rounding.verdict === "record_ok");

// determinism + purity: same input twice, byte-identical JSON, all numbers finite
const runA = await sessionReplayCostTool.run(sessionReplayCostTool.validate(base).value);
const runB = await sessionReplayCostTool.run(sessionReplayCostTool.validate(base).value);
ok("deterministic run", JSON.stringify(runA) === JSON.stringify(runB));
ok("all numeric fields finite", ["recorded_sessions", "capture_cost_usd", "storage_gb", "storage_carry_usd", "total_monthly_usd", "full_capture_alternative_usd", "sampled_saving_pct"].every((k) => Number.isFinite(runA[k])));
ok("money fields have <= 2 decimals", [runA.capture_cost_usd, runA.storage_carry_usd, runA.total_monthly_usd, runA.full_capture_alternative_usd].every((x) => Math.round(x * 100) === x * 100));

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(sessionReplayCostTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in sessionReplayCostTool.outputExample));
ok("schema required all present in outputExample", sessionReplayCostTool.outputSchema.required.every((k) => k in sessionReplayCostTool.outputExample));
ok("outputExample numbers are numbers", schemaKeys.filter((k) => k !== "verdict" && k !== "money_note" && k !== "headline" && k !== "action").every((k) => typeof sessionReplayCostTool.outputExample[k] === "number"));
const exampleRun = await sessionReplayCostTool.run(sessionReplayCostTool.validate(sessionReplayCostTool.exampleQuery).value);
ok("example run matches outputExample exactly", JSON.stringify(exampleRun) === JSON.stringify(sessionReplayCostTool.outputExample));
ok("example run verdict sample_replays", exampleRun.verdict === "sample_replays");
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`PASS: ${pass} FAIL: ${fail}`);
process.exit(fail ? 1 : 0);
