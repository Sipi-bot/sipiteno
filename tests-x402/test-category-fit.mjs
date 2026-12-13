// tests-x402/test-category-fit.mjs — offline checks for x402-category-fit
import { categoryFit, categoryTier, TAXONOMY, categoryFitTool } from "../api/_lib/x402tools/x402-category-fit.mjs";

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", categoryFitTool.slug === "x402-category-fit");
ok("path", categoryFitTool.path === "/api/x402/x402-category-fit");
ok("priceAtomic", categoryFitTool.priceAtomic === 2000);
ok("priceLabel", categoryFitTool.priceLabel === "0.002");
ok("serviceName", categoryFitTool.serviceName === "Sipiteno x402 Category Fit");
ok("tags", JSON.stringify(categoryFitTool.tags) === JSON.stringify(["agent-tools", "x402"]));
ok("description length <= 500", categoryFitTool.description.length <= 500);
ok("description has slug", categoryFitTool.description.includes("x402-category-fit"));

// taxonomy shape
ok("taxonomy has 7 entries", TAXONOMY.length === 7 && TAXONOMY.includes("other") && TAXONOMY.includes("agent_to_agent_services"));

// validate errors
ok("missing category", categoryFitTool.validate({ monthly_calls: "100" }).error === "CATEGORY_REQUIRED");
ok("blank category", categoryFitTool.validate({ category: " ", monthly_calls: "100" }).error === "CATEGORY_REQUIRED");
ok("invalid category", categoryFitTool.validate({ category: "nft_trading", monthly_calls: "100" }).error === "CATEGORY_INVALID");
ok("case-sensitive category", categoryFitTool.validate({ category: "Other", monthly_calls: "100" }).error === "CATEGORY_INVALID");
ok("missing monthly_calls", categoryFitTool.validate({ category: "other" }).error === "MONTHLY_CALLS_REQUIRED");
ok("calls negative", categoryFitTool.validate({ category: "other", monthly_calls: -5 }).error === "MONTHLY_CALLS_INVALID (INTEGER >= 0)");
ok("calls non-integer", categoryFitTool.validate({ category: "other", monthly_calls: 2.5 }).error === "MONTHLY_CALLS_INVALID (INTEGER >= 0)");
ok("calls NaN string", categoryFitTool.validate({ category: "other", monthly_calls: "abc" }).error === "MONTHLY_CALLS_INVALID (INTEGER >= 0)");
ok("calls zero valid", categoryFitTool.validate({ category: "other", monthly_calls: "0" }).ok === true);
ok("valid passes + coerced", categoryFitTool.validate({ category: " other ", monthly_calls: "5000" }).value.monthly_calls === 5000 && categoryFitTool.validate({ category: " other ", monthly_calls: "5000" }).value.category === "other");

// tier boundaries
ok("tier long_tail below 1000", categoryTier(999) === "long_tail");
ok("tier mid at 1000", categoryTier(1000) === "mid");
ok("tier mid below 10000", categoryTier(9999) === "mid");
ok("tier head at 10000", categoryTier(10000) === "head");

// verdicts
ok("head_category verdict", categoryFit({ category: "data_as_a_service", monthly_calls: 20000 }).verdict === "head_category");
ok("long_tail_opportunity verdict", categoryFit({ category: "other", monthly_calls: 5000 }).verdict === "long_tail_opportunity");
ok("thin_category verdict", categoryFit({ category: "agent_to_agent_services", monthly_calls: 5 }).verdict === "thin_category");
ok("thin wins even in 'other'", categoryFit({ category: "other", monthly_calls: 9 }).verdict === "thin_category");
ok("named category at 10 is head", categoryFit({ category: "other", monthly_calls: 10 }).verdict === "long_tail_opportunity");
ok("tier echoed", categoryFit({ category: "ai_generated_content", monthly_calls: 500 }).tier === "long_tail");

// market_note carries both facts + source
const r = categoryFit({ category: "other", monthly_calls: 5000 });
ok("market_note a2a fact", r.market_note.includes("agent_to_agent_services") && r.market_note.includes("largest named"));
ok("market_note tail fact", r.market_note.includes("~70%"));
ok("market_note gap fact", r.market_note.includes("discovery/aggregation"));
ok("market_note source", r.market_note.includes("Visa x Artemis, Agentic Payments from the Ground Up, Apr 2026"));
ok("money_note voice", r.money_note.startsWith("category fit:") && r.money_note.includes("machine-readable description"));
ok("headline mentions volume", r.headline.includes("5,000/month"));
ok("action present", r.action.length > 30);

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(categoryFitTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in categoryFitTool.outputExample));
ok("outputExample numbers are numbers", typeof categoryFitTool.outputExample.monthly_calls === "number");
const exampleRun = await categoryFitTool.run(categoryFitTool.validate(categoryFitTool.exampleQuery).value);
ok("example run matches outputExample", schemaKeys.every((k) => exampleRun[k] === categoryFitTool.outputExample[k]));
ok("example verdict long_tail_opportunity", exampleRun.verdict === "long_tail_opportunity" && exampleRun.tier === "mid");

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
