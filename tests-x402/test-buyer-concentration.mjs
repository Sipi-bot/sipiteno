// tests-x402/test-buyer-concentration.mjs — offline checks for x402-buyer-concentration
import { buyerConcentration, buyerConcentrationVerdict, parseRevenues, buyerConcentrationTool } from "../api/_lib/x402tools/x402-buyer-concentration.mjs";

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", buyerConcentrationTool.slug === "x402-buyer-concentration");
ok("path", buyerConcentrationTool.path === "/api/x402/x402-buyer-concentration");
ok("priceAtomic", buyerConcentrationTool.priceAtomic === 2000);
ok("priceLabel", buyerConcentrationTool.priceLabel === "0.002");
ok("serviceName", buyerConcentrationTool.serviceName === "Sipiteno Buyer Concentration Risk");
ok("tags", JSON.stringify(buyerConcentrationTool.tags) === JSON.stringify(["agent-tools", "x402"]));
ok("description length <= 500", buyerConcentrationTool.description.length <= 500);
ok("description has slug", buyerConcentrationTool.description.includes("x402-buyer-concentration"));
ok("required single", buyerConcentrationTool.required.length === 1 && buyerConcentrationTool.required[0] === "buyer_revenues_csv");
ok("exampleQuery all strings", Object.values(buyerConcentrationTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing csv", buyerConcentrationTool.validate({}).error === "BUYER_REVENUES_CSV_REQUIRED");
ok("blank csv", buyerConcentrationTool.validate({ buyer_revenues_csv: " " }).error === "BUYER_REVENUES_CSV_REQUIRED");
ok("single value rejected", buyerConcentrationTool.validate({ buyer_revenues_csv: "5000" }).error === "BUYER_REVENUES_CSV_TOO_FEW (MIN 2 VALUES)");
ok("zero rejected", buyerConcentrationTool.validate({ buyer_revenues_csv: "5000,0" }).error === "BUYER_REVENUES_CSV_INVALID (COMMA-SEPARATED POSITIVE NUMBERS)");
ok("negative rejected", buyerConcentrationTool.validate({ buyer_revenues_csv: "5000,-300" }).error === "BUYER_REVENUES_CSV_INVALID (COMMA-SEPARATED POSITIVE NUMBERS)");
ok("non-numeric rejected", buyerConcentrationTool.validate({ buyer_revenues_csv: "5000,abc" }).error === "BUYER_REVENUES_CSV_INVALID (COMMA-SEPARATED POSITIVE NUMBERS)");
ok("valid passes", buyerConcentrationTool.validate({ buyer_revenues_csv: "5000,3000,1200,400,250" }).ok === true);

// parse helper
ok("parse splits+trims", JSON.stringify(parseRevenues(" 5000 , 3000 ,1200 ")) === JSON.stringify([5000, 3000, 1200]));

// verdict boundaries
ok("top1 50 whale", buyerConcentrationVerdict(50, 100) === "whale_dependent");
ok("hhi 2500 whale", buyerConcentrationVerdict(10, 2500) === "whale_dependent");
ok("top1 49.9 hhi 200 concentrated", buyerConcentrationVerdict(49.9, 200) === "concentrated");
ok("hhi 1500 concentrated", buyerConcentrationVerdict(10, 1500) === "concentrated");
ok("top1 29.9 hhi 1499 healthy", buyerConcentrationVerdict(29.9, 1499) === "healthy");
ok("low shares healthy", buyerConcentrationVerdict(10, 100) === "healthy");

// hand fixture: 5000,3000,1200,400,250 -> total 9850; shares 50.76/30.46/12.18/4.06/2.54
// top1 50.76, top3 93.40, hhi 2576.5776+927.8116+148.3524+16.4836+6.4516 = 3675.68
const r = buyerConcentration({ buyer_revenues_csv: "5000,3000,1200,400,250" });
ok("total 9850", r.total === 9850);
ok("shares array", JSON.stringify(r.shares) === JSON.stringify([50.76, 30.46, 12.18, 4.06, 2.54]));
ok("top1_share_pct 50.76", r.top1_share_pct === 50.76);
ok("top3_share_pct 93.4", r.top3_share_pct === 93.4);
ok("hhi 3675.68", r.hhi === 3675.68);
ok("fixture verdict whale_dependent", r.verdict === "whale_dependent");
ok("headline mentions 50.76%", r.headline.includes("50.76%"));
ok("market_context Artemis", r.market_context.includes("Visa/Artemis") && r.market_context.includes("~48%"));

// concentrated branch: 4000,2000,1000,500 -> total 7500; top1 53.33... use top1<50
const conc = buyerConcentration({ buyer_revenues_csv: "400,300,200,100" });
ok("conc top1 40", conc.top1_share_pct === 40);
ok("conc hhi 3000 whale via hhi", conc.hhi === 3000 && conc.verdict === "whale_dependent");
// true concentrated: shares 30/20/15/12/12/11 -> top1 30, hhi 900+400+225+144+144+121=1934
const conc2 = buyerConcentration({ buyer_revenues_csv: "30,20,15,12,12,11" });
ok("conc2 top1 30", conc2.top1_share_pct === 30);
ok("conc2 hhi 1934", conc2.hhi === 1934);
ok("conc2 verdict concentrated", conc2.verdict === "concentrated");

// healthy branch: 5 equal buyers -> shares 20 each, hhi 2000 -> still concentrated
const evenFive = buyerConcentration({ buyer_revenues_csv: "10,10,10,10,10" });
ok("even five shares", evenFive.top1_share_pct === 20 && evenFive.hhi === 2000);
// healthy: 10 equal buyers -> shares 10 each, hhi 1000
const healthy2 = buyerConcentration({ buyer_revenues_csv: "1,1,1,1,1,1,1,1,1,1" });
ok("healthy2 top1 10 hhi 1000", healthy2.top1_share_pct === 10 && healthy2.hhi === 1000);
ok("healthy2 verdict healthy", healthy2.verdict === "healthy");
ok("healthy money_note", healthy2.money_note.includes("rounding error"));

// copy strings present for every verdict
ok("whale money_note", r.money_note.includes("single-point-of-failure"));
ok("whale action", r.action.length > 20);
ok("conc headline label", conc2.headline.startsWith("concentrated:"));
ok("healthy action", healthy2.action.includes("keep the spread"));

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(buyerConcentrationTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in buyerConcentrationTool.outputExample));
ok("outputExample numbers are numbers", ["total", "top1_share_pct", "top3_share_pct", "hhi"].every((k) => typeof buyerConcentrationTool.outputExample[k] === "number") && buyerConcentrationTool.outputExample.shares.every((x) => typeof x === "number"));
const exampleRun = await buyerConcentrationTool.run(buyerConcentrationTool.validate(buyerConcentrationTool.exampleQuery).value);
ok("example run matches outputExample", ["total", "shares", "top1_share_pct", "top3_share_pct", "hhi", "verdict"].every((k) => JSON.stringify(exampleRun[k]) === JSON.stringify(buyerConcentrationTool.outputExample[k])));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("market_context present", typeof exampleRun.market_context === "string" && exampleRun.market_context.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
