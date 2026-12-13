// tests-x402/test-cart-abandonment-recovery.mjs — offline checks for x402-cart-abandonment-recovery
import { cartRecovery, recoveryVerdict, cartRecoveryTool } from "../api/_lib/x402tools/x402-cart-abandonment-recovery.mjs";

const base = {
  abandoned_carts_per_month: 300,
  avg_cart_usd: 85,
  recovery_rate_pct: 12,
  incentive_pct: 10,
  flow_cost_usd: 15,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", cartRecoveryTool.slug === "x402-cart-abandonment-recovery");
ok("path", cartRecoveryTool.path === "/api/x402/x402-cart-abandonment-recovery");
ok("priceAtomic", cartRecoveryTool.priceAtomic === 2000);
ok("priceLabel", cartRecoveryTool.priceLabel === "0.002");
ok("serviceName", cartRecoveryTool.serviceName === "Sipiteno Cart Abandonment Recovery Math");
ok("tags", cartRecoveryTool.tags.includes("agent-tools") && cartRecoveryTool.tags.includes("microsaas-analog"));
ok("description length <= 500", cartRecoveryTool.description.length <= 500);
ok("description has slug", cartRecoveryTool.description.includes("x402-cart-abandonment-recovery"));
ok("required three", cartRecoveryTool.required.length === 3 && cartRecoveryTool.required.includes("recovery_rate_pct"));
ok("exampleQuery all strings", Object.values(cartRecoveryTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing carts", cartRecoveryTool.validate({}).error === "ABANDONED_CARTS_PER_MONTH_REQUIRED");
ok("blank carts", cartRecoveryTool.validate({ abandoned_carts_per_month: " " }).error === "ABANDONED_CARTS_PER_MONTH_REQUIRED");
ok("zero carts", cartRecoveryTool.validate({ ...base, abandoned_carts_per_month: 0 }).error === "ABANDONED_CARTS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("negative carts", cartRecoveryTool.validate({ ...base, abandoned_carts_per_month: -3 }).error === "ABANDONED_CARTS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("fractional carts", cartRecoveryTool.validate({ ...base, abandoned_carts_per_month: 2.5 }).error === "ABANDONED_CARTS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("missing avg_cart", cartRecoveryTool.validate({ abandoned_carts_per_month: 10 }).error === "AVG_CART_USD_REQUIRED");
ok("avg_cart zero", cartRecoveryTool.validate({ ...base, avg_cart_usd: 0 }).error === "AVG_CART_USD_INVALID (POSITIVE NUMBER)");
ok("avg_cart negative", cartRecoveryTool.validate({ ...base, avg_cart_usd: -5 }).error === "AVG_CART_USD_INVALID (POSITIVE NUMBER)");
ok("missing rate", cartRecoveryTool.validate({ abandoned_carts_per_month: 10, avg_cart_usd: 50 }).error === "RECOVERY_RATE_PCT_REQUIRED");
ok("rate negative", cartRecoveryTool.validate({ ...base, recovery_rate_pct: -1 }).error === "RECOVERY_RATE_PCT_INVALID (NUMBER 0-100)");
ok("rate over 100", cartRecoveryTool.validate({ ...base, recovery_rate_pct: 100.5 }).error === "RECOVERY_RATE_PCT_INVALID (NUMBER 0-100)");
ok("rate over 100 integer", cartRecoveryTool.validate({ ...base, recovery_rate_pct: 120 }).error === "RECOVERY_RATE_PCT_INVALID (NUMBER 0-100)");
ok("incentive over 100", cartRecoveryTool.validate({ ...base, incentive_pct: 101 }).error === "INCENTIVE_PCT_INVALID (NUMBER 0-100)");
ok("flow_cost negative", cartRecoveryTool.validate({ ...base, flow_cost_usd: -1 }).error === "FLOW_COST_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("valid passes", cartRecoveryTool.validate(base).ok === true);
ok("strings coerced", cartRecoveryTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.abandoned_carts_per_month === 300);

// defaults
const defaults = cartRecoveryTool.validate({ abandoned_carts_per_month: "50", avg_cart_usd: "40", recovery_rate_pct: "20" }).value;
ok("default incentive 10", defaults.incentive_pct === 10);
ok("default flow_cost 15", defaults.flow_cost_usd === 15);

// hand fixture: floor(300*12/100)=36 -> gross 3060; incentive 306; net 3060-306-15=2739; per cart 9.13
const r = cartRecovery(base);
ok("recovered 36", r.recovered === 36);
ok("gross 3060", r.gross_usd === 3060);
ok("incentive_cost 306", r.incentive_cost_usd === 306);
ok("net 2739", r.net_usd === 2739);
ok("per_cart_net 9.13", r.per_cart_net === 9.13);
ok("fixture verdict run_recovery", r.verdict === "run_recovery");
ok("headline mentions 9.1300", r.headline.includes("9.1300"));
ok("money_note earned left at checkout", r.money_note.includes("left at checkout"));

// floor math: 101 carts at 12.5% -> 12.625 -> 12 recovered
const floored = cartRecovery({ ...base, abandoned_carts_per_month: 101, recovery_rate_pct: 12.5 });
ok("floor 12.625 -> 12", floored.recovered === 12);
ok("floor gross 1020", floored.gross_usd === 1020);

// zero recovered: rate 0 -> gross 0, net -15 -> kill_incentive
const zero = cartRecovery({ ...base, recovery_rate_pct: 0 });
ok("rate 0 recovers 0", zero.recovered === 0);
ok("rate 0 gross 0", zero.gross_usd === 0);
ok("rate 0 net -15", zero.net_usd === -15);
ok("rate 0 verdict kill_incentive", zero.verdict === "kill_incentive");
ok("rate 0 money_note dead margin", zero.money_note.includes("dead margin"));

// kill branch with volume: huge incentive eats everything
const killed = cartRecovery({ ...base, incentive_pct: 100, flow_cost_usd: 100 });
ok("incentive 100 net negative", killed.net_usd < 0);
ok("killed verdict kill_incentive", killed.verdict === "kill_incentive");

// margin_tight: net positive but per_cart_net < 1
const tight = cartRecovery({ ...base, abandoned_carts_per_month: 5000, recovery_rate_pct: 1, incentive_pct: 20, flow_cost_usd: 25 });
// recovered = 50, gross = 4250, incentive = 850, net = 3375 -> per cart 0.675
ok("tight net 3375", tight.net_usd === 3375);
ok("tight per_cart_net 0.675", tight.per_cart_net === 0.675);
ok("tight verdict margin_tight", tight.verdict === "margin_tight");
ok("tight money_note eating margin", tight.money_note.includes("eating almost everything"));

// verdict boundaries
ok("net 0 kill", recoveryVerdict(0, 5) === "kill_incentive");
ok("per_cart 1 run", recoveryVerdict(100, 1) === "run_recovery");
ok("per_cart 0.999 tight", recoveryVerdict(100, 0.9999) === "margin_tight");

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(cartRecoveryTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in cartRecoveryTool.outputExample));
ok("outputExample numbers are numbers", ["recovered", "gross_usd", "incentive_cost_usd", "net_usd", "per_cart_net"].every((k) => typeof cartRecoveryTool.outputExample[k] === "number"));
const exampleRun = await cartRecoveryTool.run(cartRecoveryTool.validate(cartRecoveryTool.exampleQuery).value);
ok("example run matches outputExample", ["recovered", "gross_usd", "incentive_cost_usd", "net_usd", "per_cart_net", "verdict"].every((k) => exampleRun[k] === cartRecoveryTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
