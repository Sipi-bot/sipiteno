// tests-x402/test-canva-design-cost.mjs — offline checks for x402-canva-design-cost
import { canvaDesignCost, canvaVerdict, canvaDesignCostTool } from "../api/_lib/x402tools/x402-canva-design-cost.mjs";

const base = {
  assets_per_month: 40,
  designer_cost_per_asset_usd: 45,
  template_minutes_per_asset: 15,
  hourly_usd: 35,
  canva_subscription_usd: 13,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", canvaDesignCostTool.slug === "x402-canva-design-cost");
ok("path", canvaDesignCostTool.path === "/api/x402/x402-canva-design-cost");
ok("priceAtomic", canvaDesignCostTool.priceAtomic === 2000);
ok("priceLabel", canvaDesignCostTool.priceLabel === "0.002");
ok("description length <= 500", canvaDesignCostTool.description.length <= 500);
ok("description has slug", canvaDesignCostTool.description.includes("x402-canva-design-cost"));
ok("required pair", canvaDesignCostTool.required.length === 2 && canvaDesignCostTool.required.includes("assets_per_month") && canvaDesignCostTool.required.includes("designer_cost_per_asset_usd"));
ok("exampleQuery all strings", Object.values(canvaDesignCostTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing assets", canvaDesignCostTool.validate({}).error === "ASSETS_PER_MONTH_REQUIRED");
ok("blank assets", canvaDesignCostTool.validate({ assets_per_month: " " }).error === "ASSETS_PER_MONTH_REQUIRED");
ok("assets zero", canvaDesignCostTool.validate({ ...base, assets_per_month: 0 }).error === "ASSETS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("assets negative", canvaDesignCostTool.validate({ ...base, assets_per_month: -3 }).error === "ASSETS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("assets non-integer", canvaDesignCostTool.validate({ ...base, assets_per_month: 2.5 }).error === "ASSETS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("missing designer cost", canvaDesignCostTool.validate({ assets_per_month: 40 }).error === "DESIGNER_COST_PER_ASSET_USD_REQUIRED");
ok("designer cost zero", canvaDesignCostTool.validate({ ...base, designer_cost_per_asset_usd: 0 }).error === "DESIGNER_COST_PER_ASSET_USD_INVALID (POSITIVE NUMBER)");
ok("designer cost negative", canvaDesignCostTool.validate({ ...base, designer_cost_per_asset_usd: -45 }).error === "DESIGNER_COST_PER_ASSET_USD_INVALID (POSITIVE NUMBER)");
ok("minutes negative", canvaDesignCostTool.validate({ ...base, template_minutes_per_asset: -5 }).error === "TEMPLATE_MINUTES_PER_ASSET_INVALID (NON-NEGATIVE NUMBER)");
ok("hourly zero", canvaDesignCostTool.validate({ ...base, hourly_usd: 0 }).error === "HOURLY_USD_INVALID (POSITIVE NUMBER)");
ok("subscription negative", canvaDesignCostTool.validate({ ...base, canva_subscription_usd: -1 }).error === "CANVA_SUBSCRIPTION_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("valid passes", canvaDesignCostTool.validate(base).ok === true);
ok("strings coerced", canvaDesignCostTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.assets_per_month === 40);

// defaults
const defaults = canvaDesignCostTool.validate({ assets_per_month: "10", designer_cost_per_asset_usd: "50" }).value;
ok("default minutes 15", defaults.template_minutes_per_asset === 15);
ok("default hourly 35", defaults.hourly_usd === 35);
ok("default subscription 13", defaults.canva_subscription_usd === 13);

// hand fixture: designer 40*45 = 1800; templates r2(40*15/60)=10h -> 10*35+13 = 363;
// saving 1437; per_asset r4(363/40)=9.075 (use_templates)
const r = canvaDesignCost(base);
ok("designer_total 1800", r.designer_total === 1800);
ok("template_hours 10", r.template_hours === 10);
ok("template_total 363", r.template_total === 363);
ok("saving 1437", r.saving === 1437);
ok("per_asset 9.075", r.per_asset === 9.075);
ok("fixture verdict use_templates", r.verdict === "use_templates");
ok("headline mentions 1437", r.headline.includes("1437"));
ok("money_note per-asset fees", r.money_note.includes("per-asset design fees"));

// rounding: 37 assets * 41.33 = 1529.21; minutes 17 -> r2(37*17/60)=r2(10.483)=10.48 -> 10.48*35+13 = 379.8
const rounding = canvaDesignCost({ assets_per_month: 37, designer_cost_per_asset_usd: 41.33, template_minutes_per_asset: 17 });
ok("rounding designer_total", rounding.designer_total === 1529.21);
ok("rounding template_hours", rounding.template_hours === 10.48);
ok("rounding template_total", rounding.template_total === 379.8);
ok("rounding per_asset r4", rounding.per_asset === 10.2649);
ok("rounding saving r2", rounding.saving === 1149.41);

// hybrid branch: saving is positive but per-asset template cost is over half the designer quote
const hybrid = canvaDesignCost({ assets_per_month: 10, designer_cost_per_asset_usd: 20, template_minutes_per_asset: 30, hourly_usd: 35, canva_subscription_usd: 13 });
ok("hybrid saving positive", hybrid.saving > 0);
ok("hybrid verdict", hybrid.verdict === "hybrid_flow");
ok("hybrid money_note", hybrid.money_note.includes("hero"));

// hire_designer branch: templates cost more than the designer
const designer = canvaDesignCost({ assets_per_month: 2, designer_cost_per_asset_usd: 5, template_minutes_per_asset: 60, hourly_usd: 35, canva_subscription_usd: 13 });
ok("hire saving negative", designer.saving < 0);
ok("hire verdict", designer.verdict === "hire_designer");
ok("hire money_note", designer.money_note.includes("cheaper contract"));

// zero assets edge via direct compute (validate blocks it at the API edge)
const zero = canvaDesignCost({ ...base, assets_per_month: 0 });
ok("zero assets no NaN designer", zero.designer_total === 0);
ok("zero assets no NaN per_asset", Number.isFinite(zero.per_asset));
ok("zero assets hire verdict", zero.verdict === "hire_designer");

// verdict boundaries
ok("saving 0 hire", canvaVerdict(0, 1, 100) === "hire_designer");
ok("saving>0 per_asset == half hybrid", canvaVerdict(10, 50, 100) === "hybrid_flow");
ok("saving>0 per_asset just under half use_templates", canvaVerdict(10, 49.99, 100) === "use_templates");

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(canvaDesignCostTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in canvaDesignCostTool.outputExample));
ok("outputExample numbers are numbers", ["designer_total", "template_hours", "template_total", "saving", "per_asset"].every((k) => typeof canvaDesignCostTool.outputExample[k] === "number"));
const exampleRun = await canvaDesignCostTool.run(canvaDesignCostTool.validate(canvaDesignCostTool.exampleQuery).value);
ok("example run matches outputExample", ["designer_total", "template_hours", "template_total", "saving", "per_asset", "verdict"].every((k) => exampleRun[k] === canvaDesignCostTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
