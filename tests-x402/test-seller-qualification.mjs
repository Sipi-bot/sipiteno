// tests-x402/test-seller-qualification.mjs — offline checks for x402-seller-qualification
import { sellerQualification, sellerVerdict, sellerQualificationTool } from "../api/_lib/x402tools/x402-seller-qualification.mjs";

const base = {
  unique_buyers: 7,
  total_received_tx: 40,
  self_paid_tx: 5,
  test_tx: 3,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", sellerQualificationTool.slug === "x402-seller-qualification");
ok("path", sellerQualificationTool.path === "/api/x402/x402-seller-qualification");
ok("priceAtomic", sellerQualificationTool.priceAtomic === 2000);
ok("priceLabel", sellerQualificationTool.priceLabel === "0.002");
ok("serviceName", sellerQualificationTool.serviceName === "Sipiteno Adjusted Seller Qualification");
ok("tags", JSON.stringify(sellerQualificationTool.tags) === JSON.stringify(["agent-tools", "x402"]));
ok("description length <= 500", sellerQualificationTool.description.length <= 500);
ok("description has slug", sellerQualificationTool.description.includes("x402-seller-qualification"));
ok("required two", sellerQualificationTool.required.length === 2 && sellerQualificationTool.required.includes("unique_buyers") && sellerQualificationTool.required.includes("total_received_tx"));
ok("exampleQuery all strings", Object.values(sellerQualificationTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing unique_buyers", sellerQualificationTool.validate({ total_received_tx: "40" }).error === "UNIQUE_BUYERS_REQUIRED");
ok("missing total_received_tx", sellerQualificationTool.validate({ unique_buyers: "7" }).error === "TOTAL_RECEIVED_TX_REQUIRED");
ok("blank unique_buyers", sellerQualificationTool.validate({ unique_buyers: " ", total_received_tx: "40" }).error === "UNIQUE_BUYERS_REQUIRED");
ok("buyers negative", sellerQualificationTool.validate({ ...base, unique_buyers: -1 }).error === "UNIQUE_BUYERS_INVALID (INTEGER >= 0)");
ok("buyers non-integer", sellerQualificationTool.validate({ ...base, unique_buyers: 2.5 }).error === "UNIQUE_BUYERS_INVALID (INTEGER >= 0)");
ok("received negative", sellerQualificationTool.validate({ ...base, total_received_tx: -3 }).error === "TOTAL_RECEIVED_TX_INVALID (INTEGER >= 0)");
ok("received non-integer", sellerQualificationTool.validate({ ...base, total_received_tx: 1.5 }).error === "TOTAL_RECEIVED_TX_INVALID (INTEGER >= 0)");
ok("self_paid negative", sellerQualificationTool.validate({ ...base, self_paid_tx: -1 }).error === "SELF_PAID_TX_INVALID (INTEGER >= 0)");
ok("self_paid non-integer", sellerQualificationTool.validate({ ...base, self_paid_tx: 0.5 }).error === "SELF_PAID_TX_INVALID (INTEGER >= 0)");
ok("test negative", sellerQualificationTool.validate({ ...base, test_tx: -2 }).error === "TEST_TX_INVALID (INTEGER >= 0)");
ok("test non-integer", sellerQualificationTool.validate({ ...base, test_tx: "x" }).error === "TEST_TX_INVALID (INTEGER >= 0)");
ok("valid passes", sellerQualificationTool.validate(base).ok === true);
ok("strings coerced", sellerQualificationTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.unique_buyers === 7);

// defaults
const defaults = sellerQualificationTool.validate({ unique_buyers: "2", total_received_tx: "3" }).value;
ok("default self_paid 0", defaults.self_paid_tx === 0);
ok("default test 0", defaults.test_tx === 0);

// hand fixture: 40 - 5 - 3 = 32 adjusted, 7 buyers -> qualified_seller
const r = sellerQualification(base);
ok("adjusted_tx 32", r.adjusted_tx === 32);
ok("fixture qualified true", r.qualified === true);
ok("fixture verdict qualified_seller", r.verdict === "qualified_seller");
ok("headline mentions 32", r.headline.includes("32"));
ok("money_note scarcity", r.money_note.includes("~5,300") && r.money_note.includes("~422,000"));

// verdict branch: adjusted >= 3 but buyers < 2 -> self_dealing
const selfDeal = sellerQualification({ unique_buyers: 1, total_received_tx: 10 });
ok("self_dealing adjusted 10", selfDeal.adjusted_tx === 10);
ok("self_dealing verdict", selfDeal.verdict === "unqualified_self_dealing");
ok("self_dealing not qualified", selfDeal.qualified === false);
ok("self_dealing headline", selfDeal.headline.includes("unqualified_self_dealing"));

// low demand: adjusted < 3
const lowDemand = sellerQualification({ unique_buyers: 5, total_received_tx: 2 });
ok("low_demand verdict", lowDemand.verdict === "unqualified_low_demand");
ok("low_demand adjusted 2", lowDemand.adjusted_tx === 2);

// boundary: exactly 3 adjusted tx from exactly 2 buyers -> qualified
ok("boundary 3tx/2buyers qualified", sellerVerdict({ unique_buyers: 2, adjusted_tx: 3 }) === "qualified_seller");
ok("boundary 3tx/1buyer self_dealing", sellerVerdict({ unique_buyers: 1, adjusted_tx: 3 }) === "unqualified_self_dealing");
ok("boundary 2tx/2buyers low_demand", sellerVerdict({ unique_buyers: 2, adjusted_tx: 2 }) === "unqualified_low_demand");

// floor at zero: subtractions exceed received
const floored = sellerQualification({ unique_buyers: 7, total_received_tx: 4, self_paid_tx: 10, test_tx: 3 });
ok("floor at zero", floored.adjusted_tx === 0);
ok("floor verdict low_demand", floored.verdict === "unqualified_low_demand");
ok("floor qualified false", floored.qualified === false);

// negative inputs clamped to zero
const negative = sellerQualification({ unique_buyers: -5, total_received_tx: -10, self_paid_tx: -2, test_tx: -3 });
ok("negative buyers clamped", negative.unique_buyers === 0);
ok("negative received clamped", negative.total_received_tx === 0);
ok("negative adjusted clamped", negative.adjusted_tx === 0);
ok("negative verdict low_demand", negative.verdict === "unqualified_low_demand");

// non-integer helpers get floored in compute
const flooredInputs = sellerQualification({ unique_buyers: 3.9, total_received_tx: 10.9 });
ok("non-integer buyers floored", flooredInputs.unique_buyers === 3);
ok("non-integer received floored", flooredInputs.total_received_tx === 10);

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(sellerQualificationTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in sellerQualificationTool.outputExample));
ok("outputExample numbers are numbers", ["unique_buyers", "total_received_tx", "self_paid_tx", "test_tx", "adjusted_tx"].every((k) => typeof sellerQualificationTool.outputExample[k] === "number"));
ok("outputExample qualified is boolean", typeof sellerQualificationTool.outputExample.qualified === "boolean");
const exampleRun = await sellerQualificationTool.run(sellerQualificationTool.validate(sellerQualificationTool.exampleQuery).value);
ok("example run matches outputExample", schemaKeys.every((k) => exampleRun[k] === sellerQualificationTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
