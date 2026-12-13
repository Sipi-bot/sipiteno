// tests-x402/test-xrpl-trustline-cost.mjs — offline checks for x402-xrpl-trustline-cost
import { trustlineCost, trustlineVerdict, trustlineCostTool } from "../api/_lib/x402tools/x402-xrpl-trustline-cost.mjs";

const base = {
  trustlines_planned: 3,
  xrp_price_usd: 2.5,
  monthly_inbound_usd: 500,
  account_reserve_xrp: 1,
  owner_reserve_xrp: 0.2,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", trustlineCostTool.slug === "x402-xrpl-trustline-cost");
ok("priceAtomic", trustlineCostTool.priceAtomic === 2000);
ok("priceLabel", trustlineCostTool.priceLabel === "0.002");
ok("description length <= 450", trustlineCostTool.description.length <= 450);
ok("description has slug", trustlineCostTool.description.includes("x402-xrpl-trustline-cost"));
ok("required single", trustlineCostTool.required.length === 1 && trustlineCostTool.required[0] === "trustlines_planned");
ok("exampleQuery all strings", Object.values(trustlineCostTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing trustlines", trustlineCostTool.validate({}).error === "TRUSTLINES_PLANNED_REQUIRED");
ok("blank trustlines", trustlineCostTool.validate({ trustlines_planned: " " }).error === "TRUSTLINES_PLANNED_REQUIRED");
ok("trustlines zero", trustlineCostTool.validate({ ...base, trustlines_planned: 0 }).error === "TRUSTLINES_PLANNED_INVALID (INTEGER >= 1)");
ok("trustlines negative", trustlineCostTool.validate({ ...base, trustlines_planned: -2 }).error === "TRUSTLINES_PLANNED_INVALID (INTEGER >= 1)");
ok("trustlines non-integer", trustlineCostTool.validate({ ...base, trustlines_planned: 2.5 }).error === "TRUSTLINES_PLANNED_INVALID (INTEGER >= 1)");
ok("xrp_price zero", trustlineCostTool.validate({ ...base, xrp_price_usd: 0 }).error === "XRP_PRICE_USD_INVALID (POSITIVE NUMBER)");
ok("xrp_price negative", trustlineCostTool.validate({ ...base, xrp_price_usd: -1 }).error === "XRP_PRICE_USD_INVALID (POSITIVE NUMBER)");
ok("monthly negative", trustlineCostTool.validate({ ...base, monthly_inbound_usd: -5 }).error === "MONTHLY_INBOUND_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("account_reserve below 1", trustlineCostTool.validate({ ...base, account_reserve_xrp: 0.5 }).error === "ACCOUNT_RESERVE_XRP_INVALID (NUMBER >= 1)");
ok("owner_reserve negative", trustlineCostTool.validate({ ...base, owner_reserve_xrp: -0.1 }).error === "OWNER_RESERVE_XRP_INVALID (NON-NEGATIVE NUMBER)");
ok("valid passes", trustlineCostTool.validate(base).ok === true);
ok("strings coerced", trustlineCostTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.trustlines_planned === 3);

// defaults
const defaults = trustlineCostTool.validate({ trustlines_planned: "3" }).value;
ok("default xrp_price 2.5", defaults.xrp_price_usd === 2.5);
ok("default monthly 0", defaults.monthly_inbound_usd === 0);
ok("default account_reserve 1", defaults.account_reserve_xrp === 1);
ok("default owner_reserve 0.2", defaults.owner_reserve_xrp === 0.2);

// hand fixture: 1 + 3*0.2 = 1.6 XRP -> 4.00 USD; carry 4/500 = 0.8% (cheap_lock)
const r = trustlineCost(base);
ok("locked_xrp 1.6", r.locked_xrp === 1.6);
ok("locked_usd 4.00", r.locked_usd === 4);
ok("carry_pct 0.8", r.carry_pct === 0.8);
ok("per_trustline_usd 0.5", r.per_trustline_usd === 0.5);
ok("fixture verdict cheap_lock", r.verdict === "cheap_lock");
ok("headline mentions 0.8%", r.headline.includes("0.8%"));
ok("money_note RLUSD dead capital", r.money_note.includes("dead capital") && r.money_note.includes("merchant count"));

// -1 sentinel: no volume
const noVol = trustlineCost({ ...base, monthly_inbound_usd: 0 });
ok("carry -1 sentinel", noVol.carry_pct === -1);
ok("no-volume verdict cheap_lock", noVol.verdict === "cheap_lock");
ok("no-volume headline label", noVol.headline.includes("no monthly volume"));
ok("sentinel is a number", typeof noVol.carry_pct === "number");

// heavy branch: small monthly volume 10 -> carry 40%
const heavy = trustlineCost({ ...base, monthly_inbound_usd: 10 });
ok("heavy carry 40", heavy.carry_pct === 40);
ok("heavy verdict", heavy.verdict === "heavy_lock");
ok("heavy money_note", heavy.money_note.includes("dead capital"));

// watch branch: carry between 5 and 20
const watch = trustlineCost({ ...base, monthly_inbound_usd: 25 });
ok("watch carry 16", watch.carry_pct === 16);
ok("watch verdict", watch.verdict === "watch_lock");

// boundaries
ok("carry 5 cheap", trustlineVerdict(5) === "cheap_lock");
ok("carry 20 watch", trustlineVerdict(20) === "watch_lock");
ok("carry 20.01 heavy", trustlineVerdict(20.01) === "heavy_lock");

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(trustlineCostTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in trustlineCostTool.outputExample));
ok("outputExample numbers are numbers", ["locked_xrp", "locked_usd", "carry_pct", "per_trustline_usd"].every((k) => typeof trustlineCostTool.outputExample[k] === "number"));
const exampleRun = await trustlineCostTool.run(trustlineCostTool.validate(trustlineCostTool.exampleQuery).value);
ok("example run matches outputExample", ["locked_xrp", "locked_usd", "carry_pct", "per_trustline_usd", "verdict"].every((k) => exampleRun[k] === trustlineCostTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
