// tests-x402/test-sandbox-fit.mjs — offline checks
import { sandboxFitTool } from "../api/_lib/x402tools/x402-sandbox-fit.mjs";

const t = sandboxFitTool;
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-sandbox-fit");
ok("path", t.path === "/api/x402/x402-sandbox-fit");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc", t.description.includes("x402-sandbox-fit") && t.description.length <= 500 && t.description.endsWith("Deterministic math, no account, $0.002 on Base."));
ok("exampleQuery strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery covers required", t.required.every((k) => t.exampleQuery[k] !== undefined));
ok("validate ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("burn 12", res.mainnet_burn_month_usd === 12);
ok("setup 240", res.setup_usd === 240);
ok("sandbox month cost 50", res.sandbox_month_cost_usd === 50);
ok("incident savings 50", res.incident_savings_month_usd === 50);
ok("savings 62", res.savings_month_usd === 62);
ok("smoke_only verdict", res.verdict === "smoke_only");
ok("formula_note", typeof res.formula_note === "string" && res.formula_note.includes("setup_usd/6"));
ok("use_sandbox verdict", t.run({ test_calls_day: 2000, price_usdc: 0.002, sandbox_setup_hours: 4, hourly_rate_usd: 60, sandbox_cost_month_usd: 10, mainnet_bug_cost_usd: 50, expected_bugs_month: 2 }).verdict === "use_sandbox");
ok("mainnet_ok verdict", t.run({ test_calls_day: 10, price_usdc: 0.002, sandbox_setup_hours: 4, hourly_rate_usd: 60, sandbox_cost_month_usd: 10, mainnet_bug_cost_usd: 50, expected_bugs_month: 0 }).verdict === "mainnet_ok");
ok("boundary exactly 2x is use_sandbox", t.run({ test_calls_day: 4000, price_usdc: 0.002, sandbox_setup_hours: 0, hourly_rate_usd: 0, sandbox_cost_month_usd: 120, mainnet_bug_cost_usd: 0, expected_bugs_month: 0 }).verdict === "use_sandbox");
ok("boundary just under 2x is smoke_only", t.run({ test_calls_day: 3999, price_usdc: 0.002, sandbox_setup_hours: 0, hourly_rate_usd: 0, sandbox_cost_month_usd: 120, mainnet_bug_cost_usd: 0, expected_bugs_month: 0 }).verdict === "smoke_only");
ok("boundary exactly 1x is smoke_only", t.run({ test_calls_day: 2000, price_usdc: 0.002, sandbox_setup_hours: 0, hourly_rate_usd: 0, sandbox_cost_month_usd: 120, mainnet_bug_cost_usd: 0, expected_bugs_month: 0 }).verdict === "smoke_only");
ok("zero burn stays mainnet_ok", t.run({ test_calls_day: 0, price_usdc: 0, sandbox_setup_hours: 10, hourly_rate_usd: 80, sandbox_cost_month_usd: 20, mainnet_bug_cost_usd: 10, expected_bugs_month: 0 }).verdict === "mainnet_ok");
ok("fractional hours accepted", t.run({ test_calls_day: 200, price_usdc: 0.002, sandbox_setup_hours: 2.5, hourly_rate_usd: 60, sandbox_cost_month_usd: 10, mainnet_bug_cost_usd: 50, expected_bugs_month: 1 }).setup_usd === 150);
ok("bad price rejected", t.validate({ test_calls_day: 1, price_usdc: -0.01, sandbox_setup_hours: 0, hourly_rate_usd: 0, sandbox_cost_month_usd: 0, mainnet_bug_cost_usd: 0, expected_bugs_month: 0 }).ok === false);
ok("non-integer test_calls_day rejected", t.validate({ test_calls_day: 1.5, price_usdc: 0.002, sandbox_setup_hours: 0, hourly_rate_usd: 0, sandbox_cost_month_usd: 0, mainnet_bug_cost_usd: 0, expected_bugs_month: 0 }).ok === false);
ok("non-integer expected_bugs_month rejected", t.validate({ test_calls_day: 1, price_usdc: 0.002, sandbox_setup_hours: 0, hourly_rate_usd: 0, sandbox_cost_month_usd: 0, mainnet_bug_cost_usd: 0, expected_bugs_month: 0.5 }).ok === false);
ok("negative hours rejected", t.validate({ test_calls_day: 1, price_usdc: 0.002, sandbox_setup_hours: -1, hourly_rate_usd: 0, sandbox_cost_month_usd: 0, mainnet_bug_cost_usd: 0, expected_bugs_month: 0 }).ok === false);
ok("run throws on invalid", (() => { try { t.run({}); return false; } catch { return true; } })());
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
