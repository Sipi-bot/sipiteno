// tests-x402/test-fba-storage-fee.mjs — offline checks for x402-fba-storage-fee
import { fbaStorageFee, fbaVerdict, fbaAgedFlag, fbaStorageFeeTool } from "../api/_lib/x402tools/x402-fba-storage-fee.mjs";

const base = {
  units_stored: 3000,
  avg_unit_volume_cuft: 0.15,
  months_stored: 8,
  monthly_rate_per_cuft_usd: 0.78,
  aged_surcharge_per_unit_usd: 1.5,
  sell_through_units_month: 40,
  removal_fee_per_unit_usd: 0.5,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", fbaStorageFeeTool.slug === "x402-fba-storage-fee");
ok("path", fbaStorageFeeTool.path === "/api/x402/x402-fba-storage-fee");
ok("priceAtomic", fbaStorageFeeTool.priceAtomic === 2000);
ok("priceLabel", fbaStorageFeeTool.priceLabel === "0.002");
ok("description length <= 500", fbaStorageFeeTool.description.length <= 500);
ok("description has slug", fbaStorageFeeTool.description.includes("x402-fba-storage-fee"));
ok("required units_stored", fbaStorageFeeTool.required.length === 1 && fbaStorageFeeTool.required.includes("units_stored"));
ok("exampleQuery all strings", Object.values(fbaStorageFeeTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing units", fbaStorageFeeTool.validate({}).error === "UNITS_STORED_REQUIRED");
ok("blank units", fbaStorageFeeTool.validate({ units_stored: " " }).error === "UNITS_STORED_REQUIRED");
ok("units zero", fbaStorageFeeTool.validate({ ...base, units_stored: 0 }).error === "UNITS_STORED_INVALID (INTEGER >= 1)");
ok("units negative", fbaStorageFeeTool.validate({ ...base, units_stored: -3 }).error === "UNITS_STORED_INVALID (INTEGER >= 1)");
ok("units non-integer", fbaStorageFeeTool.validate({ ...base, units_stored: 2.5 }).error === "UNITS_STORED_INVALID (INTEGER >= 1)");
ok("volume zero", fbaStorageFeeTool.validate({ ...base, avg_unit_volume_cuft: 0 }).error === "AVG_UNIT_VOLUME_CUFT_INVALID (POSITIVE NUMBER)");
ok("months negative", fbaStorageFeeTool.validate({ ...base, months_stored: -1 }).error === "MONTHS_STORED_INVALID (NON-NEGATIVE NUMBER)");
ok("rate zero", fbaStorageFeeTool.validate({ ...base, monthly_rate_per_cuft_usd: 0 }).error === "MONTHLY_RATE_PER_CUFT_USD_INVALID (POSITIVE NUMBER)");
ok("surcharge negative", fbaStorageFeeTool.validate({ ...base, aged_surcharge_per_unit_usd: -1 }).error === "AGED_SURCHARGE_PER_UNIT_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("flow zero", fbaStorageFeeTool.validate({ ...base, sell_through_units_month: 0 }).error === "SELL_THROUGH_UNITS_MONTH_INVALID (POSITIVE NUMBER)");
ok("removal negative", fbaStorageFeeTool.validate({ ...base, removal_fee_per_unit_usd: -0.5 }).error === "REMOVAL_FEE_PER_UNIT_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("valid passes", fbaStorageFeeTool.validate(base).ok === true);
ok("strings coerced", fbaStorageFeeTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.units_stored === 3000);

// defaults
const defaults = fbaStorageFeeTool.validate({ units_stored: "100" }).value;
ok("default volume 0.15", defaults.avg_unit_volume_cuft === 0.15);
ok("default months 6", defaults.months_stored === 6);
ok("default rate 0.78", defaults.monthly_rate_per_cuft_usd === 0.78);
ok("default surcharge 1.5", defaults.aged_surcharge_per_unit_usd === 1.5);
ok("default flow 40", defaults.sell_through_units_month === 40);
ok("default removal 0.5", defaults.removal_fee_per_unit_usd === 0.5);
ok("months 0 kept, not defaulted", fbaStorageFeeTool.validate({ units_stored: 10, months_stored: 0 }).value.months_stored === 0);

// aged flag boundary: >180d means months_stored strictly over 6
ok("aged flag 6 false", fbaAgedFlag(6) === false);
ok("aged flag 6.5 true", fbaAgedFlag(6.5) === true);
ok("aged flag 7 true", fbaAgedFlag(7) === true);
ok("aged flag 0 false", fbaAgedFlag(0) === false);

// hand fixture: storage 3000*0.15*0.78 = 351; aged 3000 -> surcharge 4500;
// total 4851; flow 3000/40 = 75 months; removal 3000*0.5 = 1500 (liquidate_aged)
const r = fbaStorageFee(base);
ok("storage_monthly 351", r.storage_monthly_usd === 351);
ok("aged_units 3000", r.aged_units === 3000);
ok("aged_surcharge_monthly 4500", r.aged_surcharge_monthly === 4500);
ok("total_monthly 4851", r.total_monthly === 4851);
ok("sell_through_months 75", r.sell_through_months === 75);
ok("removal_now_cost 1500", r.removal_now_cost === 1500);
ok("fixture verdict liquidate_aged", r.verdict === "liquidate_aged");
ok("headline mentions 4851", r.headline.includes("4851"));
ok("money_note aged exit", r.money_note.includes("cheaper contract"));

// keep_selling: fresh lot, healthy flow
const keep = fbaStorageFee({ ...base, units_stored: 200, months_stored: 3 });
ok("keep storage 23.4", keep.storage_monthly_usd === 23.4);
ok("keep aged_units 0", keep.aged_units === 0);
ok("keep surcharge 0", keep.aged_surcharge_monthly === 0);
ok("keep total 23.4", keep.total_monthly === 23.4);
ok("keep sell_through 5", keep.sell_through_months === 5);
ok("keep verdict", keep.verdict === "keep_selling");
ok("keep money_note flow healthy", keep.money_note.includes("not the bottleneck"));

// volume_fix: no aged units but bill over 500 and slow flow (3000*0.25*0.78 = 585)
const volume = fbaStorageFee({ ...base, months_stored: 3, avg_unit_volume_cuft: 0.25 });
ok("volume_fix total over 500", volume.total_monthly > 500);
ok("volume_fix sell_through 75", volume.sell_through_months === 75);
ok("volume_fix verdict", volume.verdict === "volume_fix");
ok("volume_fix money_note", volume.money_note.includes("volume problem"));

// verdict boundaries
ok("aged + slow -> liquidate", fbaVerdict(10, 7, 100) === "liquidate_aged");
ok("aged boundary 6mo not liquidate", fbaVerdict(10, 6, 100) === "keep_selling");
ok("no aged slow big bill -> volume_fix", fbaVerdict(0, 5, 600) === "volume_fix");
ok("big bill fast flow -> keep_selling", fbaVerdict(0, 4, 600) === "keep_selling");
ok("small bill slow flow -> keep_selling", fbaVerdict(0, 5, 400) === "keep_selling");
ok("aged fast flow big bill -> volume_fix branch skipped, keep", fbaVerdict(10, 4, 600) === "keep_selling");

// rounding: 333 units * 0.17 cuft * 0.63 = 35.6643 -> r2 35.66; months 8 -> surcharge 499.5; total r2(535.16)
const rounding = fbaStorageFee({ units_stored: 333, avg_unit_volume_cuft: 0.17, months_stored: 8, monthly_rate_per_cuft_usd: 0.63, sell_through_units_month: 50, removal_fee_per_unit_usd: 0.44 });
ok("rounding storage r2", rounding.storage_monthly_usd === 35.66);
ok("rounding surcharge r2", rounding.aged_surcharge_monthly === 499.5);
ok("rounding total r2", rounding.total_monthly === 535.16);
ok("rounding sell_through r2", rounding.sell_through_months === 6.66);
ok("rounding removal r2", rounding.removal_now_cost === 146.52);

// no NaN on degenerate flow via direct compute (validate blocks 0 at the API edge)
ok("zero flow no NaN months", Number.isFinite(fbaStorageFee({ ...base, sell_through_units_month: 0 }).sell_through_months));

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(fbaStorageFeeTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in fbaStorageFeeTool.outputExample));
ok("outputExample numbers are numbers", ["storage_monthly_usd", "aged_units", "aged_surcharge_monthly", "total_monthly", "sell_through_months", "removal_now_cost"].every((k) => typeof fbaStorageFeeTool.outputExample[k] === "number"));
const exampleRun = await fbaStorageFeeTool.run(fbaStorageFeeTool.validate(fbaStorageFeeTool.exampleQuery).value);
ok("example run matches outputExample", schemaKeys.filter((k) => k !== "money_note" && k !== "headline" && k !== "action").every((k) => exampleRun[k] === fbaStorageFeeTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
