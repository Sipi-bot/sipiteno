// Tests for eudr-scope-check: pure rule engine (offline, 0 network).
import { eudrScopeCheckTool } from "../api/_lib/x402tools/eudr-scope-check.mjs";

let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) pass++; else { fail++; console.log("FAIL", label); } };

const T = eudrScopeCheckTool;

// validate(): needs commodity or hs
ok(T.validate({}).ok === false, "validate: nothing -> false");
ok(T.validate({ commodity: "nope" }).ok === false, "validate: unknown commodity + no hs -> false");
ok(T.validate({ hs: "99" }).ok === true, "validate: hs-only accepted");
ok(T.validate({ company_size: "giant", commodity: "coffee" }).ok === false, "validate: bad size rejected");
ok(T.validate({ placed_on: "not-a-date", commodity: "coffee" }).ok === false, "validate: bad placed_on rejected");
ok(T.validate({ produced_on: "2019", commodity: "wood" }).ok === true, "validate: year-only produced_on accepted");

// synonym resolution
const v1 = T.validate({ commodity: "chocolate", company_size: "medium" }).value;
ok(v1.commodity === "cocoa", "synonyms: chocolate -> cocoa");
const v2 = T.validate({ commodity: "beef" }).value;
ok(v2.commodity === "cattle", "synonyms: beef -> cattle");
const v3 = T.validate({ commodity: "furniture" }).value;
ok(v3.commodity === "wood", "synonyms: furniture -> wood");

// hs chapter matching
const rChoc = (await T.run(T.validate({ hs: "1806", company_size: "large" }).value)).result;
ok(rChoc.in_scope === true, "hs: 1806 cocoa in scope");
ok(rChoc.commodity === "cocoa", "hs: chapter 18 -> cocoa");
ok(rChoc.deadline === "2026-12-30", "hs: large -> 2026-12-30");

const rUnknown = (await T.run(T.validate({ hs: "85" }).value)).result;
ok(rUnknown.in_scope === false && rUnknown.scope_status === "chapter_not_matched", "hs: chapter 85 not matched");

// deadline by size
const rMicroCocoa = (await T.run(T.validate({ commodity: "cocoa", company_size: "micro" }).value)).result;
ok(rMicroCocoa.deadline === "2027-06-30", "size: micro cocoa -> 2027-06-30");
const rMicroWood = (await T.run(T.validate({ commodity: "furniture", company_size: "small" }).value)).result;
ok(rMicroWood.deadline === "2026-12-30", "size: small wood (EUTR) -> 2026-12-30");
ok(rMicroWood.eutr_transition === true, "size: wood marks eutr_transition");

// production cutoff
const rOld = (await T.run(T.validate({ commodity: "coffee", produced_on: "2023-03-01" }).value)).result;
ok(rOld.scope_status === "pre_cutoff_out" && rOld.in_scope === false, "cutoff: produced 2023-03 -> out");
const rOldWood = (await T.run(T.validate({ commodity: "timber", produced_on: "2022-01-01", company_size: "large" }).value)).result;
ok(rOldWood.scope_status === "eutr_regime", "wood: produced 2022 -> eutr_regime");
const rNew = (await T.run(T.validate({ commodity: "coffee", produced_on: "2024-01-01" }).value)).result;
ok(rNew.scope_status === "in_scope", "cutoff: produced 2024 -> in scope");

// transitional placement
const rTrans = (await T.run(T.validate({ commodity: "cocoa", company_size: "large", placed_on: "2026-12-20" }).value)).result;
ok(rTrans.scope_status === "transitional_out" && rTrans.in_scope === false, "transitional: placed 2026-12-20 by large -> out");
const rAfter = (await T.run(T.validate({ commodity: "cocoa", company_size: "large", placed_on: "2026-12-31" }).value)).result;
ok(rAfter.scope_status === "in_scope", "transitional: placed 2026-12-31 by large -> in");

// no size -> conditional note
const rNoSize = (await T.run(T.validate({ commodity: "rubber" }).value)).result;
ok(rNoSize.in_scope === true, "no size: rubber -> in scope");
ok(rNoSize.deadline === null, "no size: deadline null");
ok(/medium\/large apply from 2026-12-30/.test(rNoSize.action), "no size: action explains both dates");

// days_to_deadline math
const rDays = (await T.run(T.validate({ commodity: "soy", company_size: "medium", now: "2026-12-30", placed_on: "2027-01-01" }).value)).result;
ok(rDays.days_to_deadline === 0, "days: application day -> 0");

// hs-prefix strictness (Agorean bug report 2027-01-01: 0902 tea -> coffee, 0101 horses -> cattle)
const rTea = (await T.run(T.validate({ hs: "0902", company_size: "large" }).value)).result;
ok(rTea.in_scope === false && rTea.scope_status === "hs_out_of_scope", "hs: 0902 tea -> out of scope");
const rHorses = (await T.run(T.validate({ hs: "0101", company_size: "large" }).value)).result;
ok(rHorses.in_scope === false && rHorses.scope_status === "hs_out_of_scope", "hs: 0101 horses -> out of scope");
const rCoffee = (await T.run(T.validate({ hs: "0901", company_size: "large" }).value)).result;
ok(rCoffee.in_scope === true && rCoffee.scope_status === "in_scope", "hs: 0901 coffee still in scope");
const rPeanut = (await T.run(T.validate({ hs: "1202", company_size: "large" }).value)).result;
ok(rPeanut.in_scope === false && rPeanut.scope_status === "hs_out_of_scope", "hs: 1202 peanuts -> out of scope");
const rSoy = (await T.run(T.validate({ hs: "1201", company_size: "large" }).value)).result;
ok(rSoy.in_scope === true, "hs: 1201 soybeans still in scope");
const rWoodCh = (await T.run(T.validate({ hs: "44", company_size: "large" }).value)).result;
ok(rWoodCh.in_scope === true, "hs: 2-digit 44 stays chapter-level");
const rPigs = (await T.run(T.validate({ hs: "0103", company_size: "large" }).value)).result;
ok(rPigs.in_scope === false && rPigs.scope_status === "hs_out_of_scope", "hs: 0103 pigs -> out of scope");
ok(rTea.deadline === null && rTea.requirements.length === 0, "hs_out_of_scope: no deadline, no requirements");

// output hygiene
ok(T.description.includes("eudr-scope-check"), "desc: slug present");
ok(T.description.length <= 500, `desc: <=500 chars (${T.description.length})`);
ok(T.priceAtomic === 5000 && T.priceLabel === "0.005", "price: 0.005");

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
