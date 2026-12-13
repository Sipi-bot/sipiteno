// tests-x402/test-keyless-roi.mjs — offline checks for x402-keyless-roi
import { roiStats, buildKeylessRoi, keylessRoiTool } from "../api/_lib/x402tools/x402-keyless-roi.mjs";

const base = {
  current_paid_customers: "120",
  onboarding_minutes_per_customer: "15",
  support_tickets_per_month: "40",
  minutes_per_ticket: "20",
  churn_pct_from_onboarding: "2",
  arpu_usd: "29",
  x402_setup_hours: "4",
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", keylessRoiTool.slug === "x402-keyless-roi");
ok("priceAtomic", keylessRoiTool.priceAtomic === 2000);
ok("priceLabel", keylessRoiTool.priceLabel === "0.002");
ok("description length", keylessRoiTool.description.length <= 450);
ok("description has slug", keylessRoiTool.description.includes("x402-keyless-roi"));
ok("required present", Array.isArray(keylessRoiTool.required) && keylessRoiTool.required.length >= 4);
ok("exampleQuery all strings", Object.values(keylessRoiTool.exampleQuery).every((x) => typeof x === "string"));

// outputExample satisfies outputSchema types (no nulls, no missing required)
const schemaOk = (() => {
  const { outputExample: ex, outputSchema: sc } = keylessRoiTool;
  for (const [k, p] of Object.entries(sc.properties)) {
    const v = ex[k];
    if (p.type === "string" && typeof v !== "string") return false;
    if (p.type === "number" && (typeof v !== "number" || Number.isNaN(v))) return false;
    if (p.type === "array" && (!Array.isArray(v) || !v.every((i) => typeof i === typeof (p.items?.type === "string" ? "" : i)))) return false;
    if (v === null) return false;
  }
  return sc.required.every((k) => ex[k] !== undefined);
})();
ok("outputExample matches outputSchema", schemaOk);

// validate errors
ok("missing customers", keylessRoiTool.validate({ ...base, current_paid_customers: undefined }).error === "CURRENT_PAID_CUSTOMERS_REQUIRED");
ok("customers zero", keylessRoiTool.validate({ ...base, current_paid_customers: "0" }).error === "CURRENT_PAID_CUSTOMERS_INVALID (integer >= 1)");
ok("customers negative", keylessRoiTool.validate({ ...base, current_paid_customers: "-3" }).error === "CURRENT_PAID_CUSTOMERS_INVALID (integer >= 1)");
ok("customers fractional", keylessRoiTool.validate({ ...base, current_paid_customers: "2.5" }).error === "CURRENT_PAID_CUSTOMERS_INVALID (integer >= 1)");
ok("missing onboarding", keylessRoiTool.validate({ ...base, onboarding_minutes_per_customer: undefined }).error === "ONBOARDING_MINUTES_REQUIRED");
ok("onboarding zero", keylessRoiTool.validate({ ...base, onboarding_minutes_per_customer: "0" }).error === "ONBOARDING_MINUTES_INVALID (positive number)");
ok("tickets negative", keylessRoiTool.validate({ ...base, support_tickets_per_month: "-1" }).error === "SUPPORT_TICKETS_INVALID (integer >= 0)");
ok("tickets non-numeric", keylessRoiTool.validate({ ...base, support_tickets_per_month: "lots" }).error === "SUPPORT_TICKETS_INVALID (integer >= 0)");
ok("missing arpu", keylessRoiTool.validate({ ...base, arpu_usd: undefined }).error === "ARPU_REQUIRED");
ok("arpu zero", keylessRoiTool.validate({ ...base, arpu_usd: "0" }).error === "ARPU_INVALID (positive number)");
ok("per-ticket zero", keylessRoiTool.validate({ ...base, minutes_per_ticket: "0" }).error === "MINUTES_PER_TICKET_INVALID (positive number)");
ok("churn negative", keylessRoiTool.validate({ ...base, churn_pct_from_onboarding: "-2" }).error === "CHURN_PCT_INVALID (non-negative number)");
ok("setup negative", keylessRoiTool.validate({ ...base, x402_setup_hours: "-1" }).error === "SETUP_HOURS_INVALID (non-negative number)");
const valid = keylessRoiTool.validate(base);
ok("valid passes", valid.ok === true);
ok("value coerced + defaults", valid.value.current_paid_customers === 120 && valid.value.minutes_per_ticket === 20 && valid.value.churn_pct_from_onboarding === 2 && valid.value.x402_setup_hours === 4);

// verdict branches
ok("switch_now example", keylessRoiTool.validate(base).ok && roiStats(valid.value).verdict === "switch_now");
ok("breakeven crafted", roiStats({ current_paid_customers: 1, onboarding_minutes_per_customer: 60, support_tickets_per_month: 0, churn_pct_from_onboarding: 0, arpu_usd: 10, x402_setup_hours: 1 }).verdict === "breakeven");
ok("breakeven within 1", roiStats({ current_paid_customers: 1, onboarding_minutes_per_customer: 60, support_tickets_per_month: 0, churn_pct_from_onboarding: 0, arpu_usd: 10, x402_setup_hours: 1.02 }).verdict === "breakeven");
ok("keep_keys crafted", roiStats({ current_paid_customers: 1, onboarding_minutes_per_customer: 6, support_tickets_per_month: 0, churn_pct_from_onboarding: 0, arpu_usd: 10, x402_setup_hours: 4 }).verdict === "keep_keys");

// arithmetic on a hand-computed fixture: 10x30/60=5h + 12x15/60=3h -> 8h;
// 8h x 50 = 400; churn 10 x 5% x 20 = 10; setup 2h x 50 = 100; net = 310
const fx = roiStats({ current_paid_customers: 10, onboarding_minutes_per_customer: 30, support_tickets_per_month: 12, minutes_per_ticket: 15, churn_pct_from_onboarding: 5, arpu_usd: 20, x402_setup_hours: 2 });
ok("fixture hours_saved", fx.hours_saved_per_month === 8);
ok("fixture usd_value_of_hours", fx.usd_value_of_hours === 400);
ok("fixture churn_recovered", fx.churn_recovered_usd === 10);
ok("fixture first_month_net", fx.first_month_net === 310);
ok("fixture ops_rate_usd", fx.ops_rate_usd === 50);
ok("fixture verdict", fx.verdict === "switch_now");

// build outputs
const r = buildKeylessRoi(valid.value);
ok("build verdict", r.verdict === "switch_now");
ok("breakdown lines", Array.isArray(r.breakdown_lines) && r.breakdown_lines.length === 6 && r.breakdown_lines.every((l) => typeof l === "string"));
ok("headline carries net", r.headline.includes(String(r.first_month_net)));

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
